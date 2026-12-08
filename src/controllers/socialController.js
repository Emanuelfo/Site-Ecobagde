'use strict';

// Pessoas, perfil público, seguir, amizade, bloqueios e resumo social.
const { consultar, sequelize } = require('../config/database');
const { calcularNivel } = require('../services/gamificacao');
const { nomePublico, normalizarTexto, idValido, limiteDe } = require('../utils/validacao');
const {
  DIAS_ESPERA_APOS_RECUSA, MAX_PEDIDOS_ENVIADOS, bloqueioEntre, existeBloqueio, notificar, removerNotificacoes, pessoaPublica,
} = require('../services/social');

const erro = (res, mensagem, status = 400, codigo) => res.status(status).json({ mensagem, codigo: codigo || (status === 404 ? 'nao_encontrado' : 'dados_invalidos') });

const PAR = 'a.menor_id = LEAST(u.id, CAST(:eu AS bigint)) AND a.maior_id = GREATEST(u.id, CAST(:eu AS bigint))';
const ESTADO_AMIZADE = `CASE WHEN a.menor_id IS NULL THEN 'nenhuma' WHEN a.aceita THEN 'amigos'
  WHEN a.recusada_em IS NOT NULL THEN 'nenhuma' WHEN a.solicitante_id = CAST(:eu AS bigint) THEN 'enviado' ELSE 'recebido' END`;
const EM_COMUM = `(SELECT count(*) FROM grupo_membros m1 JOIN grupo_membros m2 ON m2.grupo_id = m1.grupo_id
  WHERE m1.usuario_id = CAST(:eu AS bigint) AND m2.usuario_id = u.id)`;
const DE = `FROM usuarios u
  LEFT JOIN seguidores s ON s.usuario_id = CAST(:eu AS bigint) AND s.seguido_id = u.id
  LEFT JOIN amizades a ON ${PAR}`;
const SEM_BLOQUEIO = `NOT (${bloqueioEntre('u.id', 'CAST(:eu AS bigint)')})`;

const FILTROS = {
  todos: 'true',
  descobrir: '(a.menor_id IS NULL OR a.recusada_em IS NOT NULL)',
  amigos: 'a.aceita = true',
  recebidos: 'a.aceita = false AND a.recusada_em IS NULL AND a.solicitante_id <> CAST(:eu AS bigint)',
  enviados: 'a.aceita = false AND a.recusada_em IS NULL AND a.solicitante_id = CAST(:eu AS bigint)',
  seguindo: 's.usuario_id IS NOT NULL',
};
FILTROS.pedidos = FILTROS.recebidos; // nome antigo

const apresentarPessoa = (l) => ({
  ...pessoaPublica(l.id, l.nome, l.avatar_url),
  bio: l.bio || '',
  seguindo: Boolean(l.seguindo),
  amizade: l.amizade,
  gruposEmComum: Number(l.em_comum || 0),
});

async function pessoas(req, res) {
  if (req.params.id && !idValido(req.params.id)) return erro(res, 'Pessoa inválida.');
  const filtro = req.query.filtro || 'todos';
  if (!Object.prototype.hasOwnProperty.call(FILTROS, filtro)) return erro(res, 'Filtro inválido.');
  // A busca só vê o primeiro nome: sobrenomes não são exibidos e não podem ser pesquisados.
  const q = normalizarTexto(req.query.q).split(' ')[0].slice(0, 40);
  const limite = limiteDe(req.query.limite, 24, 50);
  const deslocamento = Math.max(0, Math.min(Number.parseInt(req.query.deslocamento, 10) || 0, 5000));
  const linhas = await consultar(
    `SELECT u.id, u.nome, u.avatar_url, u.bio, s.usuario_id IS NOT NULL AS seguindo, ${ESTADO_AMIZADE} AS amizade, ${EM_COMUM} AS em_comum
       ${DE}
      WHERE u.id <> CAST(:eu AS bigint) AND ${SEM_BLOQUEIO}
        AND strpos(lower(split_part(u.nome, ' ', 1)), lower(:q)) > 0 AND (${FILTROS[filtro]}) ${req.params.id ? 'AND u.id = CAST(:id AS bigint)' : ''}
      ORDER BY ${filtro === 'descobrir' ? `${EM_COMUM} DESC, ` : ''}u.nome, u.id LIMIT :limite OFFSET :deslocamento`,
    { eu: req.usuario.id, q, id: req.params.id || 0, limite: limite + 1, deslocamento },
  );
  const pagina = linhas.slice(0, limite);
  return res.json({ pessoas: pagina.map(apresentarPessoa), proximo: linhas.length > limite ? deslocamento + limite : null });
}

