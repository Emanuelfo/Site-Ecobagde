'use strict';

const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const REGEX_CODIGO_BARRAS = /^\d{4,20}$/;
const REGEX_ID = /^[1-9]\d{0,17}$/;

const TAGS_PUBLICAS = ['Dica', 'Curiosidade', 'Ação', 'Experiência'];
const TAGS_FILTRO = ['Dica', 'Novidade', 'Curiosidade', 'Ação', 'Experiência'];
const CORES_AVATAR = ['verde', 'marrom', 'terracota', 'ardosia', 'ambar'];

const normalizarEmail = (v) => typeof v === 'string' ? v.trim().toLowerCase() : '';
const normalizarTexto = (v) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';

function emailValido(email) {
  return email.length <= 254 && REGEX_EMAIL.test(email);
}

function nomeValido(nome) {
  return nome.length >= 2 && nome.length <= 80;
}

// bcrypt só considera os primeiros 72 bytes: rejeitamos senhas maiores em vez de truncá-las em silêncio.
function senhaValida(senha) {
  return typeof senha === 'string' && senha.length >= 15 && Buffer.byteLength(senha, 'utf8') <= 72;
}

const camposPermitidos = (corpo, campos) => Object.keys(corpo).every((k) => campos.includes(k));
const requisicaoValida = (v) => typeof v === 'string' && /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(v);

const codigoBarrasValido = (c) => REGEX_CODIGO_BARRAS.test(String(c));
const idValido = (id) => REGEX_ID.test(String(id));

// Em listas públicas aparecem o primeiro nome e a inicial do último sobrenome ("Ana C.").
function nomePublico(nome) {
  const partes = normalizarTexto(nome).split(' ').filter(Boolean);
  if (partes.length <= 1) return partes[0] || '';
  return `${partes[0]} ${partes[partes.length - 1][0].toUpperCase()}.`;
}

function iniciais(nome) {
  const partes = normalizarTexto(nome).split(' ').filter(Boolean);
  if (!partes.length) return '?';
  const a = partes[0][0];
  const b = partes.length > 1 ? partes[partes.length - 1][0] : '';
  return (a + b).toUpperCase();
}

const corDoUsuario = (id) => CORES_AVATAR[Number(String(id).slice(-3)) % CORES_AVATAR.length];

function limiteDe(valor, padrao = 20, maximo = 50) {
  const n = Number.parseInt(valor, 10);
  if (!Number.isFinite(n) || n < 1) return padrao;
  return Math.min(n, maximo);
}

module.exports = {
  TAGS_PUBLICAS, TAGS_FILTRO, normalizarEmail, normalizarTexto, emailValido, nomeValido, senhaValida,
  codigoBarrasValido, idValido, nomePublico, iniciais, corDoUsuario, limiteDe, camposPermitidos, requisicaoValida,
};
