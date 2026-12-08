'use strict';

// Fluxos sociais com PostgreSQL WASM descartável (sem Supabase/produção): amizades, bloqueios,
// grupos com papéis, denúncias, notificações e privilégios da role restrita.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { PGLiteSocketServer } = require('@electric-sql/pglite-socket');
const senha = 'frase-de-teste-local-2026';
let db, socket, http, base, sequelize, a, b, c;

async function api(caminho, { method = 'GET', body, cookie } = {}) {
  const r = await fetch(base + caminho, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-EcoBadge-Request': '1', Origin: base, ...(cookie ? { Cookie: cookie } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000),
  });
  return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
const como = (u) => (caminho, opcoes = {}) => api(caminho, { ...opcoes, cookie: u.cookie });

before(async () => {
  db = new PGlite(); await db.waitReady;
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
  await db.exec(fs.readFileSync(path.join(__dirname, '../db/schema.sql'), 'utf8'));
  for (const nome of ['002_security.sql', '003_api_role.sql', '004_profile_avatar.sql', '005_social_groups.sql', '006_social_v2.sql']) {
    const sql = fs.readFileSync(path.join(__dirname, '../db/migrations', nome), 'utf8');
    await db.exec(sql); await db.exec(sql);
  }
  socket = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 0, maxConnections: 4 }); await socket.start();
  Object.assign(process.env, { NODE_ENV: 'test', DATABASE_SSL: 'disable', JWT_SECRET: 'somente-teste-social-v2-sem-credenciais-reais', DATABASE_URL: `postgresql://postgres:postgres@${socket.getServerConn()}/postgres` });
  delete process.env.VERCEL;
  const app = require('../src/app'); ({ sequelize } = require('../src/config/database'));
  http = app.listen(0, '127.0.0.1'); await new Promise((r) => http.once('listening', r));
  base = `http://127.0.0.1:${http.address().port}`;
  const criar = async (nome, email) => { const r = await api('/api/usuarios', { method: 'POST', body: { nome, email, senha } }); assert.equal(r.status, 201); const u = { id: r.data.usuario.id, cookie: r.cookie }; u.api = como(u); return u; };
  a = await criar('Ana Silva', 'ana@social.invalid'); b = await criar('Bruno Costa', 'bruno@social.invalid'); c = await criar('Carla Dias', 'carla@social.invalid');
}, { timeout: 30000 });

after(async () => {
  if (http) await new Promise((r) => http.close(r));
  if (sequelize) await sequelize.close();
  if (socket) await socket.stop();
  if (db) await db.close();
});

test('perfil público não expõe e-mail nem sobrenome completo; apresentação é salva', async () => {
  assert.equal((await a.api('/api/me/perfil', { method: 'PUT', body: { bio: 'Compostagem e hortas.' } })).data.usuario.bio, 'Compostagem e hortas.');
  assert.equal((await a.api('/api/me/perfil', { method: 'PUT', body: { bio: 'x'.repeat(161) } })).status, 400);
  const r = await b.api(`/api/pessoas/${a.id}/perfil`);
  assert.equal(r.status, 200);
  assert.equal(r.data.pessoa.nome, 'Ana S.'); assert.equal(r.data.pessoa.bio, 'Compostagem e hortas.');
  const texto = JSON.stringify(r.data);
  assert.ok(!texto.includes('ana@social') && !texto.includes('Silva'));
  assert.equal((await api(`/api/pessoas/${a.id}/perfil`)).status, 401);
  // A busca só enxerga o primeiro nome.
  assert.equal((await b.api('/api/pessoas?q=Silva')).data.pessoas.length, 0);
  assert.equal((await b.api('/api/pessoas?q=ana')).data.pessoas.length, 1);
});

