'use strict';

const { consultar } = require('../config/database');
const { avaliarConquistas } = require('../services/progresso');
const { bloqueioEntre, existeBloqueio, papelNoGrupo, moderaGrupo, notificar } = require('../services/social');
const {
  TAGS_PUBLICAS, TAGS_FILTRO, normalizarTexto, idValido, limiteDe, nomePublico, iniciais, corDoUsuario, camposPermitidos,
} = require('../utils/validacao');

const LIMITE_TEXTO = 280;
const EU = 'CAST(:eu AS bigint)';

const autorDe = (id, nome, avatarUrl) => ({ avatarUrl: avatarUrl || null, id: String(id), nome: nomePublico(nome), iniciais: iniciais(nome), cor: corDoUsuario(id) });

function apresentarPublicacao(l, euId) {
  const meu = euId != null && String(l.autor_id) === String(euId);
  return {
    id: String(l.id),
    grupoId: l.grupo_id ? String(l.grupo_id) : null,
    grupo: l.grupo_id ? { id: String(l.grupo_id), nome: l.grupo_nome } : null,
    autor: autorDe(l.autor_id, l.autor_nome, l.autor_avatar),
    tag: l.tag,
    corpo: l.corpo,
    curtidas: Number(l.curtidas),
    comentarios: Number(l.comentarios),
    curtiu: Boolean(l.curtiu),
    meu,
    podeExcluir: meu || Boolean(l.pode_moderar),
    criadoEm: l.criado_em,
  };
}

// Quem bloqueou ou foi bloqueado, e conteúdos que eu denunciei, não aparecem para mim.
const VISIVEL = `NOT (${bloqueioEntre('p.usuario_id', EU)})
  AND NOT EXISTS (SELECT 1 FROM denuncias d WHERE d.denunciante_id = ${EU} AND d.tipo = 'publicacao' AND d.alvo_id = p.id)`;

const SELECT_PUBLICACAO = `
  SELECT p.id, p.grupo_id, p.tag, p.corpo, p.criado_em, u.id AS autor_id, u.nome AS autor_nome, u.avatar_url AS autor_avatar, g.nome AS grupo_nome,
         (SELECT count(*) FROM curtidas c WHERE c.publicacao_id = p.id) AS curtidas,
         (SELECT count(*) FROM comentarios m WHERE m.publicacao_id = p.id) AS comentarios,
         EXISTS (SELECT 1 FROM curtidas c WHERE c.publicacao_id = p.id AND c.usuario_id = ${EU}) AS curtiu,
         EXISTS (SELECT 1 FROM grupo_membros gm WHERE gm.grupo_id = p.grupo_id AND gm.usuario_id = ${EU} AND gm.papel IN ('criador', 'admin')) AS pode_moderar
    FROM publicacoes p JOIN usuarios u ON u.id = p.usuario_id LEFT JOIN grupos g ON g.id = p.grupo_id`;

async function buscarUma(id, euId) {
  const [linha] = await consultar(`${SELECT_PUBLICACAO} WHERE p.id = :id`, { id, eu: euId || 0 });
  return linha ? apresentarPublicacao(linha, euId) : null;
}

