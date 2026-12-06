'use strict';
const { consultar, sequelize } = require('../config/database');
const { nomePublico, normalizarTexto, idValido, camposPermitidos } = require('../utils/validacao');

const erro = (res, mensagem, status = 400) => res.status(status).json({ mensagem, codigo: status === 404 ? 'nao_encontrado' : 'dados_invalidos' });
const pessoa = (u) => ({ id: String(u.id), nome: nomePublico(u.nome), avatarUrl: u.avatar_url || null,
  seguindo: Boolean(u.seguindo), amizade: u.aceita ? 'amigos' : u.solicitante_id ? (String(u.solicitante_id) === String(u.eu) ? 'enviado' : 'recebido') : 'nenhuma' });

async function pessoas(req, res) {
  if (req.params.id && !idValido(req.params.id)) return erro(res, 'Pessoa inválida.');
  const q = normalizarTexto(req.query.q).slice(0, 80);
  const filtro = req.query.filtro || 'todos';
  if (!['todos', 'amigos', 'pedidos', 'seguindo'].includes(filtro)) return erro(res, 'Filtro inválido.');
  const condicao = { todos: 'true', amigos: 'a.aceita = true', pedidos: 'a.aceita = false AND a.solicitante_id <> :eu', seguindo: 's.usuario_id IS NOT NULL' }[filtro];
  const linhas = await consultar(`SELECT u.id, u.nome, u.avatar_url, :eu AS eu, s.usuario_id IS NOT NULL AS seguindo, a.aceita, a.solicitante_id
    FROM usuarios u LEFT JOIN seguidores s ON s.usuario_id=:eu AND s.seguido_id=u.id
    LEFT JOIN amizades a ON a.menor_id=LEAST(u.id, :eu) AND a.maior_id=GREATEST(u.id, :eu)
    WHERE u.id <> :eu AND strpos(lower(u.nome), lower(:q)) > 0 AND (${condicao}) ${req.params.id ? 'AND u.id=:id' : ''} ORDER BY u.nome, u.id LIMIT 50`, { eu: req.usuario.id, q, id: req.params.id || 0 });
  return res.json({ pessoas: linhas.map(pessoa) });
}

async function alvo(req, res) {
  if (!idValido(req.params.id) || String(req.params.id) === String(req.usuario.id)) { erro(res, 'Escolha outra pessoa.'); return false; }
  const [u] = await consultar('SELECT id FROM usuarios WHERE id=:id', { id: req.params.id });
  if (!u) { erro(res, 'Pessoa não encontrada.', 404); return false; }
  return true;
}
async function seguir(req, res) {
  if (!(await alvo(req, res))) return;
  const sql = req.method === 'PUT' ? 'INSERT INTO seguidores (usuario_id, seguido_id) VALUES (:eu,:id) ON CONFLICT DO NOTHING RETURNING usuario_id' : 'DELETE FROM seguidores WHERE usuario_id=:eu AND seguido_id=:id RETURNING usuario_id';
  await consultar(sql, { eu: req.usuario.id, id: req.params.id });
  return res.json({ ok: true });
}
async function amizade(req, res) {
  if (!(await alvo(req, res))) return;
  const valores = { eu: req.usuario.id, id: req.params.id };
  const par = 'menor_id=LEAST(CAST(:eu AS bigint),CAST(:id AS bigint)) AND maior_id=GREATEST(CAST(:eu AS bigint),CAST(:id AS bigint))';
  if (req.method === 'POST') {
    await consultar('INSERT INTO amizades (menor_id, maior_id, solicitante_id) VALUES (LEAST(CAST(:eu AS bigint),CAST(:id AS bigint)), GREATEST(CAST(:eu AS bigint),CAST(:id AS bigint)), :eu) ON CONFLICT DO NOTHING RETURNING menor_id', valores);
  } else if (req.method === 'PUT') {
    const linhas = await consultar(`UPDATE amizades SET aceita=true WHERE ${par} AND solicitante_id=:id RETURNING menor_id`, valores);
    if (!linhas.length) return erro(res, 'Pedido de amizade não encontrado.', 404);
  } else await consultar(`DELETE FROM amizades WHERE ${par} RETURNING menor_id`, valores);
  return res.json({ ok: true });
}

