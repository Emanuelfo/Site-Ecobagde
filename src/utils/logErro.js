'use strict';

// Não registra mensagens/SQL do driver: erros de constraints podem conter e-mails,
// textos de publicações, hashes de senha ou credenciais de conexão.
function logErro(evento, erro, req) {
  const tipo = typeof erro?.name === 'string' ? erro.name : '';
  const codigo = erro?.code || erro?.original?.code;
  const registro = {
    nivel: 'erro',
    evento,
    request_id: req && req.id ? req.id : undefined,
    tipo: /^[a-zA-Z]{1,60}$/.test(tipo) ? tipo : 'Erro',
    codigo: typeof codigo === 'string' && /^[A-Z0-9_]{1,40}$/.test(codigo) ? codigo : undefined,
    em: new Date().toISOString(),
  };
  console.error(JSON.stringify(registro));
}

module.exports = { logErro };
