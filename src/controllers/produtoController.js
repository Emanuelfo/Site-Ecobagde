'use strict';

const { sequelize, consultar } = require('../config/database');
const { buscarProduto } = require('../services/produtos');
const { xpDoScan } = require('../services/gamificacao');
const { bloquearUsuario, creditar, avaliarConquistas, apresentarUsuario } = require('../services/progresso');
const { codigoBarrasValido, limiteDe } = require('../utils/validacao');

// GET apenas consulta. POST autenticado registra a leitura e credita pontos.
// Regras: 1 recompensa por produto a cada 24 h; demonstração e consulta sem sessão não geram pontos.
async function consultarProduto(req, res) {
  const codigo = String(req.params.codigo);
  if (!codigoBarrasValido(codigo)) {
    return res.status(400).json({ mensagem: 'Use apenas números (4 a 20 dígitos).', codigo: 'codigo_invalido' });
  }
  const { estado, produto } = await buscarProduto(codigo, { demonstracao: req.query.demo === '1' });
  if (estado === 'nao-encontrado') {
    return res.status(404).json({ mensagem: 'Este código não está na base de dados.', codigo: 'nao_encontrado' });
  }
  if (estado === 'indisponivel') {
    return res.status(503).json({ mensagem: 'Não foi possível consultar a base de produtos agora.', codigo: 'servico_indisponivel' });
  }

  if (!req.usuario) return res.json({ produto, pontos: null, conquistas: [] });
  if (produto.fonte === 'demonstracao') {
    return res.json({ produto, pontos: { xp: 0, ecopontos: 0, pontuou: false, motivo: 'demonstracao' }, usuario: apresentarUsuario(req.usuario), conquistas: [] });
  }
  if (req.method !== 'POST') return res.json({ produto, pontos: null, conquistas: [] });

  const resultado = await sequelize.transaction(async (t) => {
    let linha = await bloquearUsuario(req.usuario.id, t);
    const [recente] = await consultar(
      `SELECT 1 FROM leituras
        WHERE usuario_id = :id AND codigo = :codigo AND pontuou AND criado_em > now() - interval '24 hours'
        LIMIT 1`,
      { id: linha.id, codigo: produto.codigo },
      t,
    );
    const pontuou = !recente;
    const ganho = pontuou ? xpDoScan(produto.ecoScore) : 0;
    await consultar(
      `INSERT INTO leituras (usuario_id, codigo, nome_produto, marca, eco_score, origem_score, xp_ganho, pontuou)
       VALUES (:id, :codigo, :nome, :marca, :score, :origem, :ganho, :pontuou) RETURNING id`,
      {
        id: linha.id, codigo: produto.codigo, nome: produto.nome.slice(0, 200), marca: (produto.marca || '').slice(0, 120),
        score: produto.ecoScore, origem: produto.origemPontuacao, ganho, pontuou,
      },
      t,
    );
    if (ganho > 0) linha = await creditar(linha.id, ganho, t);
    const conquistas = pontuou ? await avaliarConquistas(linha, t) : [];
    return { linha, ganho, pontuou, conquistas };
  });

  return res.json({
    produto,
    pontos: {
      xp: resultado.ganho,
      ecopontos: resultado.ganho,
      pontuou: resultado.pontuou,
      motivo: resultado.pontuou ? 'ok' : 'ja-pontuou-hoje',
    },
    usuario: apresentarUsuario(resultado.linha),
    conquistas: resultado.conquistas,
  });
}

async function historico(req, res) {
  const limite = limiteDe(req.query.limite, 20, 50);
  const linhas = await consultar(
    `SELECT id, codigo, nome_produto, marca, eco_score, origem_score, xp_ganho, pontuou, criado_em
       FROM leituras WHERE usuario_id = :id ORDER BY id DESC LIMIT :limite`,
    { id: req.usuario.id, limite },
  );
  return res.json({
    leituras: linhas.map((l) => ({
      id: String(l.id), codigo: l.codigo, nome: l.nome_produto, marca: l.marca, ecoScore: l.eco_score,
      origemPontuacao: l.origem_score, xp: l.xp_ganho, pontuou: l.pontuou, criadoEm: l.criado_em,
    })),
  });
}

module.exports = { consultarProduto, historico };