test('pedido de amizade: estados, notificações, aceitar, recusa silenciosa e cancelamento', async () => {
  assert.equal((await a.api(`/api/pessoas/${b.id}/amizade`, { method: 'POST' })).data.amizade, 'enviado');
  assert.equal((await b.api(`/api/pessoas/${a.id}`)).data.pessoas[0].amizade, 'recebido');
  assert.equal((await a.api(`/api/pessoas/${b.id}`)).data.pessoas[0].amizade, 'enviado');
  let n = (await b.api('/api/notificacoes')).data;
  assert.equal(n.naoLidas, 1); assert.equal(n.notificacoes[0].tipo, 'amizade_pedido'); assert.equal(n.notificacoes[0].amizade, 'recebido');
  assert.deepEqual(Object.keys((await b.api('/api/social/resumo')).data).sort(), ['amigos', 'enviados', 'grupos', 'naoLidas', 'recebidos', 'seguindo']);
  assert.equal((await b.api('/api/social/resumo')).data.recebidos, 1);
  assert.equal((await a.api('/api/social/resumo')).data.enviados, 1);
  // Cancelar remove o pedido e o aviso.
  assert.equal((await a.api(`/api/pessoas/${b.id}/amizade`, { method: 'DELETE' })).data.acao, 'cancelou');
  assert.equal((await b.api('/api/notificacoes')).data.notificacoes.length, 0);
  // Recusa é silenciosa e bloqueia novo pedido por alguns dias.
  await a.api(`/api/pessoas/${b.id}/amizade`, { method: 'POST' });
  assert.equal((await b.api(`/api/pessoas/${a.id}/amizade`, { method: 'DELETE' })).data.acao, 'recusou');
  assert.equal((await a.api(`/api/pessoas/${b.id}`)).data.pessoas[0].amizade, 'nenhuma');
  assert.equal((await a.api('/api/notificacoes')).data.notificacoes.length, 0);
  const novo = await a.api(`/api/pessoas/${b.id}/amizade`, { method: 'POST' });
  assert.equal(novo.status, 409); assert.equal(novo.data.codigo, 'pedido_indisponivel');
  // Quem recusou pode pedir; o outro lado aceita e é avisado.
  assert.equal((await b.api(`/api/pessoas/${a.id}/amizade`, { method: 'POST' })).data.amizade, 'enviado');
  assert.equal((await a.api(`/api/pessoas/${b.id}/amizade`, { method: 'PUT' })).data.amizade, 'amigos');
  n = (await b.api('/api/notificacoes')).data;
  assert.ok(n.notificacoes.some((x) => x.tipo === 'amizade_aceita' && x.ator.nome === 'Ana S.'));
  assert.equal((await a.api('/api/pessoas?filtro=amigos')).data.pessoas[0].amizade, 'amigos');
  assert.equal((await b.api('/api/notificacoes/lidas', { method: 'POST', body: { todas: true } })).data.naoLidas, 0);
  assert.equal((await b.api('/api/notificacoes/lidas', { method: 'POST', body: { ids: ['x'] } })).status, 400);
});

test('bloqueio remove relações, esconde conteúdo e impede novos pedidos', async () => {
  const p = await b.api('/api/publicacoes', { method: 'POST', body: { tag: 'Dica', corpo: 'Dica do Bruno' } });
  assert.equal(p.status, 201);
  assert.equal((await a.api('/api/publicacoes')).data.publicacoes.some((x) => x.id === p.data.publicacao.id), true);
  assert.equal((await a.api(`/api/pessoas/${b.id}/bloqueio`, { method: 'PUT' })).status, 200);
  assert.equal((await a.api('/api/publicacoes')).data.publicacoes.some((x) => x.id === p.data.publicacao.id), false);
  assert.equal((await b.api(`/api/pessoas/${a.id}/perfil`)).status, 404);
  assert.equal((await b.api(`/api/pessoas/${a.id}/amizade`, { method: 'POST' })).status, 404);
  assert.equal((await b.api('/api/pessoas?q=ana')).data.pessoas.length, 0);
  assert.equal((await b.api(`/api/publicacoes/${p.data.publicacao.id}/comentarios`, { method: 'POST', body: { corpo: 'oi' } })).status, 201);
  assert.equal((await a.api('/api/pessoas?filtro=amigos')).data.pessoas.length, 0);
  assert.equal((await a.api('/api/me/bloqueios')).data.bloqueios[0].nome, 'Bruno C.');
  assert.equal((await a.api(`/api/pessoas/${b.id}/bloqueio`, { method: 'DELETE' })).status, 200);
  assert.equal((await a.api('/api/me/bloqueios')).data.bloqueios.length, 0);
});

