'use strict';

async function lerJsonLimitado(resposta, limite = 1024 * 1024) {
  if (Number(resposta.headers.get('content-length')) > limite || !resposta.body) throw new Error('Resposta externa inválida');
  const reader = resposta.body.getReader();
  const partes = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limite) {
        await reader.cancel();
        throw new Error('Resposta externa excedeu o limite');
      }
      partes.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(partes).toString('utf8'));
}

module.exports = { lerJsonLimitado };
