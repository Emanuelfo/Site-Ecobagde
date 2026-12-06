'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const v = require('../src/utils/validacao');

test('e-mail e senha', () => {
  assert.equal(v.emailValido('eco@badge.com'), true);
  assert.equal(v.emailValido('eco@badge'), false);
  assert.equal(v.senhaValida('frase-segura-2026'), true);
  assert.equal(v.senhaValida('12345678'), true);
  assert.equal(v.senhaValida('1234567'), false);
  assert.equal(v.senhaValida('123456'), false);
  assert.equal(v.senhaValida('12345'), false);
  assert.equal(v.senhaValida('a'.repeat(73)), false);
  assert.equal(v.senhaValida('é'.repeat(37)), false); // 74 bytes
});

test('código de barras e ids', () => {
  assert.equal(v.codigoBarrasValido('7891910000197'), true);
  assert.equal(v.codigoBarrasValido('123'), false);
  assert.equal(v.codigoBarrasValido('78919100001970000000'), true);
  assert.equal(v.codigoBarrasValido('78919100001970000000x'), false);
  assert.equal(v.idValido('12'), true);
  assert.equal(v.idValido('0'), false);
  assert.equal(v.idValido('1; DROP'), false);
});

test('nome público e iniciais', () => {
  assert.equal(v.nomePublico('Emanuel Luiz Fontes'), 'Emanuel F.');
  assert.equal(v.nomePublico('Ana'), 'Ana');
  assert.equal(v.iniciais('Emanuel Luiz Fontes'), 'EF');
  assert.equal(v.iniciais('ana'), 'A');
});

test('limite de paginação', () => {
  assert.equal(v.limiteDe(undefined), 20);
  assert.equal(v.limiteDe('5'), 5);
  assert.equal(v.limiteDe('500'), 50);
  assert.equal(v.limiteDe('-3'), 20);
});
