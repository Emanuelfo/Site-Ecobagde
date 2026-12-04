'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { logErro } = require('../src/utils/logErro');
const { lerJsonLimitado } = require('../src/utils/jsonLimitado');
const { normalizarEmail, normalizarTexto, requisicaoValida } = require('../src/utils/validacao');
const { limitar } = require('../src/middlewares/rateLimit');

test('logs não incluem mensagens, SQL, credenciais ou conteúdo do driver', () => {
  let saida;
  const original = console.error;
  console.error = (v) => { saida = v; };
  try {
    logErro('teste', Object.assign(new Error('senha=segredo email=pessoa@exemplo.com SQL INSERT'), { original: { code: '23505', detail: 'dados privados' }, sql: 'INSERT' }), { id: 'request-teste' });
    assert.equal(JSON.parse(saida).codigo, '23505');
    assert.equal(saida.includes('segredo'), false);
    assert.equal(saida.includes('pessoa@'), false);
    assert.equal(saida.includes('INSERT'), false);
    logErro('teste', undefined);
    assert.equal(JSON.parse(saida).tipo, 'Erro');
  } finally { console.error = original; }
});

test('respostas externas têm limite efetivo inclusive sem Content-Length', async () => {
  assert.deepEqual(await lerJsonLimitado(new Response('{"ok":true}')), { ok: true });
  await assert.rejects(lerJsonLimitado(new Response('x'.repeat(100)), 20), /limite/);
  await assert.rejects(lerJsonLimitado(new Response('{}', { headers: { 'Content-Length': '1000000' } }), 20), /inválida/);
  await assert.rejects(lerJsonLimitado(new Response('JSON inválido')), SyntaxError);
});

test('normalização não converte arrays e objetos em entradas válidas', () => {
  assert.equal(normalizarEmail(['conta@exemplo.com']), '');
  assert.equal(normalizarTexto({ nome: 'pessoa' }), '');
  assert.equal(requisicaoValida('resgate-qualquer'), false);
  assert.equal(requisicaoValida(require('crypto').randomUUID()), true);
});

test('limite por identidade continua contando mesmo com troca de IP', async () => {
  const middleware = limitar({ chave: 'teste-conta', maximo: 2, janelaMs: 60000, identificador: (req) => req.conta });
  let bloqueios = 0;
  const res = { set() {}, status(s) { assert.equal(s, 429); bloqueios++; return this; }, json() {} };
  for (const ip of ['127.0.0.1', '127.0.0.2', '127.0.0.3']) await middleware({ ip, conta: 'conta-teste' }, res, () => {});
  assert.equal(bloqueios, 1);
});

test('câmera autorizada após cancelamento é encerrada imediatamente', async () => {
  let abrir;
  let paradas = 0;
  const window = { EB: {}, isSecureContext: true };
  const context = vm.createContext({ window, document: { body: { dataset: {} } }, navigator: { mediaDevices: { getUserMedia: () => new Promise((r) => { abrir = r; }) } }, setTimeout, clearTimeout });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/leitor-camera.js'), 'utf8'), context);
  const promessa = window.EB.Leitor.iniciar({}, () => assert.fail('Não deve ler depois do cancelamento'));
  window.EB.Leitor.parar();
  abrir({ getTracks: () => [{ stop() { paradas++; } }] });
  await assert.rejects(promessa, (e) => e.codigo === 'cancelada');
  assert.equal(paradas, 1);
});

test('falha ao iniciar vídeo não deixa a câmera ativa', async () => {
  let paradas = 0;
  const window = { EB: {}, isSecureContext: true };
  const stream = { getTracks: () => [{ stop() { paradas++; } }] };
  const context = vm.createContext({ window, document: { body: { dataset: {} } }, navigator: { mediaDevices: { getUserMedia: async () => stream } }, setTimeout, clearTimeout });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/leitor-camera.js'), 'utf8'), context);
  const video = { play: async () => { throw new Error('Vídeo indisponível'); } };
  await assert.rejects(window.EB.Leitor.iniciar(video, () => {}), /Vídeo/);
  assert.ok(paradas >= 1); assert.equal(video.srcObject, null);
});

test('frontend mantém a sessão visível quando o logout falha', async () => {
  const window = { location: { href: 'perfil.html' } };
  const context = vm.createContext({ window, document: { body: { dataset: {} }, addEventListener() {} }, fetch: async () => ({ ok: false, status: 503, json: async () => ({}) }), AbortController, setTimeout, clearTimeout });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/functions.js'), 'utf8'), context);
  const EB = window.EB;
  await EB.boot;
  EB.user = { id: '1' }; let avisou = false;
  EB.toast = () => { avisou = true; };
  await EB.logout();
  assert.equal(EB.user.id, '1'); assert.equal(window.location.href, 'perfil.html'); assert.equal(avisou, true);
});
