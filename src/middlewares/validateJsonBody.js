'use strict';

// Exige corpo JSON (objeto) nas rotas de escrita.
function validarCorpoJson(req, res, next) {
  const tipo = req.headers['content-type'] || '';
  if (!tipo.toLowerCase().startsWith('application/json')) {
    return res.status(415).json({ mensagem: 'Envie os dados em formato JSON.', codigo: 'formato_nao_suportado' });
  }
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ mensagem: 'Corpo da requisição inválido.', codigo: 'corpo_invalido' });
  }
  return next();
}

module.exports = { validarCorpoJson };
