'use strict';

// Limitador de requisições em memória (janela fixa). Vale para uma instância do servidor;
// com várias instâncias, troque por um contador no banco ou em Redis.

const janelas = new Map();

function limitar({ janelaMs, maximo, chave, mensagem }) {
  return (req, res, next) => {
    const id = `${chave || 'geral'}:${req.ip}`;
    const agora = Date.now();
    let item = janelas.get(id);
    if (!item || item.reinicia <= agora) {
      item = { contagem: 0, reinicia: agora + janelaMs };
      janelas.set(id, item);
    }
    item.contagem += 1;
    if (item.contagem > maximo) {
      const segundos = Math.ceil((item.reinicia - agora) / 1000);
      res.set('Retry-After', String(segundos));
      return res.status(429).json({ mensagem: mensagem || 'Muitas tentativas. Aguarde um pouco e tente de novo.', codigo: 'limite_excedido' });
    }
    return next();
  };
}

setInterval(() => {
  const agora = Date.now();
  for (const [id, item] of janelas) if (item.reinicia <= agora) janelas.delete(id);
}, 5 * 60 * 1000).unref();

module.exports = { limitar };
