'use strict';

// Registro em uma linha JSON: evento, id da requisição e dados do erro (sem corpo da requisição).
function logErro(evento, erro, req) {
  const registro = {
    nivel: 'erro',
    evento,
    request_id: req && req.id ? req.id : undefined,
    codigo: erro && erro.code ? String(erro.code) : undefined,
    mensagem: erro && erro.message ? String(erro.message).slice(0, 300) : String(erro),
    em: new Date().toISOString(),
  };
  console.error(JSON.stringify(registro));
}

module.exports = { logErro };
