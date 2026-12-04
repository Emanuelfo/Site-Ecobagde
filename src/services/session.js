'use strict';

// Sessão por JWT em cookie HttpOnly, com revogação persistida no banco (mesmo padrão do Nexa Quest).

const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { consultar, executar } = require('../config/database');

const NOME_COOKIE = 'ecobadge_session';
const EXPIRACAO_SESSAO = '8h';
const EXPIRACAO_LEMBRAR = '30d';

function segredo() {
  return process.env.JWT_SECRET;
}

function gerarToken(usuarioId, lembrar) {
  return jwt.sign(
    { id: String(usuarioId), jti: crypto.randomUUID() },
    segredo(),
    { algorithm: 'HS256', expiresIn: lembrar ? EXPIRACAO_LEMBRAR : EXPIRACAO_SESSAO },
  );
}

function verificarToken(token) {
  return jwt.verify(token, segredo(), { algorithms: ['HS256'] });
}

const hashDoToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

function lerCookie(req, nome) {
  const cabecalho = req.headers.cookie;
  if (!cabecalho) return null;
  for (const par of cabecalho.split(';')) {
    const i = par.indexOf('=');
    if (i > 0 && par.slice(0, i).trim() === nome) {
      try { return decodeURIComponent(par.slice(i + 1).trim()); } catch (_) { return null; }
    }
  }
  return null;
}

function opcoesDoCookie(req) {
  const partes = ['HttpOnly', 'SameSite=Lax', 'Path=/api'];
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1' || req.secure) partes.push('Secure');
  return partes;
}

function definirCookie(req, res, token, lembrar) {
  const partes = [`${NOME_COOKIE}=${encodeURIComponent(token)}`, ...opcoesDoCookie(req)];
  if (lembrar) {
    const { exp } = jwt.decode(token);
    partes.push(`Max-Age=${Math.max(0, exp - Math.floor(Date.now() / 1000))}`);
  }
  res.append('Set-Cookie', partes.join('; '));
}

function limparCookie(req, res) {
  res.append('Set-Cookie', [`${NOME_COOKIE}=`, ...opcoesDoCookie(req), 'Max-Age=0'].join('; '));
}

async function tokenRevogado(hash) {
  const linhas = await consultar('SELECT 1 FROM jwt_revocations WHERE token_hash = :hash AND expira_em > now()', { hash });
  return linhas.length > 0;
}

async function revogarToken(token, expiraEmSegundos) {
  await executar(
    'INSERT INTO jwt_revocations (token_hash, expira_em) VALUES (:hash, to_timestamp(:exp)) ON CONFLICT (token_hash) DO NOTHING',
    { hash: hashDoToken(token), exp: expiraEmSegundos },
  );
}

async function limparRevogacoesExpiradas() {
  await executar('DELETE FROM jwt_revocations WHERE expira_em <= now()');
}

module.exports = {
  NOME_COOKIE, gerarToken, verificarToken, hashDoToken, lerCookie, definirCookie, limparCookie,
  tokenRevogado, revogarToken, limparRevogacoesExpiradas,
};