async function perfil(req, res) {
  if (!idValido(req.params.id)) return erro(res, 'Pessoa inválida.');
  const [l] = await consultar(
    `SELECT u.id, u.nome, u.avatar_url, u.bio, u.xp, u.criado_em, s.usuario_id IS NOT NULL AS seguindo, ${ESTADO_AMIZADE} AS amizade, ${EM_COMUM} AS em_comum,
            (SELECT count(*) FROM publicacoes p WHERE p.usuario_id = u.id AND p.grupo_id IS NULL) AS publicacoes,
            (SELECT count(*) FROM seguidores f WHERE f.seguido_id = u.id) AS seguidores
       ${DE} WHERE u.id = CAST(:id AS bigint) AND ${SEM_BLOQUEIO}`,
    { eu: req.usuario.id, id: req.params.id },
  );
  if (!l) return erro(res, 'Pessoa não encontrada.', 404);
  const grupos = await consultar(
    `SELECT g.id, g.nome, g.tema, g.imagem_url, (SELECT count(*) FROM grupo_membros x WHERE x.grupo_id = g.id) AS membros
       FROM grupo_membros m JOIN grupos g ON g.id = m.grupo_id WHERE m.usuario_id = CAST(:id AS bigint) ORDER BY m.entrou_em DESC, g.id DESC LIMIT 12`,
    { id: req.params.id },
  );
  const nivel = calcularNivel(l.xp);
  return res.json({
    pessoa: {
      ...apresentarPessoa(l),
      eu: String(l.id) === String(req.usuario.id),
      nivel: { numero: nivel.numero, titulo: nivel.titulo },
      membroDesde: l.criado_em,
      publicacoes: Number(l.publicacoes),
      seguidores: Number(l.seguidores),
      grupos: grupos.map((g) => ({ id: String(g.id), nome: g.nome, tema: g.tema, imagemUrl: g.imagem_url || null, membros: Number(g.membros) })),
    },
  });
}

// Confirma que a pessoa existe e não há bloqueio entre as duas. Bloqueio responde como "não encontrada".
async function alvo(req, res, { permitirBloqueada = false } = {}) {
  if (!idValido(req.params.id) || String(req.params.id) === String(req.usuario.id)) { erro(res, 'Escolha outra pessoa.'); return false; }
  const [u] = await consultar('SELECT id FROM usuarios WHERE id = :id', { id: req.params.id });
  if (!u || (!permitirBloqueada && await existeBloqueio(req.usuario.id, req.params.id))) { erro(res, 'Pessoa não encontrada.', 404); return false; }
  return true;
}

async function seguir(req, res) {
  if (!(await alvo(req, res))) return;
  const sql = req.method === 'PUT'
    ? 'INSERT INTO seguidores (usuario_id, seguido_id) VALUES (:eu, :id) ON CONFLICT DO NOTHING RETURNING usuario_id'
    : 'DELETE FROM seguidores WHERE usuario_id = :eu AND seguido_id = :id RETURNING usuario_id';
  await consultar(sql, { eu: req.usuario.id, id: req.params.id });
  return res.json({ ok: true });
}

const paramsPar = (req) => ({ eu: req.usuario.id, id: req.params.id });
const PAR_SQL = 'menor_id = LEAST(CAST(:eu AS bigint), CAST(:id AS bigint)) AND maior_id = GREATEST(CAST(:eu AS bigint), CAST(:id AS bigint))';

async function amizade(req, res) {
  const valores = paramsPar(req);
  if (req.method === 'POST') return enviarPedido(req, res, valores);
  if (req.method === 'PUT') return aceitarPedido(req, res, valores);
  return desfazer(req, res, valores);
}