async function grupos(req, res) {
  if (req.params.id && !idValido(req.params.id)) return erro(res, 'Grupo inválido.');
  const q = normalizarTexto(req.query.q).slice(0, 80);
  const linhas = await consultar(`SELECT g.id, g.nome, g.descricao, g.criador_id,
    (SELECT count(*) FROM grupo_membros m WHERE m.grupo_id=g.id) AS membros,
    EXISTS (SELECT 1 FROM grupo_membros m WHERE m.grupo_id=g.id AND m.usuario_id=:eu) AS participa
    FROM grupos g WHERE strpos(lower(g.nome),lower(:q))>0 ${req.params.id ? 'AND g.id=:id' : ''} ORDER BY g.nome, g.id LIMIT 50`, { eu: req.usuario?.id || 0, q, id: req.params.id || 0 });
  return res.json({ grupos: linhas.map(g => ({ id: String(g.id), nome: g.nome, descricao: g.descricao, membros: Number(g.membros), participa: g.participa, meu: String(g.criador_id) === String(req.usuario?.id) })) });
}
async function criarGrupo(req, res) {
  if (!camposPermitidos(req.body, ['nome', 'descricao'])) return erro(res, 'Dados inválidos.');
  if (typeof req.body.nome !== 'string' || (req.body.descricao !== undefined && typeof req.body.descricao !== 'string')) return erro(res, 'Informe um nome e uma descrição válidos.');
  const nome = normalizarTexto(req.body.nome), descricao = normalizarTexto(req.body.descricao);
  if (nome.length < 3 || nome.length > 80 || descricao.length > 500) return erro(res, 'Use um nome de 3 a 80 caracteres e uma descrição de até 500.');
  const grupo = await sequelize.transaction(async t => {
    const [g] = await consultar('INSERT INTO grupos (criador_id,nome,descricao) VALUES (:eu,:nome,:descricao) RETURNING id', { eu: req.usuario.id, nome, descricao }, t);
    await consultar('INSERT INTO grupo_membros (grupo_id,usuario_id) VALUES (:grupo,:eu) RETURNING grupo_id', { grupo: g.id, eu: req.usuario.id }, t);
    return g;
  });
  return res.status(201).json({ grupo: { id: String(grupo.id), nome, descricao } });
}
async function participar(req, res) {
  if (!idValido(req.params.id)) return erro(res, 'Grupo não encontrado.', 404);
  const [g] = await consultar('SELECT criador_id FROM grupos WHERE id=:id', { id: req.params.id });
  if (!g) return erro(res, 'Grupo não encontrado.', 404);
  if (req.method === 'DELETE' && String(g.criador_id) === String(req.usuario.id)) return erro(res, 'Quem criou o grupo deve permanecer como membro.');
  const sql = req.method === 'PUT' ? 'INSERT INTO grupo_membros (grupo_id,usuario_id) VALUES (:id,:eu) ON CONFLICT DO NOTHING RETURNING grupo_id' : 'DELETE FROM grupo_membros WHERE grupo_id=:id AND usuario_id=:eu RETURNING grupo_id';
  await consultar(sql, { id: req.params.id, eu: req.usuario.id });
  return res.json({ ok: true });
}
async function excluirGrupo(req, res) {
  if (!idValido(req.params.id)) return erro(res, 'Grupo não encontrado.', 404);
  const linhas = await consultar('DELETE FROM grupos WHERE id=:id AND criador_id=:eu RETURNING id', { id: req.params.id, eu: req.usuario.id });
  if (!linhas.length) return erro(res, 'Grupo não encontrado ou sem permissão.', 404);
  return res.json({ ok: true });
}
module.exports = { pessoas, seguir, amizade, grupos, criarGrupo, participar, excluirGrupo };
