'use strict';
// Navegador + API real com duas contas, usando apenas PostgreSQL descartável em memória.
// Cobre: comunidade, pedido/aceite de amizade, notificações, grupos (criar, entrar, papéis), denúncia e bloqueio.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { PGLiteSocketServer } = require('@electric-sql/pglite-socket');
const { chromium } = require('playwright');

const FOTOS = process.env.E2E_SCREENSHOTS || '';

(async () => {
  let db, socket, server, browser, sequelize;
  try {
    db = new PGlite(); await db.waitReady;
    await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
    await db.exec(fs.readFileSync(path.join(__dirname, '../db/schema.sql'), 'utf8'));
    for (const arquivo of ['002_security.sql', '003_api_role.sql', '004_profile_avatar.sql', '005_social_groups.sql', '006_social_v2.sql']) {
      await db.exec(fs.readFileSync(path.join(__dirname, '../db/migrations', arquivo), 'utf8'));
    }
    socket = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 0, maxConnections: 4 }); await socket.start();
    Object.assign(process.env, { NODE_ENV: 'test', DATABASE_SSL: 'disable', JWT_SECRET: 'somente-teste-social-descartavel-sem-dados-reais', DATABASE_URL: `postgresql://postgres:postgres@${socket.getServerConn()}/postgres` });
    delete process.env.VERCEL;
    const app = require('../src/app'); ({ sequelize } = require('../src/config/database'));
    server = app.listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    const problemas = [];
    async function conta(nome, email, mobile) {
      const c = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 }, isMobile: mobile, hasTouch: mobile });
      const r = await c.request.post(`${base}/api/usuarios`, { headers: { 'X-EcoBadge-Request': '1', Origin: base }, data: { nome, email, senha: 'senha-de-teste-2026' } });
      assert.equal(r.status(), 201);
      const pagina = await c.newPage();
      pagina.on('pageerror', (e) => problemas.push(`[${nome}] erro: ${e.message}`));
      pagina.on('console', (m) => { if (m.type() === 'error') problemas.push(`[${nome}] console: ${m.text()}`); });
      pagina.on('response', (r2) => { if (r2.status() >= 500) problemas.push(`[${nome}] HTTP ${r2.status()} ${r2.url()}`); });
      return pagina;
    }
    const foto = async (p, nome) => { if (FOTOS) await p.screenshot({ path: path.join(FOTOS, `${nome}.png`), fullPage: true }); };
    const semRolagemLateral = async (p, onde) => {
      const largura = await p.evaluate(() => ({ doc: document.documentElement.scrollWidth, janela: window.innerWidth }));
      assert.ok(largura.doc <= largura.janela + 1, `rolagem lateral em ${onde}: ${largura.doc} > ${largura.janela}`);
    };
    const ir = async (p, pagina) => { await p.goto(`${base}/paginas/${pagina}`); await p.locator('#social-nav a').first().waitFor(); };
    const sino = (p) => p.locator('.nav__notificacoes .contador');

    const a = await conta('Ana Silva', 'ana@social.invalid', false);
    const b = await conta('Bruno Costa', 'bruno@social.invalid', true);

    // 1. Comunidade geral: destino explícito e publicação
    await ir(a, 'comunidade.html');
    assert.equal(await a.locator('#social-nav a').count(), 4);
    await a.getByText('Publicando em').waitFor();
    assert.match(await a.locator('.compositor__destino').innerText(), /Comunidade geral/);
    assert.match(await a.locator('.compositor__visibilidade').innerText(), /qualquer pessoa/i);
    await a.locator('#pub-corpo').fill('Minha composteira de apartamento funciona!');
    await a.getByRole('button', { name: 'Publicar na comunidade' }).click();
    await a.locator('.post', { hasText: 'Minha composteira' }).locator('.etiqueta', { hasText: 'Comunidade geral' }).waitFor();
    await foto(a, '01-comunidade-desktop');

    // 2. Bruno (celular) curte e comenta sem diálogo; Ana recebe aviso
    await ir(b, 'comunidade.html');
    const post = b.locator('.post', { hasText: 'Minha composteira' });
    await post.getByRole('button', { name: /^Curtir/ }).click();
    await post.getByRole('button', { name: /^Descurtir/ }).waitFor();
    await post.getByRole('button', { name: /^Comentários/ }).click();
    await post.getByLabel('Escreva um comentário').fill('Quero montar a minha também!');
    await post.getByRole('button', { name: 'Enviar comentário' }).click();
    await post.locator('.comentario', { hasText: 'Quero montar' }).waitFor();
    assert.equal(await b.locator('dialog[open]').count(), 0);
    await semRolagemLateral(b, 'comunidade (celular)');
    await foto(b, '02-comunidade-celular');

    // 3. Pedido de amizade: busca, estado e aba "Enviados"
    await ir(b, 'pessoas.html');
    await b.getByRole('tab', { name: 'Descobrir' }).waitFor();
    await b.getByLabel('Buscar pessoas pelo primeiro nome').fill('ana');
    await b.getByRole('button', { name: 'Buscar' }).click();
    const cartaoAna = b.locator('.pessoa-cartao', { hasText: 'Ana S.' });
    await cartaoAna.waitFor();
    assert.equal(await b.getByText('ana@social').count(), 0);
    await cartaoAna.getByRole('button', { name: 'Adicionar amizade' }).click();
    await cartaoAna.getByText('Pedido de amizade enviado').waitFor();
    await cartaoAna.getByRole('button', { name: 'Cancelar pedido' }).waitFor();
    await foto(b, '03-pessoas-celular');
    await semRolagemLateral(b, 'pessoas (celular)');
    await b.getByRole('tab', { name: /Enviados/ }).click();
    await b.locator('.pessoa-cartao', { hasText: 'Ana S.' }).waitFor();

    // 4. Ana: sino, notificações e resposta ao pedido sem sair da lista
    await ir(a, 'comunidade.html');
    await sino(a).waitFor();
    assert.equal((await sino(a).innerText()).trim(), '2'); // comentário + pedido
    await a.locator('.nav__notificacoes').click();
    await a.locator('.notificacao', { hasText: 'enviou um pedido de amizade' }).waitFor();
    await a.locator('.notificacao', { hasText: 'comentou na sua publicação' }).waitFor();
    await foto(a, '04-notificacoes');
    await a.locator('.notificacao', { hasText: 'pedido de amizade' }).getByRole('button', { name: 'Aceitar' }).click();
    await a.locator('.notificacao', { hasText: 'pedido de amizade' }).getByText('Vocês são amigos').waitFor();
    await ir(a, 'pessoas.html?aba=amigos');
    await a.locator('.pessoa-cartao', { hasText: 'Bruno C.' }).getByText('Vocês são amigos').waitFor();

    // 5. Bruno vê o aceite; perfil público sem dados privados
    await ir(b, 'notificacoes.html');
    await b.locator('.notificacao', { hasText: 'aceitou o seu pedido de amizade' }).waitFor();
    await b.locator('.notificacao', { hasText: 'aceitou' }).locator('a').first().click();
    await b.getByRole('heading', { name: 'Ana S.' }).waitFor();
    await b.getByText('Vocês são amigos').waitFor();
    assert.equal(await b.getByText('ana@social').count(), 0);
    await foto(b, '05-perfil-publico-celular');
    await semRolagemLateral(b, 'perfil público (celular)');

    // 6. Ana cria um grupo em página própria
    await ir(a, 'grupos.html');
    await a.getByRole('tab', { name: 'Meus grupos' }).waitFor();
    await a.getByText('Você ainda não participa de nenhum grupo').waitFor();
    await foto(a, '06-grupos-vazio');
    await a.getByRole('link', { name: 'Criar grupo' }).first().click();
    await a.getByLabel('Nome do grupo').fill('Compostagem no apartamento');
    await a.getByLabel('Tema').selectOption('compostagem');
    await a.getByLabel('Descrição').fill('Dicas para compostar em pouco espaço.');
    await foto(a, '07-grupo-novo');
    await a.getByRole('button', { name: 'Criar grupo' }).click();
    await a.getByRole('heading', { name: 'Compostagem no apartamento' }).waitFor();
    assert.match(await a.locator('.compositor__destino').innerText(), /Grupo Compostagem no apartamento/);
    await a.locator('#pub-corpo').fill('Bem-vindos! Contem como compostam em casa.');
    await a.getByRole('button', { name: 'Publicar no grupo' }).click();
    await a.locator('.post', { hasText: 'Bem-vindos' }).locator('.etiqueta--grupo').waitFor();
    // a publicação do grupo não aparece na comunidade geral
    await ir(a, 'comunidade.html');
    await a.locator('.post', { hasText: 'Minha composteira' }).waitFor();
    assert.equal(await a.locator('.post', { hasText: 'Bem-vindos' }).count(), 0);

    // 7. Bruno descobre e entra; separa "Meus grupos" de "Descobrir"
    await ir(b, 'grupos.html');
    await b.getByText('Você ainda não participa de nenhum grupo').waitFor();
    await b.getByRole('tab', { name: 'Descobrir grupos' }).click();
    const cartaoGrupo = b.locator('.grupo-cartao', { hasText: 'Compostagem no apartamento' });
    await cartaoGrupo.waitFor();
    await foto(b, '08-grupos-descobrir-celular');
    await semRolagemLateral(b, 'grupos (celular)');
    await cartaoGrupo.getByRole('link', { name: 'Ver grupo' }).click();
    await b.getByText('Você ainda não participa deste grupo').waitFor();
    assert.equal(await b.locator('#pub-corpo').count(), 0);
    await b.getByRole('button', { name: 'Entrar no grupo' }).first().click();
    await b.getByRole('button', { name: 'Sair do grupo' }).waitFor();
    await b.locator('#pub-corpo').fill('Uso casca de banana e borra de café.');
    await b.getByRole('button', { name: 'Publicar no grupo' }).click();
    await b.locator('.post', { hasText: 'casca de banana' }).waitFor();
    await foto(b, '09-grupo-celular');
    await semRolagemLateral(b, 'grupo (celular)');

    // 8. Ana é avisada da entrada e promove Bruno a administrador
    await ir(a, 'notificacoes.html');
    await a.locator('.notificacao', { hasText: 'entrou no grupo Compostagem no apartamento' }).waitFor();
    await ir(a, 'grupos.html');
    await a.locator('.grupo-cartao', { hasText: 'Compostagem no apartamento' }).getByText('Você é criador(a)').waitFor();
    await a.locator('.grupo-cartao a', { hasText: 'Compostagem no apartamento' }).first().click();
    await a.getByRole('tab', { name: /Membros/ }).click();
    const linhaBruno = a.locator('.membro', { hasText: 'Bruno C.' });
    await linhaBruno.getByRole('button', { name: 'Tornar administrador' }).click();
    await linhaBruno.getByRole('button', { name: 'Remover administração' }).waitFor();
    await foto(a, '10-membros-desktop');
    await a.getByRole('tab', { name: 'Sobre' }).click();
    await a.getByRole('heading', { name: 'Quem pode fazer o quê' }).waitFor();
    await a.getByRole('heading', { name: 'Editar informações' }).waitFor();
    await foto(a, '11-sobre-desktop');

    // 9. Bruno agora administra: vê as ferramentas, mas não a zona do criador
    await ir(b, 'notificacoes.html');
    await b.locator('.notificacao', { hasText: 'tornou você administrador' }).waitFor();
    await b.locator('.notificacao a', { hasText: 'administrador' }).click();
    await b.getByRole('tab', { name: 'Sobre' }).click();
    await b.getByRole('heading', { name: 'Editar informações' }).waitFor();
    assert.equal(await b.getByRole('heading', { name: 'Responsabilidade pelo grupo' }).count(), 0);

    // 10. Ana denuncia uma publicação de Bruno: ela some para Ana
    await a.getByRole('tab', { name: 'Publicações' }).click();
    const postBruno = a.locator('.post', { hasText: 'casca de banana' });
    await postBruno.locator('summary[aria-label="Mais opções da publicação"]').click();
    await postBruno.getByRole('button', { name: 'Denunciar publicação' }).click();
    await a.getByLabel('Motivo').selectOption('spam');
    await a.getByRole('button', { name: 'Enviar denúncia' }).click();
    await postBruno.waitFor({ state: 'detached' });
    assert.equal((await db.query('SELECT count(*)::int AS n FROM denuncias')).rows[0].n, 1);

    // 11. Meu perfil: apresentação, publicações, conexões e grupos
    await ir(a, 'perfil.html');
    await a.getByRole('button', { name: 'Editar apresentação' }).click();
    await a.locator('#nova-bio').fill('Compostando desde 2024.');
    await a.locator('dialog button[type="submit"]').click();
    await a.getByText('Compostando desde 2024.').waitFor();
    await a.getByRole('tab', { name: 'Publicações' }).click();
    await a.locator('.post', { hasText: 'Minha composteira' }).waitFor();
    await a.getByRole('tab', { name: 'Conexões' }).click();
    await a.getByRole('link', { name: /Amigos/ }).waitFor();
    await foto(a, '12-meu-perfil-conexoes');
    await a.getByRole('tab', { name: 'Meus grupos' }).click();
    await a.getByRole('link', { name: /Compostagem no apartamento/ }).waitFor();
    await a.getByRole('tab', { name: 'Progresso' }).click();
    assert.equal(await a.getByText('ana@social').count(), 0);

    // 12. Bloqueio: some para os dois lados e desfaz a amizade
    await a.goto(`${base}/paginas/pessoas.html?aba=amigos`);
    await a.locator('.pessoa-cartao', { hasText: 'Bruno C.' }).locator('summary[aria-label="Mais opções para Bruno C."]').click();
    await a.getByRole('button', { name: 'Bloquear pessoa' }).click();
    await a.getByRole('button', { name: 'Bloquear', exact: true }).click();
    await a.locator('.pessoa-cartao', { hasText: 'Bruno C.' }).waitFor({ state: 'detached' });
    await a.getByRole('tab', { name: 'Bloqueados' }).click();
    await a.locator('.pessoa-cartao', { hasText: 'Bruno C.' }).getByRole('button', { name: 'Desbloquear' }).waitFor();
    await ir(b, 'pessoas.html?aba=amigos');
    await b.getByText('Você ainda não tem amigos por aqui').waitFor();

    assert.deepEqual(problemas, [], `Problemas no navegador:\n${problemas.join('\n')}`);
    console.log('ok: fluxos sociais completos com duas contas');
  } finally {
    if (browser) await browser.close();
    if (server) await new Promise((r) => server.close(r));
    if (sequelize) await sequelize.close();
    if (socket) await socket.stop();
    if (db) await db.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