async function enviarPedido(req, res, valores) {
  if (!(await alvo(req, res))) return;
  await sequelize.transaction(async (t) => {
    const [atual] = await consultar(`SELECT solicitante_id, aceita, recusada_em, (recusada_em > now() - make_interval(days => ${DIAS_ESPERA_APOS_RECUSA})) AS em_espera FROM amizades WHERE ${PAR_SQL} FOR UPDATE`, valores, t);
    const meu = atual && String(atual.solicitante_id) === String(req.usuario.id);
    if (atual && atual.aceita) return res.json({ ok: true, amizade: 'amigos' });
    if (atual && !atual.recusada_em && meu) return res.json({ ok: true, amizade: 'enviado' });
    if (atual && !atual.recusada_em && !meu) {
      // A outra pessoa já tinha pedido: o gesto equivale a aceitar.
      await consultar(`UPDATE amizades SET aceita = true WHERE ${PAR_SQL} RETURNING menor_id`, valores, t);
      await removerNotificacoes({ para: req.usuario.id, ator: req.params.id, tipo: 'amizade_pedido' }, t);
      await notificar({ para: req.params.id, ator: req.usuario.id, tipo: 'amizade_aceita' }, t);
      return res.json({ ok: true, amizade: 'amigos' });
    }
    if (atual && atual.recusada_em && meu && atual.em_espera) {
      return erro(res, 'Não foi possível enviar um pedido a esta pessoa agora. Tente novamente mais tarde.', 409, 'pedido_indisponivel');
    }
    const [{ total }] = await consultar('SELECT count(*) AS total FROM amizades WHERE solicitante_id = :eu AND aceita = false AND recusada_em IS NULL', valores, t);
    if (Number(total) >= MAX_PEDIDOS_ENVIADOS) {
      return erro(res, `Você já tem ${MAX_PEDIDOS_ENVIADOS} pedidos aguardando resposta. Cancele alguns ou espere as respostas.`, 409, 'limite_pedidos');
    }
    if (atual) {
      await consultar(`UPDATE amizades SET solicitante_id = :eu, aceita = false, recusada_em = NULL, criado_em = now() WHERE ${PAR_SQL} RETURNING menor_id`, valores, t);
    } else {
      await consultar(`INSERT INTO amizades (menor_id, maior_id, solicitante_id) VALUES (LEAST(CAST(:eu AS bigint), CAST(:id AS bigint)), GREATEST(CAST(:eu AS bigint), CAST(:id AS bigint)), :eu) RETURNING menor_id`, valores, t);
    }
    await removerNotificacoes({ para: req.params.id, ator: req.usuario.id, tipo: 'amizade_pedido' }, t);
    await notificar({ para: req.params.id, ator: req.usuario.id, tipo: 'amizade_pedido' }, t);
    return res.json({ ok: true, amizade: 'enviado' });
  });
}

async function aceitarPedido(req, res, valores) {
  if (!(await alvo(req, res))) return;
  await sequelize.transaction(async (t) => {
    const linhas = await consultar(
      `UPDATE amizades SET aceita = true WHERE ${PAR_SQL} AND solicitante_id = :id AND aceita = false AND recusada_em IS NULL RETURNING menor_id`, valores, t);
    if (!linhas.length) return erro(res, 'Pedido de amizade não encontrado.', 404);
    await removerNotificacoes({ para: req.usuario.id, ator: req.params.id, tipo: 'amizade_pedido' }, t);
    await notificar({ para: req.params.id, ator: req.usuario.id, tipo: 'amizade_aceita' }, t);
    return res.json({ ok: true, amizade: 'amigos' });
  });
}

