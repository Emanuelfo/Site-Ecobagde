'use strict';

// Grupos de sustentabilidade: descoberta, página do grupo, membros e permissões.
// Papéis: criador (tudo), admin (modera conteúdo, remove membros comuns, edita a apresentação), membro.
const { consultar, sequelize } = require('../config/database');
const { imagemGrupoValida } = require('../utils/avatar');
const { normalizarTexto, idValido, limiteDe, camposPermitidos } = require('../utils/validacao');
const { TEMAS, bloqueioEntre, papelNoGrupo, moderaGrupo, notificar, pessoaPublica } = require('../services/social');

const erro = (res, mensagem, status = 400, codigo) => res.status(status).json({ mensagem, codigo: codigo || (status === 404 ? 'nao_encontrado' : status === 403 ? 'sem_permissao' : 'dados_invalidos') });

const SELECT_GRUPO = `SELECT g.id, g.nome, g.descricao, g.tema, g.imagem_url, g.criador_id, g.criado_em,
    (SELECT count(*) FROM grupo_membros m WHERE m.grupo_id = g.id) AS membros,
    (SELECT count(*) FROM publicacoes p WHERE p.grupo_id = g.id) AS publicacoes,
    (SELECT m.papel FROM grupo_membros m WHERE m.grupo_id = g.id AND m.usuario_id = CAST(:eu AS bigint)) AS papel,
    cr.nome AS criador_nome, cr.avatar_url AS criador_avatar
  FROM grupos g JOIN usuarios cr ON cr.id = g.criador_id`;

function apresentar(g, euId) {
  return {
    id: String(g.id),
    nome: g.nome,
    descricao: g.descricao,
    tema: g.tema,
    imagemUrl: g.imagem_url || null,
    membros: Number(g.membros),
    publicacoes: Number(g.publicacoes),
    papel: g.papel || null,
    participa: Boolean(g.papel),
    meu: euId != null && String(g.criador_id) === String(euId), // compatível com a versão anterior: criou o grupo
    podeModerar: moderaGrupo(g.papel),
    criador: pessoaPublica(g.criador_id, g.criador_nome, g.criador_avatar),
    criadoEm: g.criado_em,
  };
}

async function buscarGrupo(id, euId) {
  const [g] = await consultar(`${SELECT_GRUPO} WHERE g.id = CAST(:id AS bigint)`, { id, eu: euId || 0 });
  return g ? apresentar(g, euId) : null;
}

async function grupos(req, res) {
  if (req.params.id && !idValido(req.params.id)) return erro(res, 'Grupo inválido.');
  const euId = req.usuario ? req.usuario.id : null;
  if (req.params.id) {
    const g = await buscarGrupo(req.params.id, euId);
    return res.json({ grupos: g ? [g] : [], grupo: g });
  }
  const escopo = req.query.escopo || 'todos';
  if (!['todos', 'meus', 'descobrir'].includes(escopo)) return erro(res, 'Escopo inválido.');
  if (req.query.tema && !TEMAS.includes(req.query.tema)) return erro(res, 'Tema inválido.');
  if (escopo !== 'todos' && !euId) return res.status(401).json({ mensagem: 'Entre para ver seus grupos.', codigo: 'nao_autenticado' });
  const q = normalizarTexto(req.query.q).slice(0, 80);
  const limite = limiteDe(req.query.limite, 24, 50);
  const deslocamento = Math.max(0, Math.min(Number.parseInt(req.query.deslocamento, 10) || 0, 5000));
  const filtros = ['(strpos(lower(g.nome), lower(:q)) > 0 OR strpos(lower(g.descricao), lower(:q)) > 0)'];
  if (req.query.tema) filtros.push('g.tema = :tema');
  const participa = 'EXISTS (SELECT 1 FROM grupo_membros x WHERE x.grupo_id = g.id AND x.usuario_id = CAST(:eu AS bigint))';
  if (escopo === 'meus') filtros.push(participa);
  if (escopo === 'descobrir') filtros.push(`NOT ${participa}`);
  const linhas = await consultar(
    `${SELECT_GRUPO} WHERE ${filtros.join(' AND ')}
      ORDER BY ${escopo === 'meus' ? '(SELECT m.entrou_em FROM grupo_membros m WHERE m.grupo_id = g.id AND m.usuario_id = CAST(:eu AS bigint)) DESC' : '(SELECT count(*) FROM grupo_membros m WHERE m.grupo_id = g.id) DESC, g.id DESC'}
      LIMIT :limite OFFSET :deslocamento`,
    { eu: euId || 0, q, tema: req.query.tema || '', limite: limite + 1, deslocamento },
  );
  return res.json({ grupos: linhas.slice(0, limite).map((g) => apresentar(g, euId)), proximo: linhas.length > limite ? deslocamento + limite : null });
}

