'use strict';

const { consultar } = require('../config/database');
const { NOME_COOKIE, lerCookie, verificarToken, hashDoToken, tokenRevogado } = require('../services/session');
const { logErro } = require('../utils/logErro');

const COLUNAS_USUARIO = 'id, nome, email, xp, ecopontos, notificacoes, editor, avatar_url, bio, criado_em';

// Retorna { usuario, token, exp } ou null quando não há sessão válida.
async function identificar(req) {
  const token = lerCookie(req, NOME_COOKIE);
  if (!token) return null;
  let carga;
  try {
    carga = verificarToken(token);
  } catch (_) {
    return null;
  }
  if (!carga || !/^[1-9]\d{0,17}$/.test(String(carga.id))) return null;
  if (await tokenRevogado(hashDoToken(token))) return null;
  const linhas = await consultar(`SELECT ${COLUNAS_USUARIO} FROM usuarios WHERE id = :id`, { id: carga.id });
  if (!linhas.length) return null;
  return { usuario: linhas[0], token, exp: carga.exp };
}

function negar(res) {
  return res.status(401).json({ mensagem: 'Sessão expirada. Entre novamente.', codigo: 'nao_autenticado' });
}

async function obrigatoria(req, res, next) {
  try {
    const sessao = await identificar(req);
    if (!sessao) return negar(res);
    req.usuario = sessao.usuario;
    req.sessao = sessao;
    return next();
  } catch (erro) {
    logErro('auth_falha', erro, req);
    return res.status(503).json({ mensagem: 'Não foi possível verificar sua sessão agora. Tente novamente.', codigo: 'servico_indisponivel' });
  }
}

// Segue sem usuário quando a credencial está ausente ou inválida.
async function opcional(req, res, next) {
  try {
    const sessao = await identificar(req);
    if (sessao) {
      req.usuario = sessao.usuario;
      req.sessao = sessao;
    }
  } catch (erro) {
    logErro('auth_opcional_falha', erro, req);
    // Um token válido não pode virar visitante por indisponibilidade do banco,
    // especialmente no logout, que precisa confirmar a revogação persistida.
    return res.status(503).json({ mensagem: 'Não foi possível verificar sua sessão agora. Tente novamente.', codigo: 'servico_indisponivel' });
  }
  return next();
}

module.exports = { obrigatoria, opcional, identificar, COLUNAS_USUARIO };