async function listar(req, res) {
  const limite = limiteDe(req.query.limite, 20, 50);
  const euId = req.usuario ? req.usuario.id : null;
  const filtros = [VISIVEL];
  const valores = { eu: euId || 0, limite: limite + 1 };
  if (req.query.tag) {
    if (!TAGS_FILTRO.includes(req.query.tag)) return res.status(400).json({ mensagem: 'Categoria inválida.', codigo: 'dados_invalidos' });
    filtros.push('p.tag = :tag');
    valores.tag = req.query.tag;
  }
  if (req.query.cursor) {
    if (!idValido(req.query.cursor)) return res.status(400).json({ mensagem: 'Cursor inválido.', codigo: 'dados_invalidos' });
    filtros.push('p.id < :cursor');
    valores.cursor = req.query.cursor;
  }
  if (req.query.publicacao) {
    if (!idValido(req.query.publicacao)) return res.status(400).json({ mensagem: 'Publicação inválida.', codigo: 'dados_invalidos' });
    filtros.push('p.id = :unica');
    valores.unica = req.query.publicacao;
  }
  if (!req.query.publicacao) {
    if (req.query.autor) {
      // Publicações de uma pessoa: as da comunidade geral e as de grupos (todos os grupos são públicos para leitura).
      if (!idValido(req.query.autor)) return res.status(400).json({ mensagem: 'Pessoa inválida.', codigo: 'dados_invalidos' });
      filtros.push('p.usuario_id = :autor'); valores.autor = req.query.autor;
    } else if (req.query.grupo) {
      if (!idValido(req.query.grupo)) return res.status(400).json({ mensagem: 'Grupo inválido.', codigo: 'dados_invalidos' });
      filtros.push('p.grupo_id = :grupo'); valores.grupo = req.query.grupo;
    } else filtros.push('p.grupo_id IS NULL');
    if (req.query.seguidos === '1') {
      if (!euId) return res.status(401).json({ mensagem: 'Entre para ver quem você segue.', codigo: 'nao_autenticado' });
      filtros.push('EXISTS (SELECT 1 FROM seguidores s WHERE s.usuario_id = :eu AND s.seguido_id = p.usuario_id)');
    }
  }
  const linhas = await consultar(`${SELECT_PUBLICACAO} WHERE ${filtros.join(' AND ')} ORDER BY p.id DESC LIMIT :limite`, valores);
  const temMais = linhas.length > limite;
  const pagina = linhas.slice(0, limite);
  return res.json({
    publicacoes: pagina.map((l) => apresentarPublicacao(l, euId)),
    proximoCursor: temMais ? String(pagina[pagina.length - 1].id) : null,
  });
}

async function criar(req, res) {
  if (!camposPermitidos(req.body, ['corpo', 'tag', 'grupoId'])) return res.status(400).json({ mensagem: 'Dados inválidos.', codigo: 'dados_invalidos' });
  const corpo = normalizarTexto(req.body.corpo);
  const tag = typeof req.body.tag === 'string' ? req.body.tag : '';
  const permitidas = req.usuario.editor ? TAGS_FILTRO : TAGS_PUBLICAS;
  if (!permitidas.includes(tag)) return res.status(400).json({ mensagem: 'Escolha uma categoria válida.', campo: 'tag', codigo: 'dados_invalidos' });
  if (!corpo) return res.status(400).json({ mensagem: 'Escreva algo para publicar.', campo: 'corpo', codigo: 'dados_invalidos' });
  if (corpo.length > LIMITE_TEXTO) return res.status(400).json({ mensagem: `O texto pode ter até ${LIMITE_TEXTO} caracteres.`, campo: 'corpo', codigo: 'dados_invalidos' });
  const grupo = req.body.grupoId ?? null;
  if (grupo !== null) {
    if (!['string', 'number'].includes(typeof grupo) || !idValido(grupo)) return res.status(400).json({ mensagem: 'Grupo inválido.', codigo: 'dados_invalidos' });
    if (!(await papelNoGrupo(grupo, req.usuario.id))) return res.status(403).json({ mensagem: 'Entre no grupo para publicar.', codigo: 'sem_permissao' });
  }
  const [nova] = await consultar(
    'INSERT INTO publicacoes (usuario_id, tag, corpo, grupo_id) VALUES (:id, :tag, :corpo, :grupo) RETURNING id',
    { id: req.usuario.id, tag, corpo, grupo },
  );
  const conquistas = await avaliarConquistas(req.usuario);
  return res.status(201).json({ publicacao: await buscarUma(nova.id, req.usuario.id), conquistas });
}