function lerCampos(corpo, { parcial }) {
  const saida = {};
  if (!parcial || corpo.nome !== undefined) {
    if (typeof corpo.nome !== 'string') return { erro: 'Informe um nome para o grupo.' };
    saida.nome = normalizarTexto(corpo.nome);
    if (saida.nome.length < 3 || saida.nome.length > 80) return { erro: 'Use um nome de 3 a 80 caracteres.' };
  }
  if (corpo.descricao !== undefined) {
    if (typeof corpo.descricao !== 'string') return { erro: 'Descrição inválida.' };
    saida.descricao = normalizarTexto(corpo.descricao);
    if (saida.descricao.length > 500) return { erro: 'A descrição pode ter até 500 caracteres.' };
  } else if (!parcial) saida.descricao = '';
  if (corpo.tema !== undefined) {
    if (!TEMAS.includes(corpo.tema)) return { erro: 'Escolha um tema da lista.' };
    saida.tema = corpo.tema;
  } else if (!parcial) saida.tema = 'outros';
  if (corpo.imagemUrl !== undefined) {
    const valor = corpo.imagemUrl === '' ? null : corpo.imagemUrl;
    if (!imagemGrupoValida(valor)) return { erro: 'A imagem precisa ser um link HTTPS público.' };
    saida.imagem_url = valor;
  }
  return { valores: saida };
}

async function criarGrupo(req, res) {
  if (!camposPermitidos(req.body, ['nome', 'descricao', 'tema', 'imagemUrl'])) return erro(res, 'Dados inválidos.');
  const { valores, erro: mensagem } = lerCampos(req.body, { parcial: false });
  if (mensagem) return erro(res, mensagem);
  const [{ total }] = await consultar('SELECT count(*) AS total FROM grupos WHERE criador_id = :eu', { eu: req.usuario.id });
  if (Number(total) >= 10) return erro(res, 'Você já criou 10 grupos. Exclua algum para criar outro.', 409, 'limite_grupos');
  const id = await sequelize.transaction(async (t) => {
    const [g] = await consultar(
      'INSERT INTO grupos (criador_id, nome, descricao, tema, imagem_url) VALUES (:eu, :nome, :descricao, :tema, :imagem) RETURNING id',
      { eu: req.usuario.id, nome: valores.nome, descricao: valores.descricao, tema: valores.tema, imagem: valores.imagem_url || null }, t);
    await consultar("INSERT INTO grupo_membros (grupo_id, usuario_id, papel) VALUES (:grupo, :eu, 'criador') RETURNING grupo_id", { grupo: g.id, eu: req.usuario.id }, t);
    return g.id;
  });
  return res.status(201).json({ grupo: await buscarGrupo(id, req.usuario.id) });
}

async function editarGrupo(req, res) {
  if (!idValido(req.params.id)) return erro(res, 'Grupo não encontrado.', 404);
  if (!camposPermitidos(req.body, ['nome', 'descricao', 'tema', 'imagemUrl'])) return erro(res, 'Dados inválidos.');
  const papel = await papelNoGrupo(req.params.id, req.usuario.id);
  if (!papel) return erro(res, 'Grupo não encontrado.', 404);
  if (!moderaGrupo(papel)) return erro(res, 'Só quem cria ou administra o grupo pode editar a apresentação.', 403);
  const { valores, erro: mensagem } = lerCampos(req.body, { parcial: true });
  if (mensagem) return erro(res, mensagem);
  const campos = Object.keys(valores);
  if (!campos.length) return erro(res, 'Nada para atualizar.');
  await consultar(`UPDATE grupos SET ${campos.map((c) => `${c} = :${c}`).join(', ')} WHERE id = :id RETURNING id`, { ...valores, id: req.params.id });
  return res.json({ grupo: await buscarGrupo(req.params.id, req.usuario.id) });
}

