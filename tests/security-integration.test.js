'use strict';

// PostgreSQL WASM descartável, na memória, exposto apenas no loopback.
// Não lê credenciais locais nem envia requisições ao Supabase/produção.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');
const { PGLiteSocketServer } = require('@electric-sql/pglite-socket');
const jwt = require('jsonwebtoken');
const fetchReal = global.fetch;
const senha = 'frase-de-teste-local-2026';
let db, socket, http, base, sequelize, consultar;
let a, b;

async function api(caminho, { method = 'GET', body, cookie, headers = {} } = {}) {
  const r = await fetchReal(base + caminho, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-EcoBadge-Request': '1', Origin: base, ...(cookie ? { Cookie: cookie } : {}), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000),
  });
  return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0], headers: r.headers };
}

before(async () => {
  db = new PGlite();
  await db.waitReady;
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
  await db.exec(fs.readFileSync(path.join(__dirname, '../db/schema.sql'), 'utf8'));
  for (const nome of ['002_security.sql', '003_api_role.sql', '004_profile_avatar.sql', '005_social_groups.sql', '006_social_v2.sql']) {
    const sql = fs.readFileSync(path.join(__dirname, '../db/migrations', nome), 'utf8');
    await db.exec(sql); await db.exec(sql); // Migrações reaplicáveis.
  }
  socket = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 0, maxConnections: 4 });
  await socket.start();
  Object.assign(process.env, { NODE_ENV: 'test', DATABASE_SSL: 'disable', JWT_SECRET: 'somente-teste-local-sem-credenciais-reais-2026', DATABASE_URL: `postgresql://postgres:postgres@${socket.getServerConn()}/postgres` });
  delete process.env.VERCEL;
  const app = require('../src/app');
  ({ sequelize, consultar } = require('../src/config/database'));
  await sequelize.authenticate();
  http = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => http.once('listening', resolve));
  base = `http://127.0.0.1:${http.address().port}`;
  global.fetch = async (url, options) => {
    if (String(url).startsWith('https://world.openfoodfacts.org/api/v2/product/')) {
      assert.equal(options.redirect, 'error');
      return new Response(JSON.stringify({ status: 1, product: { product_name: 'Produto de teste local', brands: 'Teste', ecoscore_score: 87, packaging: 'paper' } }));
    }
    throw new Error('Acesso externo proibido neste teste');
  };
  const criar = async (nome, email) => {
    const r = await api('/api/usuarios', { method: 'POST', body: { nome, email, senha } });
    assert.equal(r.status, 201);
    return { id: r.data.usuario.id, email, cookie: r.cookie };
  };
  a = await criar('Ana Teste', 'ana@ecobadge.invalid');
  b = await criar('Bia Teste', 'bia@ecobadge.invalid');
}, { timeout: 30000 });

after(async () => {
  global.fetch = fetchReal;
  if (http) await new Promise((resolve) => http.close(resolve));
  if (sequelize) await sequelize.close();
  if (socket) await socket.stop();
  if (db) await db.close();
});

test('papéis públicos não leem dados; papel da API não pode alterar tabelas', async () => {
  for (const role of ['anon', 'authenticated']) {
    const result = await db.query(`SELECT has_table_privilege('${role}', 'usuarios', 'SELECT') AS acesso`);
    assert.equal(result.rows[0].acesso, false);
    await db.exec(`SET ROLE ${role}`);
    try { await assert.rejects(db.query('SELECT email FROM usuarios'), /permission denied/); }
    finally { await db.exec('RESET ROLE'); }
  }
  await db.exec('SET ROLE ecobadge_api');
  try {
    assert.equal((await db.query('SELECT count(*)::int AS n FROM usuarios')).rows[0].n, 2);
    await assert.rejects(db.exec('ALTER TABLE usuarios ADD COLUMN invasao text'), /must be owner/);
    await assert.rejects(db.exec('UPDATE usuarios SET editor = true'), /permission denied/);
  } finally { await db.exec('RESET ROLE'); }
});

