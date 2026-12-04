'use strict';

// Em produção, os contadores são compartilhados no Postgres entre instâncias.
// O desenvolvimento e o servidor simulado continuam sem depender do banco.
const crypto = require('crypto');
const { logErro } = require('../utils/logErro');

const janelas = new Map();

function limitar({ janelaMs, maximo, chave, mensagem, identificador }) {
  return async (req, res, next) => {
    const agora = Date.now();
    const identidade = identificador ? identificador(req) : req.ip || 'desconhecido';
    let item;
    if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') {
      try {
        const { consultar } = require('../config/database');
        // Não armazena o IP em texto; a chave secreta evita reverter hashes de IPs.
        const id = crypto.createHmac('sha256', process.env.JWT_SECRET)
          .update(`${chave || 'geral'}:${identidade}`).digest('hex');
        const [linha] = await consultar(
          `INSERT INTO rate_limit_windows (chave, contagem, reinicia_em)
           VALUES (:id, 1, now() + :segundos * interval '1 second')
           ON CONFLICT (chave) DO UPDATE SET
             contagem = CASE WHEN rate_limit_windows.reinicia_em <= now() THEN 1 ELSE rate_limit_windows.contagem + 1 END,
             reinicia_em = CASE WHEN rate_limit_windows.reinicia_em <= now() THEN EXCLUDED.reinicia_em ELSE rate_limit_windows.reinicia_em END
           RETURNING contagem, GREATEST(1, CEIL(EXTRACT(EPOCH FROM (reinicia_em - now())))) AS espera`,
          { id, segundos: janelaMs / 1000 },
        );
        item = { contagem: Number(linha.contagem), espera: Number(linha.espera) };
      } catch (erro) {
        logErro('limite_indisponivel', erro, req);
        return res.status(503).json({ mensagem: 'Serviço temporariamente indisponível. Tente novamente.', codigo: 'servico_indisponivel' });
      }
    } else {
      const id = `${chave || 'geral'}:${identidade}`;
      item = janelas.get(id);
      if (!item || item.reinicia <= agora) {
        item = { contagem: 0, reinicia: agora + janelaMs };
        janelas.set(id, item);
      }
      item.contagem += 1;
      item.espera = Math.max(1, Math.ceil((item.reinicia - agora) / 1000));
    }
    if (item.contagem > maximo) {
      res.set('Retry-After', String(item.espera));
      return res.status(429).json({ mensagem: mensagem || 'Muitas tentativas. Aguarde um pouco e tente de novo.', codigo: 'limite_excedido' });
    }
    return next();
  };
}

if (process.env.VERCEL !== '1') setInterval(() => {
  const agora = Date.now();
  for (const [id, item] of janelas) if (item.reinicia <= agora) janelas.delete(id);
}, 5 * 60 * 1000).unref();

module.exports = { limitar };