// DELETE significa coisas diferentes conforme o estado: cancelar, recusar ou desfazer.
async function desfazer(req, res, valores) {
  if (!idValido(req.params.id) || String(req.params.id) === String(req.usuario.id)) return erro(res, 'Escolha outra pessoa.');
  await sequelize.transaction(async (t) => {
    const [atual] = await consultar(`SELECT solicitante_id, aceita, recusada_em FROM amizades WHERE ${PAR_SQL} FOR UPDATE`, valores, t);
    if (!atual) return res.json({ ok: true, acao: 'nada' });
    const meu = String(atual.solicitante_id) === String(req.usuario.id);
    if (atual.aceita) {
      await consultar(`DELETE FROM amizades WHERE ${PAR_SQL} RETURNING menor_id`, valores, t);
      return res.json({ ok: true, acao: 'desfez' });
    }
    if (meu) {
      await consultar(`DELETE FROM amizades WHERE ${PAR_SQL} RETURNING menor_id`, valores, t);
      await removerNotificacoes({ para: req.params.id, ator: req.usuario.id, tipo: 'amizade_pedido' }, t);
      return res.json({ ok: true, acao: 'cancelou' });
    }
    // Recusa silenciosa: quem pediu não recebe aviso e só poderá tentar de novo depois de alguns dias.
    await consultar(`UPDATE amizades SET recusada_em = now() WHERE ${PAR_SQL} AND recusada_em IS NULL RETURNING menor_id`, valores, t);
    await removerNotificacoes({ para: req.usuario.id, ator: req.params.id, tipo: 'amizade_pedido' }, t);
    return res.json({ ok: true, acao: 'recusou' });
  });
}

// --- Bloqueios -------------------------------------------------------------------------------------

async function bloquear(req, res) {
  if (!(await alvo(req, res, { permitirBloqueada: true }))) return;
  const valores = paramsPar(req);
  if (req.method === 'DELETE') {
    await consultar('DELETE FROM bloqueios WHERE usuario_id = :eu AND bloqueado_id = :id RETURNING usuario_id', valores);
    return res.json({ ok: true });
  }
  await sequelize.transaction(async (t) => {
    await consultar('INSERT INTO bloqueios (usuario_id, bloqueado_id) VALUES (:eu, :id) ON CONFLICT DO NOTHING RETURNING usuario_id', valores, t);
    await consultar(`DELETE FROM amizades WHERE ${PAR_SQL} RETURNING menor_id`, valores, t);
    await consultar('DELETE FROM seguidores WHERE (usuario_id = :eu AND seguido_id = :id) OR (usuario_id = :id AND seguido_id = :eu) RETURNING usuario_id', valores, t);
    await consultar('DELETE FROM notificacoes WHERE (usuario_id = :eu AND ator_id = :id) OR (usuario_id = :id AND ator_id = :eu) RETURNING id', valores, t);
  });
  return res.json({ ok: true });
}

async function listarBloqueios(req, res) {
  const linhas = await consultar(
    `SELECT u.id, u.nome, u.avatar_url FROM bloqueios b JOIN usuarios u ON u.id = b.bloqueado_id
      WHERE b.usuario_id = :eu ORDER BY b.criado_em DESC LIMIT 200`, { eu: req.usuario.id });
  return res.json({ bloqueios: linhas.map((l) => pessoaPublica(l.id, l.nome, l.avatar_url)) });
}

// --- Resumo para os contadores da navegação social ------------------------------------------------

async function resumo(req, res) {
  const [l] = await consultar(
    `SELECT
       (SELECT count(*) FROM amizades WHERE aceita AND (menor_id = :eu OR maior_id = :eu)) AS amigos,
       (SELECT count(*) FROM amizades WHERE NOT aceita AND recusada_em IS NULL AND solicitante_id <> :eu AND (menor_id = :eu OR maior_id = :eu)) AS recebidos,
       (SELECT count(*) FROM amizades WHERE NOT aceita AND recusada_em IS NULL AND solicitante_id = :eu AND (menor_id = :eu OR maior_id = :eu)) AS enviados,
       (SELECT count(*) FROM seguidores WHERE usuario_id = :eu) AS seguindo,
       (SELECT count(*) FROM grupo_membros WHERE usuario_id = :eu) AS grupos,
       (SELECT count(*) FROM notificacoes WHERE usuario_id = :eu AND lida_em IS NULL) AS nao_lidas`,
    { eu: req.usuario.id });
  return res.json({
    amigos: Number(l.amigos), recebidos: Number(l.recebidos), enviados: Number(l.enviados),
    seguindo: Number(l.seguindo), grupos: Number(l.grupos), naoLidas: Number(l.nao_lidas),
  });
}

module.exports = { pessoas, perfil, seguir, amizade, bloquear, listarBloqueios, resumo, nomePublico };
