'use strict';

// Regras compartilhadas da parte social: bloqueios, notificações internas e papéis de grupo.
const { consultar } = require('../config/database');
const { nomePublico, iniciais, corDoUsuario } = require('../utils/validacao');

const TEMAS = ['reciclagem', 'compostagem', 'hortas', 'consumo-consciente', 'preservacao', 'outros'];
const MOTIVOS = ['spam', 'assedio', 'odio', 'falso', 'improprio', 'outro'];
const DIAS_ESPERA_APOS_RECUSA = 7;
const MAX_PEDIDOS_ENVIADOS = 50;
const MAX_NOTIFICACOES = 200;

// Fragmento SQL (nunca recebe texto do usuário): há bloqueio em qualquer direção entre duas colunas/parâmetros.
const bloqueioEntre = (a, b) => `EXISTS (SELECT 1 FROM bloqueios bq WHERE (bq.usuario_id = ${a} AND bq.bloqueado_id = ${b}) OR (bq.usuario_id = ${b} AND bq.bloqueado_id = ${a}))`;

async function existeBloqueio(a, b, transaction) {
  const [linha] = await consultar(`SELECT ${bloqueioEntre('CAST(:a AS bigint)', 'CAST(:b AS bigint)')} AS bloqueado`, { a, b }, transaction);
  return Boolean(linha && linha.bloqueado);
}

// Papel de uma pessoa no grupo: 'criador', 'admin', 'membro' ou null.
async function papelNoGrupo(grupoId, usuarioId, transaction) {
  if (!usuarioId) return null;
  const [linha] = await consultar('SELECT papel FROM grupo_membros WHERE grupo_id = :grupoId AND usuario_id = :usuarioId', { grupoId, usuarioId }, transaction);
  return linha ? linha.papel : null;
}
const moderaGrupo = (papel) => papel === 'criador' || papel === 'admin';

// Notificação interna. Ignora autoavisos e pessoas bloqueadas; mantém só as últimas MAX_NOTIFICACOES.
async function notificar({ para, ator = null, tipo, grupoId = null, publicacaoId = null, detalhe = '' }, transaction) {
  if (ator && String(para) === String(ator)) return false;
  if (ator && await existeBloqueio(para, ator, transaction)) return false;
  await consultar(
    `INSERT INTO notificacoes (usuario_id, ator_id, tipo, grupo_id, publicacao_id, detalhe)
     VALUES (:para, :ator, :tipo, :grupoId, :publicacaoId, :detalhe) RETURNING id`,
    { para, ator, tipo, grupoId, publicacaoId, detalhe }, transaction,
  );
  await consultar(
    `DELETE FROM notificacoes WHERE usuario_id = :para AND id NOT IN
       (SELECT id FROM notificacoes WHERE usuario_id = :para ORDER BY id DESC LIMIT ${MAX_NOTIFICACOES}) RETURNING id`,
    { para }, transaction,
  );
  return true;
}

async function removerNotificacoes({ para, ator, tipo }, transaction) {
  await consultar('DELETE FROM notificacoes WHERE usuario_id = :para AND ator_id = :ator AND tipo = :tipo RETURNING id', { para, ator, tipo }, transaction);
}

// Dados públicos de uma pessoa: nunca inclui e-mail, hash, XP exato ou qualquer localização.
const pessoaPublica = (id, nome, avatarUrl) => ({
  id: String(id), nome: nomePublico(nome), iniciais: iniciais(nome), cor: corDoUsuario(id), avatarUrl: avatarUrl || null,
});

module.exports = {
  TEMAS, MOTIVOS, DIAS_ESPERA_APOS_RECUSA, MAX_PEDIDOS_ENVIADOS,
  bloqueioEntre, existeBloqueio, papelNoGrupo, moderaGrupo, notificar, removerNotificacoes, pessoaPublica,
};
