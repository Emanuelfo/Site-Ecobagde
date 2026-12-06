'use strict';
// Navegador + API real, usando apenas PostgreSQL descartável em memória.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { PGLiteSocketServer } = require('@electric-sql/pglite-socket');
const { chromium } = require('playwright');

(async () => {
  let db, socket, server, browser, sequelize;
  try {
    db = new PGlite(); await db.waitReady;
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
    await db.exec(fs.readFileSync(path.join(__dirname, '../db/schema.sql'), 'utf8'));
    for (const arquivo of ['002_security.sql', '003_api_role.sql', '004_profile_avatar.sql', '005_social_groups.sql']) {
      await db.exec(fs.readFileSync(path.join(__dirname, '../db/migrations', arquivo), 'utf8'));
    }
    socket = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 0, maxConnections: 4 }); await socket.start();
    Object.assign(process.env, { NODE_ENV: 'test', DATABASE_SSL: 'disable', JWT_SECRET: 'somente-teste-social-descartavel-sem-dados-reais', DATABASE_URL: `postgresql://postgres:postgres@${socket.getServerConn()}/postgres` });
    delete process.env.VERCEL;
    const app = require('../src/app'); ({ sequelize } = require('../src/config/database'));
    server = app.listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' });
    const erros = [];
    async function conta(nome, email, mobile) {
      const c = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 }, isMobile: mobile, hasTouch: mobile });
      const r = await c.request.post(base + '/api/usuarios', { headers: { 'X-EcoBadge-Request': '1', Origin: base }, data: { nome, email, senha: 'senha-de-teste-2026' } });
      assert.equal(r.status(), 201);
      const pagina = await c.newPage(); pagina.on('pageerror', e => erros.push(e.message));
      return pagina;
    }
    const a = await conta('Ana Silva', 'ana@social.invalid', false);
    const b = await conta('Bruno Costa', 'bruno@social.invalid', true);
    const abrir = async p => { await p.goto(base + '/paginas/comunidade.html'); await p.getByRole('button', { name: 'Pessoas e amizades', exact: true }).waitFor(); };
    await abrir(a); await a.getByRole('button', { name: 'Pessoas e amizades', exact: true }).click();
    await a.getByRole('button', { name: 'Seguir', exact: true }).click();
    await a.getByRole('button', { name: 'Deixar de seguir', exact: true }).waitFor();
    await a.getByRole('button', { name: 'Adicionar amizade', exact: true }).click();
    await a.getByText('Pedido enviado', { exact: true }).waitFor();
    await abrir(b); await b.getByRole('button', { name: 'Pessoas e amizades', exact: true }).click();
    await b.getByRole('button', { name: 'Pedidos recebidos', exact: true }).click();
    await b.getByRole('button', { name: 'Aceitar amizade', exact: true }).click();
    await b.getByText('Vocês são amigos', { exact: true }).waitFor();
    await a.reload(); await a.getByRole('button', { name: 'Pessoas e amizades', exact: true }).click();
    await a.getByRole('button', { name: 'Amigos', exact: true }).click(); await a.getByText('Vocês são amigos', { exact: true }).waitFor();
    await a.getByRole('button', { name: 'Grupos', exact: true }).click();
    await a.getByRole('button', { name: 'Criar grupo', exact: true }).click();
    await a.fill('#grupo-nome', 'Horta em casa'); await a.fill('#grupo-descricao', 'Trocas sobre cultivo e compostagem.');
    await a.locator('dialog').getByRole('button', { name: 'Criar grupo', exact: true }).click();
    await a.locator('#grupo-atual h2').getByText('Horta em casa', { exact: true }).waitFor();
    const grupoUrl = a.url();
    await a.getByRole('button', { name: 'Publicar', exact: true }).click();
    await a.fill('#pub-corpo', 'Vamos aprender a compostar!'); await a.locator('dialog button[type=submit]').click();
    await a.locator('.post__corpo').getByText('Vamos aprender a compostar!', { exact: true }).waitFor();
    await b.goto(grupoUrl); await b.getByRole('button', { name: 'Entrar no grupo', exact: true }).click();
    await b.getByRole('button', { name: 'Publicar', exact: true }).waitFor();
    await b.getByRole('button', { name: 'Publicar', exact: true }).click();
    await b.fill('#pub-corpo', 'Vou montar minha primeira horta.'); await b.locator('dialog button[type=submit]').click();
    await b.locator('.post__corpo').getByText('Vou montar minha primeira horta.', { exact: true }).waitFor();
    const w = await b.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
    assert.ok(w.s <= w.c + 1, `Overflow: ${w.s} > ${w.c}`);
    if (process.argv[2]) {
      fs.mkdirSync(process.argv[2], { recursive: true });
      await b.screenshot({ path: path.join(process.argv[2], 'grupo-mobile.png'), fullPage: true });
      await a.screenshot({ path: path.join(process.argv[2], 'grupo-desktop.png'), fullPage: true });
    }
    await b.reload(); await b.getByRole('button', { name: 'Sair do grupo', exact: true }).waitFor();
    await b.getByRole('button', { name: 'Sair do grupo', exact: true }).click();
    await b.getByRole('button', { name: 'Entrar no grupo', exact: true }).waitFor();
    assert.equal(await b.locator('#btn-publicar').isVisible(), false);
    await b.getByRole('button', { name: 'Comunidade geral', exact: true }).click();
    await b.locator('#feed .vazio').waitFor();
    assert.equal(await b.locator('.post').count(), 0);
    // O feed de seguidos também deve mostrar publicações gerais da pessoa seguida.
    await b.getByRole('button', { name: 'Publicar', exact: true }).click();
    await b.fill('#pub-corpo', 'Uma dica para toda a comunidade.'); await b.locator('dialog button[type=submit]').click();
    await b.locator('.post__corpo').getByText('Uma dica para toda a comunidade.', { exact: true }).waitFor();
    await a.getByRole('button', { name: 'Seguindo', exact: true }).click();
    await a.locator('.post__corpo').getByText('Uma dica para toda a comunidade.', { exact: true }).waitFor();
    await a.getByRole('button', { name: 'Bruno C.', exact: true }).click();
    await a.locator('dialog').getByRole('button', { name: 'Deixar de seguir', exact: true }).waitFor();
    assert.deepEqual(erros, []);
    console.log('social-e2e: amizades, seguidores, grupos, persistencia e mobile verificados.');
  } finally {
    if (browser) await browser.close();
    if (server) await new Promise(r => server.close(r));
    if (sequelize) await sequelize.close();
    if (socket) await socket.stop();
    if (db) await db.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