test('denúncias: validação, idempotência e conteúdo some para quem denunciou', async () => {
  const p = (await b.api('/api/publicacoes', { method: 'POST', body: { tag: 'Dica', corpo: 'Conteúdo duvidoso' } })).data.publicacao;
  assert.equal((await b.api('/api/denuncias', { method: 'POST', body: { tipo: 'publicacao', alvoId: p.id, motivo: 'spam' } })).status, 400); // própria
  assert.equal((await c.api('/api/denuncias', { method: 'POST', body: { tipo: 'publicacao', alvoId: p.id, motivo: 'xx' } })).status, 400);
  assert.equal((await c.api('/api/denuncias', { method: 'POST', body: { tipo: 'publicacao', alvoId: '999999', motivo: 'spam' } })).status, 404);
  assert.equal((await c.api('/api/denuncias', { method: 'POST', body: { tipo: 'publicacao', alvoId: p.id, motivo: 'spam', detalhes: 'x' } })).status, 201);
  assert.equal((await c.api('/api/denuncias', { method: 'POST', body: { tipo: 'publicacao', alvoId: p.id, motivo: 'spam' } })).status, 201);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM denuncias')).rows[0].n, 1);
  assert.equal((await c.api('/api/publicacoes')).data.publicacoes.some((x) => x.id === p.id), false);
  assert.equal((await a.api('/api/publicacoes')).data.publicacoes.some((x) => x.id === p.id), true);
});