async function excluirGrupo(req, res) {
  if (!idValido(req.params.id)) return erro(res, 'Grupo não encontrado.', 404);
  const papel = await papelNoGrupo(req.params.id, req.usuario.id);
  const [existe] = await consultar('SELECT 1 AS ok FROM grupos WHERE id = :id', { id: req.params.id });
  if (!existe) return erro(res, 'Grupo não encontrado.', 404);
  if (papel !== 'criador') return erro(res, 'Só quem criou o grupo pode excluí-lo.', 403);
  await consultar('DELETE FROM grupos WHERE id = :id AND criador_id = :eu RETURNING id', { id: req.params.id, eu: req.usuario.id });
  return res.json({ ok: true });
}

async function membros(req, res) {
  if (!idValido(req.params.id)) return erro(res, 'Grupo não encontrado.', 404);
  const [existe] = await consultar('SELECT 1 AS ok FROM grupos WHERE id = :id', { id: req.params.id });
  if (!existe) return erro(res, 'Grupo não encontrado.', 404);
  const limite = limiteDe(req.query.limite, 30, 50);
  const deslocamento = Math.max(0, Math.min(Number.parseInt(req.query.deslocamento, 10) || 0, 5000));
  const linhas = await consultar(
    `SELECT u.id, u.nome, u.avatar_url, u.bio, m.papel, m.entrou_em
       FROM grupo_membros m JOIN usuarios u ON u.id = m.usuario_id
      WHERE m.grupo_id = :grupo AND NOT (${bloqueioEntre('u.id', 'CAST(:eu AS bigint)')})
      ORDER BY CASE m.papel WHEN 'criador' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, m.entrou_em, u.id
      LIMIT :limite OFFSET :deslocamento`,
    { grupo: req.params.id, eu: req.usuario.id, limite: limite + 1, deslocamento });
  return res.json({
    membros: linhas.slice(0, limite).map((l) => ({ ...pessoaPublica(l.id, l.nome, l.avatar_url), bio: l.bio || '', papel: l.papel, entrouEm: l.entrou_em, eu: String(l.id) === String(req.usuario.id) })),
    proximo: linhas.length > limite ? deslocamento + limite : null,
  });
}

async function participar(req, res) {
  if (!idValido(req.params.id)) return erro(res, 'Grupo não encontrado.', 404);
  const [g] = await consultar('SELECT criador_id FROM grupos WHERE id = :id', { id: req.params.id });
  if (!g) return erro(res, 'Grupo não encontrado.', 404);
  if (req.method === 'DELETE' && String(g.criador_id) === String(req.usuario.id)) {
    return erro(res, 'Quem criou o grupo deve permanecer nele. Transfira a criação para outra pessoa ou exclua o grupo.', 400, 'criador_permanece');
  }
  if (req.method === 'PUT') {
    const entrou = await consultar("INSERT INTO grupo_membros (grupo_id, usuario_id, papel) VALUES (:id, :eu, 'membro') ON CONFLICT DO NOTHING RETURNING grupo_id", { id: req.params.id, eu: req.usuario.id });
    if (entrou.length) await notificar({ para: g.criador_id, ator: req.usuario.id, tipo: 'grupo_entrada', grupoId: req.params.id });
  } else {
    await consultar('DELETE FROM grupo_membros WHERE grupo_id = :id AND usuario_id = :eu RETURNING grupo_id', { id: req.params.id, eu: req.usuario.id });
  }
  return res.json({ ok: true });
}

