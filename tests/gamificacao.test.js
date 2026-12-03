'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { calcularNivel, xpParaProximoNivel, xpTotalParaNivel, xpDoScan, tituloDoNivel } = require('../src/services/gamificacao');

test('XP necessário por nível segue 100 + (nível - 1) * 50', () => {
  assert.equal(xpParaProximoNivel(1), 100);
  assert.equal(xpParaProximoNivel(2), 150);
  assert.equal(xpParaProximoNivel(5), 300);
});

test('XP total acumulado para entrar em cada nível', () => {
  assert.equal(xpTotalParaNivel(1), 0);
  assert.equal(xpTotalParaNivel(2), 100);
  assert.equal(xpTotalParaNivel(3), 250);
  assert.equal(xpTotalParaNivel(4), 450);
});

test('cálculo de nível nos limites', () => {
  assert.equal(calcularNivel(0).numero, 1);
  assert.equal(calcularNivel(99).numero, 1);
  assert.equal(calcularNivel(100).numero, 2);
  assert.equal(calcularNivel(249).numero, 2);
  assert.equal(calcularNivel(250).numero, 3);
});

test('progresso dentro do nível', () => {
  const n = calcularNivel(175);
  assert.equal(n.numero, 2);
  assert.equal(n.xpNoNivel, 75);
  assert.equal(n.xpParaProximo, 150);
  assert.equal(n.progresso, 0.5);
});

test('títulos de nível e nível acima da lista', () => {
  assert.equal(tituloDoNivel(1), 'Iniciante');
  assert.equal(tituloDoNivel(6), 'Mestre Verde');
  assert.equal(tituloDoNivel(7), 'Lenda Verde');
});

test('XP do scan usa divisão inteira por 10', () => {
  assert.equal(xpDoScan(91), 9);
  assert.equal(xpDoScan(42), 4);
  assert.equal(xpDoScan(9), 0);
  assert.equal(xpDoScan(150), 10);
});

test('entradas inválidas não quebram o cálculo', () => {
  assert.equal(calcularNivel(-5).numero, 1);
  assert.equal(calcularNivel(undefined).numero, 1);
  assert.equal(xpDoScan('abc'), 0);
});
