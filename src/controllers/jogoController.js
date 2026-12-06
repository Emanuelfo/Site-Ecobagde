'use strict';

const { sequelize, consultar } = require('../config/database');
const { PERGUNTAS, XP_QUIZ, MISSOES } = require('../services/catalogo');
const { calcularNivel } = require('../services/gamificacao');
const { bloquearUsuario, creditar, avaliarConquistas, apresentarUsuario, listarMissoes, listarConquistas, obterEstatisticas } = require('../services/progresso');
const { medirMissao } = require('../services/catalogo');
const { limiteDe, nomePublico, iniciais, corDoUsuario, camposPermitidos } = require('../utils/validacao');

// --- Quiz ------------------------------------------------------------------------------------

function listarPerguntas(req, res) {
  return res.json({
    xpPorAcerto: XP_QUIZ,
    perguntas: PERGUNTAS.map(({ id, pergunta, opcoes }) => ({ id, pergunta, opcoes })),
  });
}

async function responderPergunta(req, res) {
  const { perguntaId, opcao } = req.body;
  const pergunta = PERGUNTAS.find((p) => p.id === perguntaId);
  if (!camposPermitidos(req.body, ['perguntaId', 'opcao']) || !Number.isSafeInteger(perguntaId) || !pergunta || !Number.isInteger(opcao) || opcao < 0 || opcao >= pergunta.opcoes.length) {
    return res.status(400).json({ mensagem: 'Pergunta ou opção inválida.', codigo: 'dados_invalidos' });
  }
  const correta = opcao === pergunta.correta;
  const base = { correta, respostaCorreta: pergunta.correta, explicacao: pergunta.explicacao };

  if (!req.usuario) return res.json({ ...base, xp: 0, pontuou: false, motivo: 'sem-sessao', conquistas: [] });

  const resultado = await sequelize.transaction(async (t) => {
    let linha = await bloquearUsuario(req.usuario.id, t);
    const [recente] = await consultar(
      `SELECT 1 FROM quiz_respostas
        WHERE usuario_id = :id AND pergunta_id = :pergunta AND pontuou AND criado_em > now() - interval '24 hours'
        LIMIT 1`,
      { id: linha.id, pergunta: pergunta.id },
      t,
    );
    const pontuou = correta && !recente;
    await consultar(
      'INSERT INTO quiz_respostas (usuario_id, pergunta_id, correta, pontuou) VALUES (:id, :pergunta, :correta, :pontuou) RETURNING id',
      { id: linha.id, pergunta: pergunta.id, correta, pontuou },
      t,
    );
    if (pontuou) linha = await creditar(linha.id, XP_QUIZ, t);
    const conquistas = pontuou ? await avaliarConquistas(linha, t) : [];
    return { linha, pontuou, conquistas };
  });

  const motivo = !correta ? 'incorreta' : resultado.pontuou ? 'ok' : 'ja-pontuou-hoje';
  return res.json({
    ...base,
    xp: resultado.pontuou ? XP_QUIZ : 0,
    pontuou: resultado.pontuou,
    motivo,
    usuario: apresentarUsuario(resultado.linha),
    conquistas: resultado.conquistas,
  });
}

// --- Missões ---------------------------------------------------------------------------------

async function listarDesafios(req, res) {
  return res.json({ missoes: await listarMissoes(req.usuario) });
}

async function resgatarMissao(req, res) {
  const missao = MISSOES.find((m) => m.id === req.params.id);
  if (!missao) return res.status(404).json({ mensagem: 'Missão não encontrada.', codigo: 'nao_encontrado' });

  const resultado = await sequelize.transaction(async (t) => {
    let linha = await bloquearUsuario(req.usuario.id, t);
    const stats = await obterEstatisticas(linha.id, t);
    if (medirMissao(missao, stats, calcularNivel(linha.xp)) < missao.total) return { erro: 'incompleta' };
    const inseridas = await consultar(
      'INSERT INTO missoes_resgatadas (usuario_id, missao_id) VALUES (:id, :missao) ON CONFLICT DO NOTHING RETURNING missao_id',
      { id: linha.id, missao: missao.id },
      t,
    );
    if (!inseridas.length) return { erro: 'repetida' };
    linha = await creditar(linha.id, missao.xp, t);
    const conquistas = await avaliarConquistas(linha, t);
    return { linha, conquistas };
  });

  if (resultado.erro === 'incompleta') return res.status(409).json({ mensagem: 'Esta missão ainda não foi concluída.', codigo: 'missao_incompleta' });
  if (resultado.erro === 'repetida') return res.status(409).json({ mensagem: 'A recompensa desta missão já foi resgatada.', codigo: 'missao_resgatada' });
  return res.json({
    xp: missao.xp,
    usuario: apresentarUsuario(resultado.linha),
    conquistas: resultado.conquistas,
    missoes: await listarMissoes(resultado.linha),
  });
}

// --- Conquistas e ranking ------------------------------------------------------------------------

async function conquistas(req, res) {
  return res.json({ conquistas: await listarConquistas(req.usuario.id) });
}

async function ranking(req, res) {
  const limite = limiteDe(req.query.limite, 20, 50);
  const linhas = await consultar(
    `SELECT id, nome, avatar_url, xp, ROW_NUMBER() OVER (ORDER BY xp DESC, id ASC) AS posicao
       FROM usuarios WHERE xp > 0 ORDER BY xp DESC, id ASC LIMIT :limite`,
    { limite },
  );
  let minhaPosicao = null;
  if (req.usuario && Number(req.usuario.xp) > 0) {
    const [eu] = await consultar(
      `SELECT posicao FROM (
         SELECT id, ROW_NUMBER() OVER (ORDER BY xp DESC, id ASC) AS posicao FROM usuarios WHERE xp > 0
       ) t WHERE id = :id`,
      { id: req.usuario.id },
    );
    minhaPosicao = eu ? Number(eu.posicao) : null;
  }
  return res.json({
    ranking: linhas.map((l) => {
      const nivel = calcularNivel(l.xp);
      return {
        posicao: Number(l.posicao),
        nome: nomePublico(l.nome),
        iniciais: iniciais(l.nome),
        avatarUrl: l.avatar_url || null,
        cor: corDoUsuario(l.id),
        xp: Number(l.xp),
        nivel: nivel.numero,
        titulo: nivel.titulo,
        voce: Boolean(req.usuario && String(req.usuario.id) === String(l.id)),
      };
    }),
    minhaPosicao,
  });
}

module.exports = { listarPerguntas, responderPergunta, listarDesafios, resgatarMissao, conquistas, ranking };