// Remover alguém: o criador remove admins e membros; admins removem só membros comuns.
async function removerMembro(req, res) {
  if (!idValido(req.params.id) || !idValido(req.params.usuarioId)) return erro(res, 'Pedido inválido.');
  if (String(req.params.usuarioId) === String(req.usuario.id)) return erro(res, 'Para sair do grupo, use a opção "Sair do grupo".');
  const meuPapel = await papelNoGrupo(req.params.id, req.usuario.id);
  if (!meuPapel) return erro(res, 'Grupo não encontrado.', 404);
  if (!moderaGrupo(meuPapel)) return erro(res, 'Só quem cria ou administra o grupo pode remover membros.', 403);
  const papelAlvo = await papelNoGrupo(req.params.id, req.params.usuarioId);
  if (!papelAlvo) return erro(res, 'Essa pessoa não participa do grupo.', 404);
  if (papelAlvo === 'criador' || (papelAlvo === 'admin' && meuPapel !== 'criador')) {
    return erro(res, papelAlvo === 'criador' ? 'Quem criou o grupo não pode ser removido.' : 'Só quem criou o grupo pode remover administradores.', 403);
  }
  await sequelize.transaction(async (t) => {
    await consultar('DELETE FROM grupo_membros WHERE grupo_id = :id AND usuario_id = :alvo RETURNING grupo_id', { id: req.params.id, alvo: req.params.usuarioId }, t);
    await notificar({ para: req.params.usuarioId, ator: req.usuario.id, tipo: 'grupo_removido', grupoId: req.params.id }, t);
  });
  return res.json({ ok: true });
}

// Promover/rebaixar administradores: somente o criador.
async function definirPapel(req, res) {
  if (!idValido(req.params.id) || !idValido(req.params.usuarioId)) return erro(res, 'Pedido inválido.');
  if (!camposPermitidos(req.body, ['papel']) || !['admin', 'membro'].includes(req.body.papel)) return erro(res, 'Escolha administrador ou membro.');
  const meuPapel = await papelNoGrupo(req.params.id, req.usuario.id);
  if (!meuPapel) return erro(res, 'Grupo não encontrado.', 404);
  if (meuPapel !== 'criador') return erro(res, 'Só quem criou o grupo pode definir administradores.', 403);
  const papelAlvo = await papelNoGrupo(req.params.id, req.params.usuarioId);
  if (!papelAlvo) return erro(res, 'Essa pessoa não participa do grupo.', 404);
  if (papelAlvo === 'criador') return erro(res, 'O papel de quem criou o grupo não muda aqui.', 400);
  if (papelAlvo !== req.body.papel) {
    await consultar('UPDATE grupo_membros SET papel = :papel WHERE grupo_id = :id AND usuario_id = :alvo RETURNING grupo_id', { papel: req.body.papel, id: req.params.id, alvo: req.params.usuarioId });
    await notificar({ para: req.params.usuarioId, ator: req.usuario.id, tipo: 'grupo_papel', grupoId: req.params.id, detalhe: req.body.papel });
  }
  return res.json({ ok: true, papel: req.body.papel });
}

// Transferir a criação para outra pessoa do grupo (o criador anterior passa a administrador).
async function transferirCriacao(req, res) {
  if (!idValido(req.params.id)) return erro(res, 'Grupo não encontrado.', 404);
  if (!camposPermitidos(req.body, ['usuarioId']) || !idValido(req.body.usuarioId)) return erro(res, 'Escolha uma pessoa do grupo.');
  const meuPapel = await papelNoGrupo(req.params.id, req.usuario.id);
  if (!meuPapel) return erro(res, 'Grupo não encontrado.', 404);
  if (meuPapel !== 'criador') return erro(res, 'Só quem criou o grupo pode transferir a criação.', 403);
  if (String(req.body.usuarioId) === String(req.usuario.id)) return erro(res, 'Escolha outra pessoa.');
  if (!(await papelNoGrupo(req.params.id, req.body.usuarioId))) return erro(res, 'Essa pessoa precisa participar do grupo.', 404);
  await sequelize.transaction(async (t) => {
    await consultar("UPDATE grupo_membros SET papel = 'admin' WHERE grupo_id = :id AND usuario_id = :eu RETURNING grupo_id", { id: req.params.id, eu: req.usuario.id }, t);
    await consultar("UPDATE grupo_membros SET papel = 'criador' WHERE grupo_id = :id AND usuario_id = :novo RETURNING grupo_id", { id: req.params.id, novo: req.body.usuarioId }, t);
    await consultar('UPDATE grupos SET criador_id = :novo WHERE id = :id RETURNING id', { id: req.params.id, novo: req.body.usuarioId }, t);
    await notificar({ para: req.body.usuarioId, ator: req.usuario.id, tipo: 'grupo_papel', grupoId: req.params.id, detalhe: 'criador' }, t);
  });
  return res.json({ ok: true });
}

module.exports = { grupos, criarGrupo, editarGrupo, excluirGrupo, membros, participar, removerMembro, definirPapel, transferirCriacao };
