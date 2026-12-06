'use strict';

require('dotenv').config({ quiet: true });

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');

if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET, 'utf8') < 32) {
  throw new Error('JWT_SECRET ausente ou com menos de 32 bytes. Configure o segredo no servidor.');
}

const { sequelize } = require('./config/database');
const { limitar } = require('./middlewares/rateLimit');
const { logErro } = require('./utils/logErro');
const { agendarManutencao, limparExpirados } = require('./services/manutencao');

const producao = process.env.NODE_ENV === 'production';
const app = express();

// A Vercel controla o proxy. Acesso direto local não confia em X-Forwarded-For.
const saltosProxy = process.env.VERCEL === '1' ? 1 : Number(process.env.TRUST_PROXY_HOPS || 0);
if (!Number.isInteger(saltosProxy) || saltosProxy < 0 || saltosProxy > 2) throw new Error('TRUST_PROXY_HOPS deve ser 0, 1 ou 2.');
app.set('trust proxy', saltosProxy || false);
app.disable('x-powered-by');

app.use((req, res, next) => {
  req.id = crypto.randomUUID();
  res.set('X-Request-Id', req.id);
  next();
});

app.use(helmet({
  strictTransportSecurity: producao ? { maxAge: 31536000, includeSubDomains: false } : false,
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc: ["'self'", 'https://overpass-api.de', 'https://nominatim.openstreetmap.org'],
      mediaSrc: ["'self'", 'blob:'],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      ...(producao ? { upgradeInsecureRequests: [] } : {}),
    },
  },
  crossOriginEmbedderPolicy: false,
}));
app.use((req, res, next) => {
  res.set('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()');
  next();
});

// --- API ----------------------------------------------------------------------------------------

const origensExtras = (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

function origemPermitida(req) {
  const origem = req.get('origin');
  if (!origem) return true;
  if (origensExtras.includes(origem)) return true;
  try {
    return new URL(origem).origin === `${req.protocol}://${req.get('host')}`;
  } catch (_) {
    return false;
  }
}

app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const escrita = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  if (escrita && req.get('sec-fetch-site') === 'cross-site' && !origensExtras.includes(req.get('origin'))) {
    return res.status(403).json({ mensagem: 'Origem não permitida.', codigo: 'origem_invalida' });
  }
  if (!origemPermitida(req)) {
    if (escrita) return res.status(403).json({ mensagem: 'Origem não permitida.', codigo: 'origem_invalida' });
  } else if (req.get('origin') && origensExtras.includes(req.get('origin'))) {
    res.set({
      'Access-Control-Allow-Origin': req.get('origin'),
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'Content-Type, X-EcoBadge-Request',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      Vary: 'Origin',
    });
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  // Escritas exigem um cabeçalho que formulários de outros sites não conseguem enviar.
  if (escrita && req.get('x-ecobadge-request') !== '1') {
    return res.status(403).json({ mensagem: 'Requisição não autorizada.', codigo: 'cabecalho_ausente' });
  }
  return next();
});
// Funções podem ser suspensas entre chamadas: manutenção não depende de setInterval.
app.use('/api', (req, res, next) => {
  if (process.env.VERCEL === '1') agendarManutencao();
  next();
});
app.use('/api', limitar({ chave: 'api', janelaMs: 10 * 60 * 1000, maximo: 1000 }));
app.use('/api', express.json({ limit: '64kb' }));

app.use(require('./routes/authRoutes'));
app.use(require('./routes/usuarioRoutes'));
app.use(require('./routes/produtoRoutes'));
app.use(require('./routes/jogoRoutes'));
app.use(require('./routes/cupomRoutes'));
app.use(require('./routes/publicacaoRoutes'));
app.use(require('./routes/socialRoutes'));

app.get(['/health', '/api/health'], (req, res) => res.json({ ok: true }));

// --- Frontend estático ----------------------------------------------------------------------------

app.use(express.static(path.join(__dirname, '..', 'public'), {
  setHeaders(res, arquivo) {
    if (/\.(woff2?|png|jpg|webp|svg)$/.test(arquivo)) res.set('Cache-Control', 'public, max-age=86400');
    else res.set('Cache-Control', 'no-cache');
  },
}));

app.use('/api', (req, res) => res.status(404).json({ mensagem: 'Rota não encontrada.', codigo: 'nao_encontrado' }));

// eslint-disable-next-line no-unused-vars
app.use((erro, req, res, next) => {
  if (erro && erro.type === 'entity.parse.failed') return res.status(400).json({ mensagem: 'JSON inválido.', codigo: 'corpo_invalido' });
  if (erro && erro.type === 'entity.too.large') return res.status(413).json({ mensagem: 'Requisição grande demais.', codigo: 'corpo_grande' });
  logErro('erro_nao_tratado', erro, req);
  return res.status(500).json({ mensagem: 'Algo deu errado do nosso lado. Tente novamente.', codigo: 'erro_interno' });
});

// --- Inicialização ------------------------------------------------------------------------------------

async function iniciar() {
  try {
    await sequelize.authenticate();
  } catch (erro) {
    logErro('banco_indisponivel', erro);
    process.exit(1);
  }
  setInterval(() => limparExpirados().catch((e) => logErro('limpeza_expirados', e)), 15 * 60 * 1000).unref();
  const porta = Number(process.env.PORT) || 3000;
  app.listen(porta, () => console.log(`EcoBadge em http://localhost:${porta}`));
}

// A Vercel importa o Express; npm start continua abrindo a porta localmente.
module.exports = app;
if (require.main === module && process.env.VERCEL !== '1') iniciar();