// A própria pessoa pode excluir; em grupos, quem cria ou administra pode moderar (e o autor é avisado).
async function excluir(req, res) {
  if (!idValido(req.params.id)) return res.status(404).json({ mensagem: 'Publicação não encontrada.', codigo: 'nao_encontrado' });
  const [p] = await consultar('SELECT usuario_id, grupo_id FROM publicacoes WHERE id = :id', { id: req.params.id });
  if (!p) return res.status(404).json({ mensagem: 'Publicação não encontrada.', codigo: 'nao_encontrado' });
  const minha = String(p.usuario_id) === String(req.usuario.id);
  const moderador = !minha && p.grupo_id ? moderaGrupo(await papelNoGrupo(p.grupo_id, req.usuario.id)) : false;
  if (!minha && !moderador) return res.status(403).json({ mensagem: 'Você não pode excluir esta publicação.', codigo: 'sem_permissao' });
  await consultar('DELETE FROM publicacoes WHERE id = :id RETURNING id', { id: req.params.id });
  if (moderador) await notificar({ para: p.usuario_id, ator: req.usuario.id, tipo: 'conteudo_removido', grupoId: p.grupo_id });
  return res.json({ ok: true });
}

async function existe(id) {
  if (!idValido(id)) return false;
  const linhas = await consultar('SELECT 1 FROM publicacoes WHERE id = :id', { id });
  return linhas.length > 0;
}

async function contarCurtidas(id) {
  const [l] = await consultar('SELECT count(*) AS total FROM curtidas WHERE publicacao_id = :id', { id });
  return Number(l.total);
}

async function curtir(req, res) {
  if (!(await existe(req.params.id))) return res.status(404).json({ mensagem: 'Publicação não encontrada.', codigo: 'nao_encontrado' });
  await consultar('INSERT INTO curtidas (publicacao_id, usuario_id) VALUES (:id, :eu) ON CONFLICT DO NOTHING RETURNING publicacao_id', { id: req.params.id, eu: req.usuario.id });
  return res.json({ curtiu: true, curtidas: await contarCurtidas(req.params.id) });
}

async function descurtir(req, res) {
  if (!(await existe(req.params.id))) return res.status(404).json({ mensagem: 'Publicação não encontrada.', codigo: 'nao_encontrado' });
  await consultar('DELETE FROM curtidas WHERE publicacao_id = :id AND usuario_id = :eu RETURNING publicacao_id', { id: req.params.id, eu: req.usuario.id });
  return res.json({ curtiu: false, curtidas: await contarCurtidas(req.params.id) });
}

const apresentarComentario = (l) => ({
  id: String(l.id), autor: autorDe(l.autor_id, l.autor_nome, l.autor_avatar), corpo: l.corpo, criadoEm: l.criado_em,
  meu: Boolean(l.meu), podeExcluir: Boolean(l.pode_excluir),
});

async function listarComentarios(req, res) {
  if (!(await existe(req.params.id))) return res.status(404).json({ mensagem: 'Publicação não encontrada.', codigo: 'nao_encontrado' });
  const linhas = await consultar(
    `SELECT m.id, m.corpo, m.criado_em, u.id AS autor_id, u.nome AS autor_nome, u.avatar_url AS autor_avatar,
            (m.usuario_id = ${EU}) AS meu,
            (m.usuario_id = ${EU} OR p.usuario_id = ${EU} OR EXISTS (SELECT 1 FROM grupo_membros gm WHERE gm.grupo_id = p.grupo_id AND gm.usuario_id = ${EU} AND gm.papel IN ('criador', 'admin'))) AS pode_excluir
       FROM comentarios m JOIN usuarios u ON u.id = m.usuario_id JOIN publicacoes p ON p.id = m.publicacao_id
      WHERE m.publicacao_id = :id AND NOT (${bloqueioEntre('m.usuario_id', EU)})
        AND NOT EXISTS (SELECT 1 FROM denuncias d WHERE d.denunciante_id = ${EU} AND d.tipo = 'comentario' AND d.alvo_id = m.id)
      ORDER BY m.id ASC LIMIT 200`,
    { id: req.params.id, eu: req.usuario ? req.usuario.id : 0 },
  );
  return res.json({ comentarios: linhas.map(apresentarComentario) });
}

