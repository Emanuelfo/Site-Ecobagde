'use strict';

const { consultar } = require('../config/database');
const { calcularNivel } = require('./gamificacao');
const { MISSOES, CONQUISTAS, medirMissao } = require('./catalogo');
const { nomePublico } = require('../utils/validacao');

function apresentarUsuario(linha) {
  return {
    id: String(linha.id),
    nome: linha.nome,
    avatarUrl: linha.avatar_url || null,
    bio: linha.bio || '',
    nomePublico: nomePublico(linha.nome),
    email: linha.email,
    xp: Number(linha.xp),
    ecopontos: Number(linha.ecopontos),
    notificacoes: Boolean(linha.notificacoes),
    editor: Boolean(linha.editor),
    nivel: calcularNivel(linha.xp),
    criadoEm: linha.criado_em,
  };
}

// Contadores usados por missões e conquistas.
async function obterEstatisticas(usuarioId, transaction) {
  const [linha] = await consultar(
    `SELECT
       (SELECT count(*) FROM leituras WHERE usuario_id = :id AND pontuou) AS leituras,
       (SELECT count(*) FROM leituras WHERE usuario_id = :id AND pontuou AND eco_score > 80) AS leituras_boas,
       (SELECT count(DISTINCT codigo) FROM leituras WHERE usuario_id = :id AND pontuou) AS produtos_distintos,
       (SELECT count(*) FROM quiz_respostas WHERE usuario_id = :id AND pontuou) AS quizzes,
       (SELECT count(*) FROM publicacoes WHERE usuario_id = :id) AS publicacoes,
       (SELECT count(*) FROM cupons_resgatados WHERE usuario_id = :id) AS cupons,
       (SELECT count(*) FROM missoes_resgatadas WHERE usuario_id = :id) AS missoes_resgatadas`,
    { id: usuarioId },
    transaction,
  );
  return {
    leituras: Number(linha.leituras),
    leiturasBoas: Number(linha.leituras_boas),
    produtosDistintos: Number(linha.produtos_distintos),
    quizzes: Number(linha.quizzes),
    publicacoes: Number(linha.publicacoes),
    cupons: Number(linha.cupons),
    missoesResgatadas: Number(linha.missoes_resgatadas),
  };
}

// XP e Ecopontos sobem juntos; resgatar cupons só reduz os Ecopontos.
async function creditar(usuarioId, ganho, transaction) {
  const [linha] = await consultar(
    `UPDATE usuarios SET xp = xp + :ganho, ecopontos = ecopontos + :ganho
      WHERE id = :id
  RETURNING id, nome, email, xp, ecopontos, notificacoes, editor, avatar_url, bio, criado_em`,
    { id: usuarioId, ganho },
    transaction,
  );
  return linha;
}

function apresentarConquista(def, desbloqueadaEm) {
  return {
    id: def.id,
    titulo: def.titulo,
    descricao: def.descricao,
    icone: def.icone,
    desbloqueada: Boolean(desbloqueadaEm),
    desbloqueadaEm: desbloqueadaEm || null,
  };
}

// Registra as conquistas que o usuário acabou de atingir e devolve só as novas.
async function avaliarConquistas(usuarioLinha, transaction) {
  const stats = await obterEstatisticas(usuarioLinha.id, transaction);
  const nivel = calcularNivel(usuarioLinha.xp);
  const atingidas = CONQUISTAS.filter((c) => c.quando(stats, nivel));
  const novas = [];
  for (const def of atingidas) {
    const inseridas = await consultar(
      `INSERT INTO usuario_conquistas (usuario_id, conquista_id) VALUES (:id, :conquista)
         ON CONFLICT DO NOTHING RETURNING conquista_id`,
      { id: usuarioLinha.id, conquista: def.id },
      transaction,
    );
    if (inseridas.length) novas.push(apresentarConquista(def, new Date().toISOString()));
  }
  return novas;
}

async function listarConquistas(usuarioId) {
  const linhas = await consultar('SELECT conquista_id, desbloqueada_em FROM usuario_conquistas WHERE usuario_id = :id', { id: usuarioId });
  const quando = new Map(linhas.map((l) => [l.conquista_id, l.desbloqueada_em]));
  return CONQUISTAS.map((def) => apresentarConquista(def, quando.get(def.id)));
}

async function listarMissoes(usuarioLinha) {
  const stats = await obterEstatisticas(usuarioLinha.id);
  const resgatadas = await consultar('SELECT missao_id FROM missoes_resgatadas WHERE usuario_id = :id', { id: usuarioLinha.id });
  const feitas = new Set(resgatadas.map((l) => l.missao_id));
  const nivel = calcularNivel(usuarioLinha.xp);
  return MISSOES.map((m) => {
    const progresso = Math.min(m.total, medirMissao(m, stats, nivel));
    return {
      id: m.id,
      titulo: m.titulo,
      descricao: m.descricao,
      xp: m.xp,
      icone: m.icone,
      dificuldade: m.dificuldade,
      progresso,
      total: m.total,
      resgatada: feitas.has(m.id),
      pronta: progresso >= m.total && !feitas.has(m.id),
    };
  });
}

// Bloqueia a linha do usuário até o fim da transação e devolve os dados atuais.
// Serializa operações simultâneas (dois scans, dois resgates) que alteram XP ou Ecopontos.
async function bloquearUsuario(usuarioId, transaction) {
  const [linha] = await consultar(
    `SELECT id, nome, email, xp, ecopontos, notificacoes, editor, avatar_url, bio, criado_em
       FROM usuarios WHERE id = :id FOR UPDATE`,
    { id: usuarioId },
    transaction,
  );
  return linha;
}

module.exports = { bloquearUsuario, apresentarUsuario, obterEstatisticas, creditar, avaliarConquistas, listarConquistas, listarMissoes, apresentarConquista };
