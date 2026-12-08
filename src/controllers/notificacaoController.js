'use strict';

// Notificações internas: pedidos de amizade e respostas relevantes. Ficam apenas no site.
const { consultar } = require('../config/database');
const { idValido, limiteDe, camposPermitidos } = require('../utils/validacao');
const { bloqueioEntre, pessoaPublica } = require('../services/social');

async function listar(req, res) {
  const limite = limiteDe(req.query.limite, 30, 50);
  const valores = { eu: req.usuario.id, limite: limite + 1 };
  let corte = '';
  if (req.query.cursor) {
    if (!idValido(req.query.cursor)) return res.status(400).json({ mensagem: 'Cursor inválido.', codigo: 'dados_invalidos' });
    corte = 'AND n.id < CAST(:cursor AS bigint)';
    valores.cursor = req.query.cursor;
  }
  const linhas = await consultar(
    `SELECT n.id, n.tipo, n.detalhe, n.publicacao_id, n.grupo_id, n.lida_em, n.criado_em,
            u.id AS ator_id, u.nome AS ator_nome, u.avatar_url AS ator_avatar, g.nome AS grupo_nome,
            CASE WHEN a.menor_id IS NULL THEN 'nenhuma' WHEN a.aceita THEN 'amigos' WHEN a.recusada_em IS NOT NULL THEN 'nenhuma'
                 WHEN a.solicitante_id = CAST(:eu AS bigint) THEN 'enviado' ELSE 'recebido' END AS amizade
       FROM notificacoes n
       LEFT JOIN usuarios u ON u.id = n.ator_id
       LEFT JOIN grupos g ON g.id = n.grupo_id
       LEFT JOIN amizades a ON u.id IS NOT NULL AND a.menor_id = LEAST(u.id, CAST(:eu AS bigint)) AND a.maior_id = GREATEST(u.id, CAST(:eu AS bigint))
      WHERE n.usuario_id = CAST(:eu AS bigint) ${corte} AND NOT (u.id IS NOT NULL AND ${bloqueioEntre('u.id', 'CAST(:eu AS bigint)')})
      ORDER BY n.id DESC LIMIT :limite`,
    valores);
  const pagina = linhas.slice(0, limite);
  const [{ total }] = await consultar('SELECT count(*) AS total FROM notificacoes WHERE usuario_id = :eu AND lida_em IS NULL', { eu: req.usuario.id });
  return res.json({
    notificacoes: pagina.map((l) => ({
      id: String(l.id),
      tipo: l.tipo,
      detalhe: l.detalhe,
      lida: Boolean(l.lida_em),
      criadoEm: l.criado_em,
      ator: l.ator_id ? pessoaPublica(l.ator_id, l.ator_nome, l.ator_avatar) : null,
      grupo: l.grupo_id ? { id: String(l.grupo_id), nome: l.grupo_nome } : null,
      publicacaoId: l.publicacao_id ? String(l.publicacao_id) : null,
      amizade: l.amizade, // permite aceitar/recusar o pedido direto na lista, enquanto ele estiver pendente
    })),
    naoLidas: Number(total),
    proximoCursor: linhas.length > limite ? String(pagina[pagina.length - 1].id) : null,
  });
}

async function marcarLidas(req, res) {
  if (!camposPermitidos(req.body, ['ids', 'todas'])) return res.status(400).json({ mensagem: 'Dados inválidos.', codigo: 'dados_invalidos' });
  if (req.body.todas === true) {
    await consultar('UPDATE notificacoes SET lida_em = now() WHERE usuario_id = :eu AND lida_em IS NULL RETURNING id', { eu: req.usuario.id });
  } else {
    const ids = req.body.ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 || !ids.every((i) => (typeof i === 'string' || typeof i === 'number') && idValido(i))) {
      return res.status(400).json({ mensagem: 'Informe as notificações a marcar como lidas.', codigo: 'dados_invalidos' });
    }
    await consultar('UPDATE notificacoes SET lida_em = now() WHERE usuario_id = :eu AND lida_em IS NULL AND id IN (:ids) RETURNING id', { eu: req.usuario.id, ids: ids.map(String) });
  }
  const [{ total }] = await consultar('SELECT count(*) AS total FROM notificacoes WHERE usuario_id = :eu AND lida_em IS NULL', { eu: req.usuario.id });
  return res.json({ ok: true, naoLidas: Number(total) });
}

module.exports = { listar, marcarLidas };
