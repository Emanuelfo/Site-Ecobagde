'use strict';
// Teste de navegador (Playwright) contra o servidor simulado. Uso: node tests/e2e.js [pasta-de-capturas]
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { criarServidor } = require('./mock-server');
const assert = require('node:assert/strict');
const fs = require('fs');

const PORTA = 3333;
const BASE = `http://localhost:${PORTA}`;
const PASTA = process.argv[2];
const erros = [];

async function novaPagina(browser, mobile) {
  const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 860 }, isMobile: Boolean(mobile), hasTouch: Boolean(mobile), permissions: ['geolocation'], geolocation: { latitude: -22.912, longitude: -43.23 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => erros.push(`[pageerror] ${p.url()} ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|vibrate/.test(m.text())) erros.push(`[console] ${p.url()} ${m.text()}`); });
  await p.route('https://overpass-api.de/**', (r) => r.fulfill({ json: { elements: [
    { type: 'node', id: 1, lat: -22.915, lon: -43.231, tags: { amenity: 'recycling', name: 'Ecoponto Maracanã', 'recycling:glass': 'yes', 'recycling:paper': 'yes', opening_hours: 'Mo-Fr 08:00-17:00' } },
    { type: 'way', id: 2, center: { lat: -22.93, lon: -43.25 }, tags: { amenity: 'recycling', 'recycling:batteries': 'yes' } } ] } }));
  await p.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ json: [{ lat: '-22.912', lon: '-43.23', display_name: 'Maracanã, Rio de Janeiro' }] }));
  return p;
}
const shot = (p, nome, full) => PASTA && p.screenshot({ path: `${PASTA}/${nome}.png`, fullPage: Boolean(full) });
async function semOverflow(p, nome) {
  const w = await p.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
  if (w.s > w.c + 1) erros.push(`[overflow] ${nome}: ${w.s} > ${w.c}`);
}

(async () => {
  if (PASTA) fs.mkdirSync(PASTA, { recursive: true });
  const srv = criarServidor();
  await new Promise((r) => srv.listen(PORTA, r));
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });

  /* --- Visitante --- */
  let p = await novaPagina(browser);
  await p.goto(`${BASE}/index.html`); await p.waitForSelector('.hero');
  await shot(p, 'd-landing', true);
  for (const pg of ['como-funciona', 'sobre', 'comunidade', 'jogos', 'cupons', 'ranking', 'dicas', 'pontos-de-coleta', 'privacidade', 'login', 'criar-conta']) {
    await p.goto(`${BASE}/paginas/${pg}.html`); await p.waitForTimeout(500); await shot(p, `d-${pg}`, true);
  }
  await p.goto(`${BASE}/paginas/perfil.html`); await p.waitForURL(/login\.html\?voltar=perfil/);
  await p.goto(`${BASE}/paginas/scanner.html`);
  await p.fill('#codigo', '7890000000017'); await p.click('#form-manual button[type=submit]');
  await p.waitForSelector('.rotulo');   assert.match(await p.textContent('.rotulo__origem'), /50 é uma estimativa/); await shot(p, 'd-scan-sem-dados', true);
  await p.goto(`${BASE}/paginas/scanner.html?codigo=0000000000000`); await p.waitForSelector('.vazio'); assert.match(await p.textContent('#tela-feedback'), /não encontrado/i);
  await p.goto(`${BASE}/paginas/scanner.html?codigo=1111111`); await p.waitForSelector('.vazio'); assert.match(await p.textContent('#tela-feedback'), /Sem conexão/i);
  await p.goto(`${BASE}/paginas/scanner.html`); await p.fill('#codigo', '12'); await p.click('#form-manual button[type=submit]');
  assert.match(await p.textContent('.campo__erro'), /4 a 20/);
  // Quiz como visitante
  await p.goto(`${BASE}/paginas/jogos.html`); await p.waitForSelector('.opcao'); await p.click('.opcao >> nth=2');
  await p.waitForSelector('.retorno__titulo'); assert.match(await p.textContent('.retorno__xp'), /Entre para pontuar/);

  /* --- Cadastro --- */
  await p.goto(`${BASE}/paginas/criar-conta.html?voltar=jogos.html`);
  await p.click('button[type=submit]'); assert.ok((await p.textContent('#formulario')).includes('Informe seu nome'));
  await p.fill('#nome', 'Emanuel Luiz Fontes'); await p.fill('#email', 'emanuel@exemplo.com'); await p.fill('#senha', 'segredo-teste-2026'); await p.fill('#confirmarSenha', 'diferente');
  await p.click('button[type=submit]'); assert.ok((await p.textContent('#formulario')).includes('não coincidem'));
  await p.fill('#confirmarSenha', 'segredo-teste-2026'); await p.click('button[type=submit]');
  await p.waitForURL(/jogos\.html/); await p.waitForSelector('.nivel-card');

  /* --- Quiz com pontos --- */
  await p.click('.opcao >> nth=2'); await p.waitForSelector('.retorno__xp');
  assert.match(await p.textContent('.retorno__xp'), /\+15 XP/);
  await shot(p, 'd-quiz-certo');
  await p.click('.retorno .botao'); await p.click('.opcao >> nth=1'); await p.waitForSelector('.opcao--errada'); await shot(p, 'd-quiz-errado');
  await p.click('#aba-missoes'); await p.waitForSelector('.missao'); await shot(p, 'd-missoes', true);

  /* --- Scan com pontos --- */
  await p.goto(`${BASE}/paginas/scanner.html`); await p.fill('#codigo', '7896004000014'); await p.click('#form-manual button[type=submit]');
  await p.waitForSelector('.rotulo__pontos'); assert.match(await p.textContent('.rotulo__pontos'), /\+8 XP/);
  await p.click('.rotulo__acoes .botao--contorno'); await p.fill('#codigo', '7896004000014'); await p.click('#form-manual button[type=submit]');
  await p.waitForSelector('.rotulo__pontos'); assert.match(await p.textContent('.rotulo__pontos'), /já pontuou/);
  await p.click('.rotulo__acoes .botao--contorno'); await p.click('#btn-demo'); await p.waitForSelector('.rotulo');
  assert.match(await p.textContent('.rotulo__pontos'), /não gera pontos/); await shot(p, 'd-scan-demo', true);
  await p.goto(`${BASE}/paginas/scanner.html?codigo=7891000100103`); await p.waitForSelector('.rotulo'); await shot(p, 'd-scan-logado', true);
  // câmera: sem permissão/dispositivo -> aviso, nunca erro de script
  await p.goto(`${BASE}/paginas/scanner.html`); await p.click('#btn-ativar'); await p.waitForSelector('#visor[data-estado="erro"], #tela-camera:not([hidden]) video', { timeout: 8000 });

  /* --- Comunidade --- */
  await p.goto(`${BASE}/paginas/comunidade.html`); await p.waitForSelector('.vazio');
  await p.click('#btn-publicar'); await p.selectOption('#pub-tag', 'Dica'); await p.fill('#pub-corpo', 'Leve uma ecobag na bolsa e evite sacolas.');
  await p.click('dialog button[type=submit]'); await p.waitForSelector('.post');
  await p.click('.post .acao >> nth=0'); await p.waitForFunction(() => document.querySelector('.post .acao').textContent.trim() === '1');
  await p.click('.post .acao >> nth=1'); await p.fill('#com-corpo', 'Ótima dica!'); await p.click('.comentar button'); await p.waitForSelector('.comentario'); await shot(p, 'd-comentarios');
  await p.keyboard.press('Escape');
  await p.click('.filtros button:has-text("Curiosidade")'); await p.waitForSelector('.vazio'); await p.click('.filtros button:has-text("Tudo")'); await p.waitForSelector('.post');
  await shot(p, 'd-comunidade-logado', true);
  const pid = (await p.getAttribute('.post', 'id')).replace('post-', '');
  await p.goto(`${BASE}/paginas/comunidade.html?publicacao=${pid}`); await p.waitForSelector('.post--destaque');

  /* --- Cupons, ranking, perfil --- */
  await p.goto(`${BASE}/paginas/cupons.html`); await p.waitForSelector('.cupom'); await shot(p, 'd-cupons-logado', true);
  const saldo = Number(await p.textContent('#saldo-valor')); assert.ok(saldo >= 23, `saldo ${saldo}`);
  await p.goto(`${BASE}/paginas/ranking.html`); await p.waitForSelector('.tabela-ranking .voce'); await shot(p, 'd-ranking', true);
  await p.goto(`${BASE}/paginas/perfil.html`); await p.waitForSelector('.conquista'); await shot(p, 'd-perfil', true);
  await p.getByRole('button', { name: 'Alterar foto de perfil', exact: true }).click();
  assert.equal(await p.locator('.foto-opcao').count(), 12);
  await p.locator('.foto-opcao').nth(1).click();
  await p.waitForFunction(() => !document.querySelector('.dialogo-foto button[type=submit]').disabled);
  await p.click('.dialogo-foto button[type=submit]');
  await p.waitForSelector('.conta .avatar img[src$="eco-02.png"]');
  await p.reload(); await p.waitForSelector('.conta .avatar img[src$="eco-02.png"]');
  assert.ok(await p.locator('.nav__usuario .avatar img[src$="eco-02.png"]').count());
  await p.getByRole('button', { name: 'Alterar foto de perfil', exact: true }).click();
  await p.fill('#foto-url', 'javascript:alert(1)');
  assert.ok(await p.locator('.dialogo-foto button[type=submit]').isDisabled());
  await p.route('https://avatar.example/**', (route) => route.fulfill({ status: 404, body: '' }));
  await p.fill('#foto-url', 'https://avatar.example/broken.png');
  await p.waitForFunction(() => document.querySelector('#foto-erro').textContent.includes('Não foi possível carregar'));
  await p.route('https://avatar.example/valid.png', (route) => route.fulfill({ path: require('path').join(__dirname, '../public/assets/imagens/avatares/eco-07.png'), contentType: 'image/png' }));
  await p.fill('#foto-url', 'https://avatar.example/valid.png');
  await p.waitForFunction(() => !document.querySelector('.dialogo-foto button[type=submit]').disabled);
  await p.click('.dialogo-foto button[type=submit]');
  await p.waitForSelector('.conta .avatar img[src="https://avatar.example/valid.png"]');
  await p.getByRole('button', { name: 'Alterar foto de perfil', exact: true }).click();
  await p.getByRole('button', { name: 'Usar minha inicial', exact: true }).click();
  await p.click('.dialogo-foto button[type=submit]');
  await p.waitForFunction(() => !document.querySelector('.conta .avatar img'));
  await p.click('.chave'); await p.waitForFunction(() => document.querySelector('.chave').getAttribute('aria-checked') === 'false');
  await p.click('button:has-text("Editar nome")'); await p.fill('#novo-nome', 'Emanuel Fontes'); await p.click('dialog button[type=submit]');
  await p.waitForFunction(() => document.querySelector('#t-conta').textContent === 'Emanuel Fontes');
  await p.goto(`${BASE}/paginas/pontos-de-coleta.html`); await p.click('#btn-local'); await p.waitForSelector('.ponto');
  assert.equal(await p.locator('.ponto').count(), 2); await shot(p, 'd-coleta', true);
  await p.selectOption('#material', 'glass'); await p.waitForSelector('.ponto');
  await p.goto(`${BASE}/paginas/dicas.html`); await p.click('#filtros-dicas button:has-text("Casa")'); assert.equal(await p.locator('#lista-dicas .dica').count(), 3);
  // sair e entrar
  await p.goto(`${BASE}/paginas/perfil.html`); await p.click('.config button:has-text("Sair")'); await p.click('dialog .botao--perigo'); await p.waitForURL(/login\.html/);
  await p.fill('#email', 'emanuel@exemplo.com'); await p.fill('#senha', 'errada'); await p.click('button[type=submit]'); await p.waitForSelector('.formulario__erro');
  await p.fill('#senha', 'segredo-teste-2026'); await p.click('button[type=submit]'); await p.waitForURL(/scanner\.html/);
  // excluir conta
  await p.goto(`${BASE}/paginas/perfil.html`); await p.click('.config button:has-text("Excluir")'); await p.fill('#senha-exclusao', 'errada'); await p.click('dialog button[type=submit]');
  await p.waitForFunction(() => document.querySelector('dialog .campo__erro').textContent.includes('incorreta'));
  await p.fill('#senha-exclusao', 'segredo-teste-2026'); await p.click('dialog button[type=submit]'); await p.waitForURL(/index\.html/);
  await p.context().close();

  /* --- Celular --- */
  const m = await novaPagina(browser, true);
  await m.goto(`${BASE}/paginas/criar-conta.html`);
  await m.fill('#nome', 'Ana Clara Souza'); await m.fill('#email', 'ana@exemplo.com'); await m.fill('#senha', 'frase-teste-ana-2026'); await m.fill('#confirmarSenha', 'frase-teste-ana-2026'); await m.click('button[type=submit]');
  await m.waitForURL(/scanner\.html/); await m.waitForSelector('.nav__inferior');
  await m.goto(`${BASE}/index.html`); await m.waitForTimeout(500); await shot(m, 'm-landing', true); await semOverflow(m, 'landing');
  for (const pg of ['scanner', 'comunidade', 'jogos', 'cupons', 'ranking', 'dicas', 'pontos-de-coleta', 'perfil', 'login']) {
    await m.goto(`${BASE}/paginas/${pg}.html`); await m.waitForTimeout(600); await shot(m, `m-${pg}`, true); await semOverflow(m, pg);
  }
  await m.goto(`${BASE}/paginas/perfil.html`);
  await m.getByRole('button', { name: 'Alterar foto de perfil', exact: true }).click();
  await m.locator('.foto-opcao').nth(11).click();
  await m.waitForFunction(() => !document.querySelector('.dialogo-foto button[type=submit]').disabled);
  await semOverflow(m, 'galeria de avatares'); await shot(m, 'm-avatares');
  await m.click('.dialogo-foto button[type=submit]');
  await m.waitForSelector('.conta .avatar img[src$="eco-12.png"]');
  await m.goto(`${BASE}/paginas/scanner.html?codigo=7896004000014`); await m.waitForSelector('.rotulo'); await shot(m, 'm-scan', true); await semOverflow(m, 'scan');
  await m.click('.nav__inferior button'); await m.waitForSelector('dialog[open]'); await shot(m, 'm-mais');

  await browser.close(); srv.close();
  if (erros.length) { console.log(erros.join('\n')); process.exit(1); }
  console.log('e2e: tudo certo');
})().catch((e) => { console.error(e); process.exit(1); });