async function comentar(req, res) {
  if (!camposPermitidos(req.body, ['corpo'])) return res.status(400).json({ mensagem: 'Dados inválidos.', codigo: 'dados_invalidos' });
  if (!idValido(req.params.id)) return res.status(404).json({ mensagem: 'Publicação não encontrada.', codigo: 'nao_encontrado' });
  const [post] = await consultar('SELECT usuario_id, grupo_id FROM publicacoes WHERE id = :id', { id: req.params.id });
  if (!post || await existeBloqueio(req.usuario.id, post.usuario_id)) return res.status(404).json({ mensagem: 'Publicação não encontrada.', codigo: 'nao_encontrado' });
  if (post.grupo_id && !(await papelNoGrupo(post.grupo_id, req.usuario.id))) return res.status(403).json({ mensagem: 'Entre no grupo para comentar.', codigo: 'sem_permissao' });
  const corpo = normalizarTexto(req.body.corpo);
  if (!corpo) return res.status(400).json({ mensagem: 'Escreva um comentário.', campo: 'corpo', codigo: 'dados_invalidos' });
  if (corpo.length > LIMITE_TEXTO) return res.status(400).json({ mensagem: `O comentário pode ter até ${LIMITE_TEXTO} caracteres.`, campo: 'corpo', codigo: 'dados_invalidos' });
  const [nova] = await consultar(
    'INSERT INTO comentarios (publicacao_id, usuario_id, corpo) VALUES (:id, :eu, :corpo) RETURNING id, corpo, criado_em',
    { id: req.params.id, eu: req.usuario.id, corpo },
  );
  if (String(post.usuario_id) !== String(req.usuario.id)) {
    const [repetida] = await consultar(
      "SELECT 1 AS ok FROM notificacoes WHERE usuario_id = :autor AND ator_id = :eu AND publicacao_id = :id AND tipo = 'comentario' AND lida_em IS NULL",
      { autor: post.usuario_id, eu: req.usuario.id, id: req.params.id });
    if (!repetida) await notificar({ para: post.usuario_id, ator: req.usuario.id, tipo: 'comentario', publicacaoId: req.params.id, grupoId: post.grupo_id });
  }
  return res.status(201).json({
    comentario: apresentarComentario({ ...nova, autor_id: req.usuario.id, autor_nome: req.usuario.nome, autor_avatar: req.usuario.avatar_url, meu: true, pode_excluir: true }),
  });
}

// Autor do comentário, autor da publicação e (em grupos) quem cria ou administra podem excluir.
async function excluirComentario(req, res) {
  if (!idValido(req.params.id)) return res.status(404).json({ mensagem: 'Comentário não encontrado.', codigo: 'nao_encontrado' });
  const [c] = await consultar(
    'SELECT m.usuario_id, p.usuario_id AS autor_post, p.grupo_id FROM comentarios m JOIN publicacoes p ON p.id = m.publicacao_id WHERE m.id = :id', { id: req.params.id });
  if (!c) return res.status(404).json({ mensagem: 'Comentário não encontrado.', codigo: 'nao_encontrado' });
  const meu = String(c.usuario_id) === String(req.usuario.id);
  const donoDaPublicacao = String(c.autor_post) === String(req.usuario.id);
  const moderador = !meu && c.grupo_id ? moderaGrupo(await papelNoGrupo(c.grupo_id, req.usuario.id)) : false;
  if (!meu && !donoDaPublicacao && !moderador) return res.status(403).json({ mensagem: 'Você não pode excluir este comentário.', codigo: 'sem_permissao' });
  await consultar('DELETE FROM comentarios WHERE id = :id RETURNING id', { id: req.params.id });
  if (moderador) await notificar({ para: c.usuario_id, ator: req.usuario.id, tipo: 'conteudo_removido', grupoId: c.grupo_id });
  return res.json({ ok: true });
}

async function resumo(req, res) {
  const [l] = await consultar(
    `SELECT (SELECT count(*) FROM usuarios) AS membros,
            (SELECT count(*) FROM publicacoes
              WHERE criado_em >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo') AS posts_hoje`,
  );
  return res.json({ membros: Number(l.membros), postsHoje: Number(l.posts_hoje) });
}

module.exports = { listar, criar, excluir, curtir, descurtir, listarComentarios, comentar, excluirComentario, resumo };
