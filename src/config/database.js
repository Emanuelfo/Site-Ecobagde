'use strict';

const { Sequelize, QueryTypes } = require('sequelize');
const pg = require('pg');

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('DATABASE_URL não definida. Configure a conexão PostgreSQL no servidor.');
}

// O certificado é sempre validado. No Supabase, informe DATABASE_SSL_CA.
// Para um PostgreSQL local sem TLS, use DATABASE_SSL=disable.
function opcoesSsl() {
  if (process.env.DATABASE_SSL === 'disable') {
    if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') {
      throw new Error('TLS com o banco não pode ser desabilitado em produção.');
    }
    return {};
  }
  if (process.env.DATABASE_SSL_CA) {
    return { ssl: { require: true, rejectUnauthorized: true, ca: process.env.DATABASE_SSL_CA.replace(/\\n/g, '\n') } };
  }
  return { ssl: { require: true, rejectUnauthorized: true } };
}

// Parâmetros de SSL da URL podem substituir a CA no driver pg. A política TLS
// é definida acima, para preservar a validação também com URLs copiadas do painel.
const conexao = new URL(url);
for (const parametro of ['ssl', 'sslmode', 'sslcert', 'sslkey', 'sslrootcert']) conexao.searchParams.delete(parametro);

const sequelize = new Sequelize(conexao.href, {
  dialect: 'postgres',
  // Importação explícita para o empacotador da Vercel incluir o driver.
  // A resolução dinâmica do Sequelize não é detectada pelo rastreador de arquivos.
  dialectModule: pg,
  logging: false,
  // Cada instância tem seu próprio pool; o Supavisor compartilha as conexões
  // com o Postgres. Não feche o pool por resposta: Fluid atende chamadas simultâneas.
  pool: { max: 2, min: 0, acquire: 15000, idle: 5000, evict: 1000 },
  dialectOptions: { ...opcoesSsl(), statement_timeout: 15000, connectionTimeoutMillis: 10000 },
});

if (process.env.VERCEL === '1') {
  const { waitUntil } = require('@vercel/functions');
  let pendente;
  // Sequelize tem seu próprio pool (não é pg.Pool). Mantém a função acordada
  // até o prazo idle + evict, para os timers liberarem conexões antes da suspensão.
  sequelize.addHook('afterQuery', () => {
    if (pendente) {
      clearTimeout(pendente.timer);
      pendente.resolve();
    }
    const promessa = new Promise((resolve) => {
      const timer = setTimeout(() => { pendente = null; resolve(); }, 6500);
      pendente = { timer, resolve };
    });
    waitUntil(promessa);
  });
}

// Atalhos para SQL explícito com parâmetros nomeados (:nome).
async function consultar(sql, replacements = {}, transaction) {
  return sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
}

async function executar(sql, replacements = {}, transaction) {
  return sequelize.query(sql, { replacements, transaction });
}

module.exports = { sequelize, consultar, executar };