test('tipos inválidos, senha fraca e alteração de privilégios são rejeitados', async () => {
  const cadastro = await api('/api/usuarios', { method: 'POST', body: { nome: 'Intruso', email: 'teste@ecobadge.invalid', senha, editor: true, xp: 5000 } });
  assert.equal(cadastro.status, 400);
  assert.equal((await api('/api/usuarios', { method: 'POST', body: { nome: ['Nome'], email: 'array@ecobadge.invalid', senha } })).status, 400);
  assert.equal((await api('/api/usuarios', { method: 'POST', body: { nome: 'Teste', email: 'fraca@ecobadge.invalid', senha: '123456' } })).status, 400);
  const perfil = await api('/api/me/perfil', { method: 'PUT', cookie: a.cookie, body: { nome: 'Ana', editor: true, xp: 9999, ecopontos: 9999, id: b.id } });
  assert.equal(perfil.status, 400);
  const rows = await consultar('SELECT xp, ecopontos, editor FROM usuarios WHERE id = :id', { id: a.id });
  assert.deepEqual(rows[0], { xp: 0, ecopontos: 0, editor: false });
  const quiz = await api('/api/quiz/responder', { method: 'POST', cookie: a.cookie, body: { perguntaId: 1, opcao: null } });
  assert.equal(quiz.status, 400);
});

test('foto de perfil persiste, valida URLs e respeita privilégios da API', async () => {
  const avatarUrl = '/assets/imagens/avatares/eco-02.png';
  assert.equal((await api('/api/me/perfil', { method: 'PUT', cookie: a.cookie, body: { avatarUrl } })).data.usuario.avatarUrl, avatarUrl);
  assert.equal((await api('/api/me', { cookie: a.cookie })).data.usuario.avatarUrl, avatarUrl);
  assert.equal((await api('/api/login', { method: 'POST', body: { email: a.email, senha } })).data.usuario.avatarUrl, avatarUrl);
  assert.equal((await api('/api/me', { cookie: b.cookie })).data.usuario.avatarUrl, null);
  for (const valor of ['javascript:alert(1)', 'data:image/png;base64,AA', 'http://example.com/a.png', '//example.com/a.png', '/assets/imagens/avatares/eco-99.png', 'https://user:pass@example.com/a.png', {}, 1, 'https://example.com/' + 'a'.repeat(2048)]) {
    assert.equal((await api('/api/me/perfil', { method: 'PUT', cookie: a.cookie, body: { avatarUrl: valor } })).status, 400);
  }
  assert.equal((await api('/api/me/perfil', { method: 'PUT', body: { avatarUrl } })).status, 401);
  await db.exec('SET ROLE ecobadge_api');
  try { await consultar('UPDATE usuarios SET avatar_url=:avatarUrl WHERE id=:id', { avatarUrl, id: a.id }); }
  finally { await db.exec('RESET ROLE'); }
  const p = await api('/api/publicacoes', { method: 'POST', cookie: a.cookie, body: { corpo: 'Meu novo avatar', tag: 'Dica' } });
  assert.equal(p.data.publicacao.autor.avatarUrl, avatarUrl);
  const c = await api(`/api/publicacoes/${p.data.publicacao.id}/comentarios`, { method: 'POST', cookie: a.cookie, body: { corpo: 'Comentando com avatar' } });
  assert.equal(c.data.comentario.autor.avatarUrl, avatarUrl);
  const externos = 'https://example.com/avatar.png';
  assert.equal((await api('/api/me/perfil', { method: 'PUT', cookie: a.cookie, body: { avatarUrl: externos } })).data.usuario.avatarUrl, externos);
  assert.equal((await api('/api/me/perfil', { method: 'PUT', cookie: a.cookie, body: { avatarUrl: null } })).data.usuario.avatarUrl, null);
  // O teste seguinte de pontuação começa com os contadores originais.
  await consultar('DELETE FROM publicacoes WHERE id=:id', { id: p.data.publicacao.id });
  await consultar('DELETE FROM usuario_conquistas WHERE usuario_id=:id', { id: a.id });
});

test('histórico e cupons privados ignoram identificadores de outra pessoa', async () => {
  await consultar("INSERT INTO leituras (usuario_id,codigo,nome_produto,eco_score,origem_score) VALUES (:id,'0000','Privado B',50,'sem-dados')", { id: b.id });
  const r = await api(`/api/me/leituras?usuario_id=${b.id}`, { cookie: a.cookie });
  assert.equal(r.status, 200); assert.equal(r.data.leituras.length, 0);
  const me = await api(`/api/me?id=${b.id}`, { cookie: a.cookie });
  assert.equal(me.data.usuario.id, a.id);
  assert.equal((await api('/api/me')).status, 401);
});

