'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parsearProduto, produtoDemonstracao, notaPorPontuacao, inferirReciclagem, impactoPorPontuacao, mensagemDoEco,
} = require('../src/services/produtos');

test('notas A a E nos limites do app', () => {
  assert.equal(notaPorPontuacao(80).letra, 'A');
  assert.equal(notaPorPontuacao(79).letra, 'B');
  assert.equal(notaPorPontuacao(65).letra, 'B');
  assert.equal(notaPorPontuacao(64).letra, 'C');
  assert.equal(notaPorPontuacao(50).letra, 'C');
  assert.equal(notaPorPontuacao(49).letra, 'D');
  assert.equal(notaPorPontuacao(35).letra, 'D');
  assert.equal(notaPorPontuacao(34).letra, 'E');
});

test('impacto e mensagem do Eco por faixa', () => {
  assert.equal(impactoPorPontuacao(80), 'Baixo');
  assert.equal(impactoPorPontuacao(55), 'Médio');
  assert.equal(impactoPorPontuacao(54), 'Alto');
  assert.equal(mensagemDoEco(70).mascote, 'medalha');
  assert.equal(mensagemDoEco(69).mascote, 'padrao');
});

test('usa ecoscore_score da Open Food Facts quando existe', () => {
  const p = parsearProduto('123456', { product_name: 'Suco', ecoscore_score: 73.9, nutriscore_grade: 'e' });
  assert.equal(p.ecoScore, 73);
  assert.equal(p.origemPontuacao, 'ecoscore');
  assert.equal(p.fonte, 'openfoodfacts');
});

test('cai para o Nutri-Score e depois para a pontuação neutra, sinalizando a origem', () => {
  assert.deepEqual(
    (({ ecoScore, origemPontuacao }) => ({ ecoScore, origemPontuacao }))(parsearProduto('1', { product_name: 'A', nutriscore_grade: 'b' })),
    { ecoScore: 70, origemPontuacao: 'nutriscore' },
  );
  const sem = parsearProduto('1', { product_name: 'A' });
  assert.equal(sem.ecoScore, 50);
  assert.equal(sem.origemPontuacao, 'sem-dados');
});

test('limpa categoria, certificações e origem', () => {
  const p = parsearProduto('1', {
    product_name: 'Arroz', categories: 'en:cereals, pt:Arroz integral', labels_tags: ['en:organic', 'pt:sem-gluten', 'fr:x'.repeat(30)],
    countries: 'en:Brasil, pt:Argentina', packaging: 'Embalagem de papel',
  });
  assert.equal(p.categoria, 'Arroz integral');
  assert.deepEqual(p.certificacoes, ['organic', 'sem gluten']);
  assert.equal(p.origem, 'Brasil, Argentina');
  assert.ok(p.motivos.some((m) => m.texto === 'Produto orgânico certificado' && m.positivo));
});

test('só aceita imagens HTTPS da Open Food Facts', () => {
  assert.equal(parsearProduto('1', { product_name: 'A', image_url: 'https://images.openfoodfacts.org/a.jpg' }).imagem, 'https://images.openfoodfacts.org/a.jpg');
  assert.equal(parsearProduto('1', { product_name: 'A', image_url: 'http://images.openfoodfacts.org/a.jpg' }).imagem, null);
  assert.equal(parsearProduto('1', { product_name: 'A', image_url: 'https://evil.example/a.jpg' }).imagem, null);
});

test('reciclagem inferida pela embalagem', () => {
  assert.match(inferirReciclagem('Lata de alumínio', 50).instrucao, /amarelo/);
  assert.match(inferirReciclagem('Garrafa PET', 50).instrucao, /vermelho/);
  assert.match(inferirReciclagem('Caixa de papelão', 50).instrucao, /azul/);
  assert.match(inferirReciclagem('Frasco de vidro', 50).instrucao, /verde/);
  assert.equal(inferirReciclagem('carpete', 70).instrucao.includes('vermelho'), false);
  assert.equal(inferirReciclagem('', 40).reciclavel, false);
});

test('produtos de demonstração são sinalizados e não trazem imagem', () => {
  const p = produtoDemonstracao('7891910000197');
  assert.equal(p.fonte, 'demonstracao');
  assert.equal(p.origemPontuacao, 'demonstracao');
  assert.equal(p.nota.letra, 'A');
  assert.equal(produtoDemonstracao('000'), null);
});

test('embalagens de vidro, papel, PET e alumínio contam como recicláveis nos motivos', () => {
  ['Garrafa de vidro', 'Caixa de papelão', 'Garrafa PET', 'Lata de alumínio'].forEach((embalagem) => {
    const p = parsearProduto('1', { product_name: 'A', packaging: embalagem });
    assert.ok(p.motivos.some((m) => m.texto === 'Embalagem reciclável' && m.positivo), embalagem);
  });
  const misto = parsearProduto('1', { product_name: 'A', packaging: 'Sachê laminado' });
  assert.ok(misto.motivos.some((m) => m.texto === 'Embalagem não reciclável' && !m.positivo));
});