test('grupos: tema, papéis, moderação, remoção, transferência e notificações', async () => {
  const novo = await a.api('/api/grupos', { method: 'POST', body: { nome: 'Compostagem em casa', descricao: 'Trocas.', tema: 'compostagem' } });
  assert.equal(novo.status, 201); const g = novo.data.grupo; assert.equal(g.papel, 'criador'); assert.equal(g.tema, 'compostagem');
  assert.equal((await a.api('/api/grupos', { method: 'POST', body: { nome: 'Outro grupo', tema: 'nada' } })).status, 400);
  assert.equal((await a.api('/api/grupos', { method: 'POST', body: { nome: 'Outro grupo', imagemUrl: 'http://x.com/a.png' } })).status, 400);
  assert.equal((await a.api('/api/grupos', { method: 'POST', body: { nome: 'Outro grupo', imagemUrl: 'https://exemplo.com/a.png', tema: 'hortas' } })).status, 201);
  // escopos
  assert.equal((await b.api('/api/grupos?escopo=descobrir')).data.grupos.length, 2);
  assert.equal((await b.api('/api/grupos?escopo=meus')).data.grupos.length, 0);
  assert.equal((await api('/api/grupos?escopo=meus')).status, 401);
  assert.equal((await b.api('/api/grupos?tema=hortas')).data.grupos.length, 1);
  for (const u of [b, c]) assert.equal((await u.api(`/api/grupos/${g.id}/membros`, { method: 'PUT' })).status, 200);
  assert.ok((await a.api('/api/notificacoes')).data.notificacoes.some((x) => x.tipo === 'grupo_entrada'));
  // permissões
  assert.equal((await b.api(`/api/grupos/${g.id}`, { method: 'PUT', body: { descricao: 'x' } })).status, 403);
  assert.equal((await b.api(`/api/grupos/${g.id}/membros/${c.id}/papel`, { method: 'PUT', body: { papel: 'admin' } })).status, 403);
  assert.equal((await a.api(`/api/grupos/${g.id}/membros/${b.id}/papel`, { method: 'PUT', body: { papel: 'admin' } })).status, 200);
  assert.ok((await b.api('/api/notificacoes')).data.notificacoes.some((x) => x.tipo === 'grupo_papel' && x.detalhe === 'admin'));
  assert.equal((await b.api(`/api/grupos/${g.id}`, { method: 'PUT', body: { descricao: 'Nova descrição' } })).data.grupo.descricao, 'Nova descrição');
  assert.equal((await b.api(`/api/grupos/${g.id}`, { method: 'DELETE' })).status, 403);
  assert.equal((await b.api(`/api/grupos/${g.id}/membros/${a.id}`, { method: 'DELETE' })).status, 403); // criador intocável
  const lista = (await c.api(`/api/grupos/${g.id}/membros`)).data.membros;
  assert.deepEqual(lista.map((m) => m.papel), ['criador', 'admin', 'membro']);
  assert.ok(!JSON.stringify(lista).includes('@'));
  // moderação de conteúdo
  const post = (await c.api('/api/publicacoes', { method: 'POST', body: { tag: 'Dica', corpo: 'Pós de café', grupoId: g.id } })).data.publicacao;
  assert.equal(post.grupo.nome, 'Compostagem em casa'); assert.equal(post.podeExcluir, true);
  const com = (await a.api(`/api/publicacoes/${post.id}/comentarios`, { method: 'POST', body: { corpo: 'Ótimo!' } })).data.comentario;
  assert.ok((await c.api('/api/notificacoes')).data.notificacoes.some((x) => x.tipo === 'comentario' && x.publicacaoId === post.id));
  assert.equal((await api(`/api/publicacoes?grupo=${g.id}`)).data.publicacoes[0].podeExcluir, false);
  assert.equal((await a.api(`/api/publicacoes/${post.id}`, { method: 'DELETE' })).status, 200); // criador modera
  assert.ok((await c.api('/api/notificacoes')).data.notificacoes.some((x) => x.tipo === 'conteudo_removido' && x.grupo.id === g.id));
  assert.equal((await c.api(`/api/comentarios/${com.id}`, { method: 'DELETE' })).status, 404); // já removido junto
  // admin remove membro comum; não remove outro admin
  assert.equal((await b.api(`/api/grupos/${g.id}/membros/${c.id}`, { method: 'DELETE' })).status, 200);
  assert.ok((await c.api('/api/notificacoes')).data.notificacoes.some((x) => x.tipo === 'grupo_removido'));
  assert.equal((await c.api('/api/publicacoes', { method: 'POST', body: { tag: 'Dica', corpo: 'ainda posso?', grupoId: g.id } })).status, 403);
  // transferência de criação
  assert.equal((await b.api(`/api/grupos/${g.id}/criador`, { method: 'PUT', body: { usuarioId: b.id } })).status, 403);
  assert.equal((await a.api(`/api/grupos/${g.id}/criador`, { method: 'PUT', body: { usuarioId: c.id } })).status, 404);
  assert.equal((await a.api(`/api/grupos/${g.id}/criador`, { method: 'PUT', body: { usuarioId: b.id } })).status, 200);
  const atual = (await a.api(`/api/grupos/${g.id}`)).data.grupo;
  assert.equal(atual.papel, 'admin'); assert.equal(atual.criador.nome, 'Bruno C.');
  assert.equal((await a.api(`/api/grupos/${g.id}/membros`, { method: 'DELETE' })).status, 200); // agora pode sair
  assert.equal((await b.api(`/api/grupos/${g.id}`, { method: 'DELETE' })).status, 200);
});

test('a role restrita da API consegue operar as novas tabelas e colunas', async () => {
  await db.exec('SET ROLE ecobadge_api');
  try {
    await db.query('UPDATE usuarios SET bio = $1 WHERE id = $2', ['ok', a.id]);
    await db.query("INSERT INTO notificacoes (usuario_id, tipo) VALUES ($1, 'comentario')", [a.id]);
    await db.query('UPDATE notificacoes SET lida_em = now() WHERE usuario_id = $1', [a.id]);
    await db.query('SELECT * FROM bloqueios'); await db.query('SELECT * FROM denuncias');
    await assert.rejects(db.query('UPDATE denuncias SET status = $1', ['analisada']), /permission denied/);
    await assert.rejects(db.query('UPDATE notificacoes SET tipo = $1', ['comentario']), /permission denied/);
  } finally { await db.exec('RESET ROLE'); }
  for (const role of ['anon', 'authenticated']) {
    for (const tabela of ['bloqueios', 'denuncias', 'notificacoes']) {
      assert.equal((await db.query(`SELECT has_table_privilege('${role}', '${tabela}', 'SELECT') AS ok`)).rows[0].ok, false);
    }
  }
});
