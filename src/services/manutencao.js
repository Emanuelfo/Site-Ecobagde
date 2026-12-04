'use strict';

const { waitUntil } = require('@vercel/functions');
const { limparRevogacoesExpiradas } = require('./session');
const { executar } = require('../config/database');
const { logErro } = require('../utils/logErro');

let proximaLimpeza = 0;

function limparExpirados() {
  return Promise.all([
    limparRevogacoesExpiradas(),
    executar('DELETE FROM rate_limit_windows WHERE reinicia_em <= now()'),
  ]);
}

function agendarManutencao() {
  if (Date.now() < proximaLimpeza) return;
  proximaLimpeza = Date.now() + 15 * 60 * 1000;
  // waitUntil mantém o trabalho vinculado à chamada, inclusive após a resposta.
  const trabalho = limparExpirados().catch((erro) => {
    proximaLimpeza = Date.now() + 60 * 1000;
    logErro('limpeza_expirados', erro);
  });
  waitUntil(trabalho);
}

module.exports = { agendarManutencao, limparExpirados };
