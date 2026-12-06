'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

// Nenhum teste deste arquivo usa credenciais ou acessa o Supabase.
process.env.NODE_ENV = 'development';
delete process.env.VERCEL;
process.env.JWT_SECRET = 'segredo-exclusivo-dos-testes-de-deploy-123456789';
process.env.DATABASE_URL = 'postgresql://teste:teste@127.0.0.1:1/teste';
process.env.DATABASE_SSL = 'disable';

const app = require('../src/app');
const { sequelize } = require('../src/config/database');
let servidor;
let base;

before(async () => {
  servidor = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => servidor.once('listening', resolve));
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await sequelize.close();
});

test('Express pode ser importado sem abrir porta nem conectar ao banco', () => {
  const r = spawnSync(process.execPath, ['-e', "const app=require('./src/app'); if(typeof app!=='function') process.exitCode=1;"], {
    cwd: require('node:path').join(__dirname, '..'), env: process.env, timeout: 3000, encoding: 'utf8',
  });
  assert.equal(r.error, undefined);
  assert.equal(r.status, 0, r.stderr);
});

test('home, páginas e arquivos estáticos continuam disponíveis localmente', async () => {
  for (const caminho of ['/', '/index.html', '/paginas/como-funciona.html', '/paginas/sobre.html', '/paginas/scanner.html', '/js/functions.js', '/css/base.css']) {
    const r = await fetch(base + caminho);
    assert.equal(r.status, 200, caminho);
    assert.ok((await r.text()).length > 0);
  }
});

test('rotas da API e health preservam caminho, cache privado e cabeçalhos', async () => {
  const health = await fetch(base + '/health');
  assert.deepEqual(await health.json(), { ok: true });
  const apiHealth = await fetch(base + '/api/health');
  assert.deepEqual(await apiHealth.json(), { ok: true });
  const quiz = await fetch(base + '/api/quiz');
  assert.equal(quiz.status, 200);
  assert.equal(quiz.headers.get('cache-control'), 'private, no-store');
  assert.ok(quiz.headers.get('x-request-id'));
  assert.ok((await quiz.json()).perguntas.length);
  const desconhecida = await fetch(base + '/api/inexistente');
  assert.equal(desconhecida.status, 404);
  assert.equal((await desconhecida.json()).codigo, 'nao_encontrado');
});

test('escritas bloqueiam origem externa e falta de cabeçalho antes de acessar banco', async () => {
  const semCabecalho = await fetch(base + '/api/login', { method: 'POST' });
  assert.equal(semCabecalho.status, 403);
  assert.equal((await semCabecalho.json()).codigo, 'cabecalho_ausente');
  const externa = await fetch(base + '/api/login', {
    method: 'POST', headers: { Origin: 'https://outro.exemplo', 'X-EcoBadge-Request': '1' },
  });
  assert.equal(externa.status, 403);
  assert.equal((await externa.json()).codigo, 'origem_invalida');
  const invalido = await fetch(base + '/api/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-EcoBadge-Request': '1' }, body: '{',
  });
  assert.equal(invalido.status, 400);
  assert.equal((await invalido.json()).codigo, 'corpo_invalido');
});

test('produção recusa conexão sem TLS e não permite que a URL anule a CA', () => {
  const env = { ...process.env, NODE_ENV: 'production', VERCEL: '1' };
  const r = spawnSync(process.execPath, ['-e', "try{require('./src/config/database');process.exitCode=1}catch(e){if(!e.message.includes('TLS'))process.exitCode=2}"], { env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const seguro = spawnSync(process.execPath, ['-e', `
    const assert=require('node:assert/strict');
    const {sequelize}=require('./src/config/database');
    assert.equal(sequelize.options.dialectOptions.ssl.rejectUnauthorized,true);
    assert.equal(sequelize.options.dialectOptions.ssl.ca,'linha1\\nlinha2');
    assert.equal(sequelize.options.pool.max,2);
    assert.equal(sequelize.options.pool.min,0);
    assert.equal(sequelize.config.dialectOptions.sslmode,undefined);
    sequelize.close();
  `], {
    env: { ...env, DATABASE_SSL: '', DATABASE_SSL_CA: 'linha1\\nlinha2', DATABASE_URL: process.env.DATABASE_URL + '?sslmode=no-verify' },
    encoding: 'utf8',
  });
  assert.equal(seguro.status, 0, seguro.stderr);
});