test('conteúdo é tratado como texto, SQL malicioso não executa e autoria é verificada', async () => {
  const corpo = "<img src=x onerror=alert(1)> '; DROP TABLE usuarios; --";
  const p = await api('/api/publicacoes', { method: 'POST', cookie: a.cookie, body: { corpo, tag: 'Dica' } });
  assert.equal(p.status, 201); assert.equal(p.data.publicacao.corpo, corpo);
  const id = p.data.publicacao.id;
  assert.equal((await api(`/api/publicacoes/${id}`, { method: 'DELETE', cookie: b.cookie })).status, 403);
  assert.equal((await api('/api/publicacoes', { method: 'POST', cookie: a.cookie, body: { corpo: 'Novidade indevida', tag: 'Novidade' } })).status, 400);
  const lista = await api('/api/publicacoes');
  assert.ok(lista.data.publicacoes.some((p) => p.id === id));
  assert.equal(JSON.stringify(lista.data).includes(a.email), false);
  const rows = await consultar('SELECT count(*)::int AS n FROM usuarios');
  assert.equal(rows[0].n, 2);
});

test('GET/HEAD e links de consulta não pontuam; POST concorrente credita uma vez', async () => {
  assert.equal((await api('/api/produtos/7896004000014', { cookie: a.cookie })).status, 200);
  assert.equal((await consultar('SELECT xp FROM usuarios WHERE id=:id', { id: a.id }))[0].xp, 0);
  const head = await fetchReal(base + '/api/produtos/7896004000014', { method: 'HEAD', headers: { Cookie: a.cookie } });
  assert.equal(head.status, 200);
  assert.equal((await consultar('SELECT count(*)::int AS n FROM leituras WHERE usuario_id=:id', { id: a.id }))[0].n, 0);
  const bad = await api('/api/produtos/7896004000014/registrar', { method: 'POST', cookie: a.cookie, body: { ecoScore: 100, xp: 10000 } });
  assert.equal(bad.status, 400);
  const respostas = await Promise.all([1, 2].map(() => api('/api/produtos/7896004000014/registrar', { method: 'POST', cookie: a.cookie, body: {} })));
  assert.ok(respostas.every((r) => r.status === 200));
  assert.equal(respostas.reduce((s, r) => s + r.data.pontos.xp, 0), 8);
  assert.equal((await consultar('SELECT xp FROM usuarios WHERE id=:id', { id: a.id }))[0].xp, 8);
});

test('quiz e missão concorrentes não duplicam XP', async () => {
  const respostas = await Promise.all([1, 2].map(() => api('/api/quiz/responder', { method: 'POST', cookie: a.cookie, body: { perguntaId: 1, opcao: 2 } })));
  assert.ok(respostas.every((r) => r.status === 200));
  assert.equal(respostas.reduce((s, r) => s + r.data.xp, 0), 15);
  const missoes = await Promise.all([1, 2].map(() => api('/api/missoes/membro-ativo/resgatar', { method: 'POST', cookie: a.cookie, body: {} })));
  assert.deepEqual(missoes.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await consultar('SELECT xp FROM usuarios WHERE id=:id', { id: a.id }))[0].xp, 53);
});

test('resgate repetido é idempotente e pedidos distintos não deixam saldo negativo', async () => {
  await consultar('UPDATE usuarios SET ecopontos=200 WHERE id=:id', { id: a.id });
  const requisicaoId = crypto.randomUUID();
  const pedidos = await Promise.all([1, 2].map(() => api('/api/cupons/organicos/resgatar', { method: 'POST', cookie: a.cookie, body: { requisicaoId } })));
  assert.ok(pedidos.every((r) => r.status === 200));
  assert.equal(pedidos[0].data.codigo, pedidos[1].data.codigo);
  assert.equal((await consultar('SELECT ecopontos FROM usuarios WHERE id=:id', { id: a.id }))[0].ecopontos, 100);
  const incompat = await api('/api/cupons/cafe/resgatar', { method: 'POST', cookie: a.cookie, body: { requisicaoId } });
  assert.equal(incompat.status, 409);
  const novos = await Promise.all([1, 2].map(() => api('/api/cupons/organicos/resgatar', { method: 'POST', cookie: a.cookie, body: { requisicaoId: crypto.randomUUID() } })));
  assert.deepEqual(novos.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await consultar('SELECT ecopontos FROM usuarios WHERE id=:id', { id: a.id }))[0].ecopontos, 0);
  assert.equal((await api(`/api/me/cupons?usuario_id=${a.id}`, { cookie: b.cookie })).data.resgates.length, 0);
});

