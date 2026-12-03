'use strict';

const { Sequelize, QueryTypes } = require('sequelize');

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL não definida. Copie .env.example para .env e preencha a conexão PostgreSQL.');
  process.exit(1);
}

// TLS exigido por padrão. O certificado só é validado quando DATABASE_SSL_CA é informado.
// Para um PostgreSQL local sem TLS, use DATABASE_SSL=disable.
function opcoesSsl() {
  if (process.env.DATABASE_SSL === 'disable') return {};
  if (process.env.DATABASE_SSL_CA) {
    return { ssl: { require: true, rejectUnauthorized: true, ca: process.env.DATABASE_SSL_CA.replace(/\\n/g, '\n') } };
  }
  return { ssl: { require: true, rejectUnauthorized: false } };
}

const sequelize = new Sequelize(url, {
  dialect: 'postgres',
  logging: false,
  pool: { max: 5, min: 0, acquire: 15000, idle: 10000 },
  dialectOptions: { ...opcoesSsl(), statement_timeout: 15000 },
});

// Atalhos para SQL explícito com parâmetros nomeados (:nome).
async function consultar(sql, replacements = {}, transaction) {
  return sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
}

async function executar(sql, replacements = {}, transaction) {
  return sequelize.query(sql, { replacements, transaction });
}

module.exports = { sequelize, consultar, executar };