test('expiração, assinatura inválida e logout impedem reutilização de sessão', async () => {
  const expired = jwt.sign({ id: a.id }, process.env.JWT_SECRET, { expiresIn: -1 });
  assert.equal((await api('/api/me', { cookie: 'ecobadge_session=' + expired })).status, 401);
  const fake = jwt.sign({ id: a.id, editor: true }, 'outro-segredo-invalido');
  assert.equal((await api('/api/me', { cookie: 'ecobadge_session=' + fake })).status, 401);
  const login = await api('/api/login', { method: 'POST', body: { email: a.email, senha } });
  assert.equal(login.status, 200);
  assert.equal((await api('/api/logout', { method: 'POST', cookie: login.cookie, body: {} })).status, 200);
  assert.equal((await api('/api/me', { cookie: login.cookie })).status, 401);
});

test('indisponibilidade de revogação impede falso sucesso de logout', async () => {
  const original = sequelize.query;
  const log = console.error;
  let logged = '';
  sequelize.query = async () => { throw new Error('Falha privada: password=nao-publicar'); };
  console.error = (v) => { logged += v; };
  try {
    const r = await api('/api/logout', { method: 'POST', cookie: a.cookie, body: {} });
    assert.equal(r.status, 503); assert.equal(r.cookie, undefined);
    assert.equal(logged.includes('nao-publicar'), false);
  } finally { sequelize.query = original; console.error = log; }
});

test('fluxos legítimos funcionam sob a role restrita do banco', async () => {
  await db.exec('SET ROLE ecobadge_api');
  try {
    const cadastro = await api('/api/usuarios', { method: 'POST', body: { nome: 'Conta Restrita', email: 'restrita@ecobadge.invalid', senha } });
    assert.equal(cadastro.status, 201);
    const cookie = cadastro.cookie;
    assert.equal((await api('/api/me/perfil', { method: 'PUT', cookie, body: { nome: 'Novo Nome' } })).status, 200);
    assert.equal((await api('/api/quiz/responder', { method: 'POST', cookie, body: { perguntaId: 2, opcao: 0 } })).status, 200);
    assert.equal((await api('/api/produtos/7896004000099/registrar', { method: 'POST', cookie, body: {} })).status, 200);
    assert.equal((await api('/api/publicacoes', { method: 'POST', cookie, body: { corpo: 'Teste da role de servidor', tag: 'Dica' } })).status, 201);
    await consultar('UPDATE usuarios SET ecopontos = 100 WHERE id=:id', { id: cadastro.data.usuario.id });
    assert.equal((await api('/api/cupons/organicos/resgatar', { method: 'POST', cookie, body: { requisicaoId: crypto.randomUUID() } })).status, 200);
    assert.equal((await api('/api/logout', { method: 'POST', cookie, body: {} })).status, 200);
  } finally { await db.exec('RESET ROLE'); }
});


test('seguir e amizade exigem consentimento e nao expõem dados privados', async () => {
  assert.equal((await api('/api/pessoas')).status, 401);
  assert.equal((await api(`/api/pessoas/${a.id}/seguir`, { method: 'PUT', cookie: a.cookie })).status, 400);
  assert.equal((await api(`/api/pessoas/${b.id}/seguir`, { method: 'PUT', cookie: a.cookie })).status, 200);
  assert.equal((await api(`/api/pessoas/${b.id}/seguir`, { method: 'PUT', cookie: a.cookie })).status, 200);
  let pessoa = (await api(`/api/pessoas/${b.id}`, { cookie: a.cookie })).data.pessoas[0];
  assert.equal(pessoa.seguindo, true); assert.equal(pessoa.email, undefined); assert.equal(pessoa.nome, 'Bia T.');
  assert.equal((await api(`/api/pessoas/${b.id}/amizade`, { method: 'POST', cookie: a.cookie })).status, 200);
  assert.equal((await api(`/api/pessoas/${b.id}/amizade`, { method: 'PUT', cookie: a.cookie })).status, 404);
  assert.equal((await api('/api/pessoas?filtro=pedidos', { cookie: b.cookie })).data.pessoas[0].amizade, 'recebido');
  assert.equal((await api(`/api/pessoas/${a.id}/amizade`, { method: 'PUT', cookie: b.cookie })).status, 200);
  assert.equal((await api('/api/pessoas?filtro=amigos', { cookie: a.cookie })).data.pessoas[0].amizade, 'amigos');
  assert.equal((await api(`/api/pessoas/${a.id}/amizade`, { method: 'DELETE', cookie: b.cookie })).status, 200);
  assert.equal((await api(`/api/pessoas/${b.id}/seguir`, { method: 'DELETE', cookie: a.cookie })).status, 200);
});

test('grupos separam feed geral e exigem membros para publicar e comentar', async (t) => {
  const modo = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  t.after(() => { process.env.NODE_ENV = modo; });
  await db.exec('DELETE FROM rate_limit_windows');
  assert.equal((await api('/api/grupos', { method: 'POST', body: { nome: 'Horta' } })).status, 401);
  assert.equal((await api('/api/grupos', { method: 'POST', cookie: a.cookie, body: { nome: 'ab' } })).status, 400);
  await db.exec('SET ROLE ecobadge_api');
  let gid;
  try {
    const r = await api('/api/grupos', { method: 'POST', cookie: a.cookie, body: { nome: 'Horta comunitaria', descricao: 'Cultivo em casa' } });
    assert.equal(r.status, 201); gid = r.data.grupo.id;
    const g = (await api(`/api/grupos/${gid}`, { cookie: a.cookie })).data.grupos[0];
    assert.equal(g.participa, true); assert.equal(g.meu, true); assert.equal(g.membros, 1);
    assert.equal((await api(`/api/grupos/${gid}/membros`, { method: 'DELETE', cookie: a.cookie })).status, 400);
    assert.equal((await api('/api/publicacoes', { method: 'POST', cookie: b.cookie, body: { grupoId: gid, corpo: 'Ola', tag: 'Dica' } })).status, 403);
    assert.equal((await api('/api/publicacoes', { method: 'POST', cookie: b.cookie, body: { grupoId: {}, corpo: 'Ola', tag: 'Dica' } })).status, 400);
    const p = await api('/api/publicacoes', { method: 'POST', cookie: a.cookie, body: { grupoId: gid, corpo: 'Minha horta', tag: 'Dica' } });
    assert.equal(p.status, 201); assert.equal(p.data.publicacao.grupoId, gid);
    assert.equal((await api('/api/publicacoes')).data.publicacoes.some(x=>x.id===p.data.publicacao.id), false);
    assert.equal((await api(`/api/publicacoes?grupo=${gid}`)).data.publicacoes[0].id, p.data.publicacao.id);
    const comments = `/api/publicacoes/${p.data.publicacao.id}/comentarios`;
    assert.equal((await api(comments, { method: 'POST', cookie: b.cookie, body: { corpo: 'Oi' } })).status, 403);
    assert.equal((await api(`/api/grupos/${gid}/membros`, { method: 'PUT', cookie: b.cookie })).status, 200);
    assert.equal((await api(comments, { method: 'POST', cookie: b.cookie, body: { corpo: 'Oi' } })).status, 201);
    assert.equal((await api(`/api/grupos/${gid}`, { method: 'DELETE', cookie: b.cookie })).status, 403);
    assert.equal((await api(`/api/grupos/${gid}/membros`, { method: 'DELETE', cookie: b.cookie })).status, 200);
    assert.equal((await api(comments, { method: 'POST', cookie: b.cookie, body: { corpo: 'Sai do grupo' } })).status, 403);
    assert.equal((await api(`/api/grupos/${gid}`, { method: 'DELETE', cookie: a.cookie })).status, 200);
    assert.equal((await api(`/api/publicacoes?publicacao=${p.data.publicacao.id}`)).data.publicacoes.length, 0);
  } finally { await db.exec('RESET ROLE'); }
  for (const role of ['anon','authenticated']) {
    await db.exec(`SET ROLE ${role}`);
    try { await assert.rejects(db.query('SELECT * FROM amizades'), /permission denied/); }
    finally { await db.exec('RESET ROLE'); }
  }
});
