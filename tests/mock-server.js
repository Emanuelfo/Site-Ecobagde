'use strict';

// Servidor simulado: serve public/ e implementa o mesmo contrato de /api da aplicação real,
// com dados em memória e sem banco, rede ou dependências. Serve para validar o frontend
// (npm run dev:mock) e para os testes de navegador. As regras puras vêm de src/services.
// Nada aqui substitui o backend Express: os dados somem ao reiniciar.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { calcularNivel, xpDoScan } = require('../src/services/gamificacao');
const { PERGUNTAS, XP_QUIZ, MISSOES, CUPONS, CONQUISTAS, medirMissao } = require('../src/services/catalogo');
const { parsearProduto, produtoDemonstracao } = require('../src/services/produtos');
const v = require('../src/utils/validacao');

const RAIZ = path.join(__dirname, '..', 'public');
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.json': 'application/json',
};

const db = {
  usuarios: [], sessoes: new Map(), leituras: [], quiz: [], missoes: [], cupons: [], conquistas: [], publicacoes: [], curtidas: [], comentarios: [],
  proximoId: 1,
};
const id = () => String(db.proximoId++);

// Respostas no formato da Open Food Facts, interpretadas pelo parser real.
const FIXTURES_OFF = {
  '7891000100103': { product_name: 'Leite Condensado', brands: 'Moça', categories: 'en:dairies, pt:Laticínios', quantity: '395 g', packaging: 'Embalagem de papel e plástico', nutriscore_grade: 'e', countries: 'en:Brasil', labels_tags: [] },
  '7896004000014': { product_name: 'Suco de Laranja Orgânico', brands: 'Natural One', categories: 'en:beverages, pt:Sucos', quantity: '1 L', packaging: 'Garrafa de vidro', ecoscore_score: 84, labels_tags: ['en:organic', 'en:fair-trade'], countries: 'Brasil', ingredients_text_pt: 'Suco de laranja orgânico' },
  '7890000000017': { product_name: 'Biscoito Integral', brands: 'Grão Bom', categories: 'pt:Biscoitos', quantity: '200 g', countries: 'Brasil' },
};
const INDISPONIVEIS = new Set(['1111111']);

const hoje = () => Date.now();
const ha24h = () => hoje() - 24 * 3600 * 1000;

function apresentarUsuario(u) {
  return { id: u.id, nome: u.nome, nomePublico: v.nomePublico(u.nome), avatarUrl: u.avatarUrl || null, email: u.email, xp: u.xp, ecopontos: u.ecopontos, notificacoes: u.notificacoes, editor: u.editor, nivel: calcularNivel(u.xp), criadoEm: u.criadoEm };
}

function estatisticas(uid) {
  const l = db.leituras.filter((x) => x.usuarioId === uid && x.pontuou);
  return {
    leituras: l.length,
    leiturasBoas: l.filter((x) => x.ecoScore > 80).length,
    produtosDistintos: new Set(l.map((x) => x.codigo)).size,
    quizzes: db.quiz.filter((x) => x.usuarioId === uid && x.pontuou).length,
    publicacoes: db.publicacoes.filter((x) => x.usuarioId === uid).length,
    cupons: db.cupons.filter((x) => x.usuarioId === uid).length,
    missoesResgatadas: db.missoes.filter((x) => x.usuarioId === uid).length,
  };
}

const apresentarConquista = (d, quando) => ({ id: d.id, titulo: d.titulo, descricao: d.descricao, icone: d.icone, desbloqueada: Boolean(quando), desbloqueadaEm: quando || null });

function avaliarConquistas(u) {
  const stats = estatisticas(u.id);
  const nivel = calcularNivel(u.xp);
  const novas = [];
  for (const def of CONQUISTAS) {
    if (def.quando(stats, nivel) && !db.conquistas.some((c) => c.usuarioId === u.id && c.id === def.id)) {
      db.conquistas.push({ usuarioId: u.id, id: def.id, quando: new Date().toISOString() });
      novas.push(apresentarConquista(def, new Date().toISOString()));
    }
  }
  return novas;
}

function listarMissoes(u) {
  const stats = estatisticas(u.id);
  const nivel = calcularNivel(u.xp);
  return MISSOES.map((m) => {
    const progresso = Math.min(m.total, medirMissao(m, stats, nivel));
    const resgatada = db.missoes.some((x) => x.usuarioId === u.id && x.id === m.id);
    return { id: m.id, titulo: m.titulo, descricao: m.descricao, xp: m.xp, icone: m.icone, dificuldade: m.dificuldade, progresso, total: m.total, resgatada, pronta: progresso >= m.total && !resgatada };
  });
}

const expirou = (c) => new Date(`${c.validade}T23:59:59-03:00`).getTime() < hoje();

function publicacaoJson(p, eu) {
  const autor = db.usuarios.find((u) => u.id === p.usuarioId);
  return {
    id: p.id, autor: { id: autor.id, nome: v.nomePublico(autor.nome), iniciais: v.iniciais(autor.nome), avatarUrl: autor.avatarUrl || null, cor: v.corDoUsuario(autor.id) },
    tag: p.tag, corpo: p.corpo, curtidas: db.curtidas.filter((c) => c.pubId === p.id).length,
    comentarios: db.comentarios.filter((c) => c.pubId === p.id).length,
    curtiu: Boolean(eu && db.curtidas.some((c) => c.pubId === p.id && c.usuarioId === eu.id)),
    meu: Boolean(eu && eu.id === p.usuarioId), criadoEm: p.criadoEm,
  };
}

// --- Roteamento -----------------------------------------------------------------------------------

function lerCorpo(req) {
  return new Promise((resolve) => {
    let dados = '';
    req.on('data', (c) => { dados += c; });
    req.on('end', () => { try { resolve(dados ? JSON.parse(dados) : {}); } catch (_) { resolve(null); } });
  });
}

function sessaoDe(req) {
  const m = /(?:^|;\s*)ecobadge_session=([^;]+)/.exec(req.headers.cookie || '');
  if (!m) return null;
  const uid = db.sessoes.get(m[1]);
  const usuario = uid && db.usuarios.find((u) => u.id === uid);
  return usuario ? { usuario, token: m[1] } : null;
}

function responder(res, status, corpo, cabecalhos = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cabecalhos });
  res.end(JSON.stringify(corpo));
}

async function api(req, res, url) {
  const rota = `${req.method} ${url.pathname}`;
  const sessao = sessaoDe(req);
  const eu = sessao && sessao.usuario;
  const body = ['POST', 'PUT'].includes(req.method) ? await lerCorpo(req) : {};
  if (body === null) return responder(res, 400, { mensagem: 'JSON inválido.', codigo: 'corpo_invalido' });
  if (!['GET', 'HEAD'].includes(req.method) && req.headers['x-ecobadge-request'] !== '1') return responder(res, 403, { mensagem: 'Requisição não autorizada.', codigo: 'cabecalho_ausente' });
  const exigir = () => { if (!eu) { responder(res, 401, { mensagem: 'Sessão expirada. Entre novamente.', codigo: 'nao_autenticado' }); return false; } return true; };
  const cookie = (token, lembrar) => `ecobadge_session=${token}; HttpOnly; SameSite=Lax; Path=/api${lembrar ? '; Max-Age=2592000' : ''}`;
  let m;

  if (rota === 'POST /api/usuarios') {
    const nome = v.normalizarTexto(body.nome); const email = v.normalizarEmail(body.email);
    const erro = (campo, mensagem) => responder(res, 400, { mensagem, campo, codigo: 'dados_invalidos' });
    if (!v.nomeValido(nome)) return erro('nome', 'Informe seu nome (2 a 80 caracteres).');
    if (!v.emailValido(email)) return erro('email', 'E-mail inválido.');
    if (!v.senhaValida(body.senha)) return erro('senha', 'Use pelo menos 8 caracteres e no máximo 72 bytes.');
    if (body.confirmarSenha !== undefined && body.confirmarSenha !== body.senha) return erro('confirmarSenha', 'As senhas não coincidem.');
    if (db.usuarios.some((u) => u.email === email)) return responder(res, 409, { mensagem: 'Este e-mail já está cadastrado.', campo: 'email', codigo: 'email_em_uso' });
    const u = { id: id(), nome, email, senha: body.senha, xp: 0, ecopontos: 0, notificacoes: true, editor: email === 'editor@ecobadge.test', criadoEm: new Date().toISOString() };
    db.usuarios.push(u);
    const token = crypto.randomUUID(); db.sessoes.set(token, u.id);
    return responder(res, 201, { usuario: apresentarUsuario(u) }, { 'Set-Cookie': cookie(token, false) });
  }
  if (rota === 'POST /api/login') {
    const u = db.usuarios.find((x) => x.email === v.normalizarEmail(body.email));
    if (!u || u.senha !== body.senha) return responder(res, 401, { mensagem: 'E-mail ou senha incorretos.', codigo: 'credenciais_invalidas' });
    const token = crypto.randomUUID(); db.sessoes.set(token, u.id);
    return responder(res, 200, { usuario: apresentarUsuario(u) }, { 'Set-Cookie': cookie(token, body.lembrar === true) });
  }
  if (rota === 'POST /api/logout') {
    if (sessao) db.sessoes.delete(sessao.token);
    return responder(res, 200, { ok: true }, { 'Set-Cookie': 'ecobadge_session=; HttpOnly; SameSite=Lax; Path=/api; Max-Age=0' });
  }
  if (rota === 'GET /api/me') return exigir() && responder(res, 200, { usuario: apresentarUsuario(eu) });
  if (rota === 'PUT /api/me/perfil') {
    if (!exigir()) return null;
    if (body.nome !== undefined) { const nome = v.normalizarTexto(body.nome); if (!v.nomeValido(nome)) return responder(res, 400, { mensagem: 'Informe um nome de 2 a 80 caracteres.', campo: 'nome', codigo: 'dados_invalidos' }); eu.nome = nome; }
    if (body.avatarUrl !== undefined) { if (!require('../src/utils/avatar').avatarValido(body.avatarUrl)) return responder(res, 400, { mensagem: 'Link de imagem inválido.' }); eu.avatarUrl = body.avatarUrl; }
    if (typeof body.notificacoes === 'boolean') eu.notificacoes = body.notificacoes;
    return responder(res, 200, { usuario: apresentarUsuario(eu) });
  }
  if (rota === 'POST /api/me/excluir') {
    if (!exigir()) return null;
    if (body.senha !== eu.senha) return responder(res, 403, { mensagem: 'Senha incorreta.', campo: 'senha', codigo: 'credenciais_invalidas' });
    db.usuarios = db.usuarios.filter((u) => u.id !== eu.id);
    const meus = new Set(db.publicacoes.filter((x) => x.usuarioId === eu.id).map((x) => x.id));
    db.publicacoes = db.publicacoes.filter((x) => x.usuarioId !== eu.id);
    db.comentarios = db.comentarios.filter((x) => x.usuarioId !== eu.id && !meus.has(x.pubId));
    db.curtidas = db.curtidas.filter((x) => x.usuarioId !== eu.id && !meus.has(x.pubId));
    db.sessoes.delete(sessao.token);
    return responder(res, 200, { ok: true }, { 'Set-Cookie': 'ecobadge_session=; HttpOnly; SameSite=Lax; Path=/api; Max-Age=0' });
  }
  if (rota === 'GET /api/me/leituras') {
    if (!exigir()) return null;
    const l = db.leituras.filter((x) => x.usuarioId === eu.id).reverse().slice(0, 20);
    return responder(res, 200, { leituras: l.map((x) => ({ id: x.id, codigo: x.codigo, nome: x.nome, marca: x.marca, ecoScore: x.ecoScore, origemPontuacao: x.origem, xp: x.xp, pontuou: x.pontuou, criadoEm: x.criadoEm })) });
  }
  if (rota === 'GET /api/me/cupons') {
    if (!exigir()) return null;
    const r = db.cupons.filter((x) => x.usuarioId === eu.id).reverse().map((x) => ({ cupom: { ...CUPONS.find((c) => c.id === x.cupomId), expirado: false }, custo: x.custo, codigo: x.codigo, resgatadoEm: x.criadoEm }));
    return responder(res, 200, { resgates: r });
  }

  if ((m = /^(?:GET \/api\/produtos\/(\d+)|POST \/api\/produtos\/(\d+)\/registrar)$/.exec(rota))) {
    const codigo = m[1] || m[2];
    if (!v.codigoBarrasValido(codigo)) return responder(res, 400, { mensagem: 'Use apenas números (4 a 20 dígitos).', codigo: 'codigo_invalido' });
    let produto = null;
    if (url.searchParams.get('demo') === '1') produto = produtoDemonstracao(codigo);
    else if (INDISPONIVEIS.has(codigo)) return responder(res, 503, { mensagem: 'Não foi possível consultar a base de produtos agora.', codigo: 'servico_indisponivel' });
    else produto = FIXTURES_OFF[codigo] ? parsearProduto(codigo, FIXTURES_OFF[codigo]) : produtoDemonstracao(codigo);
    if (!produto) return responder(res, 404, { mensagem: 'Este código não está na base de dados.', codigo: 'nao_encontrado' });
    if (!eu) return responder(res, 200, { produto, pontos: null, conquistas: [] });
    if (produto.fonte === 'demonstracao') return responder(res, 200, { produto, pontos: { xp: 0, ecopontos: 0, pontuou: false, motivo: 'demonstracao' }, usuario: apresentarUsuario(eu), conquistas: [] });
    if (req.method !== 'POST' && produto.fonte !== 'demonstracao') return responder(res, 200, { produto, pontos: null, conquistas: [] });
    const repetido = db.leituras.some((x) => x.usuarioId === eu.id && x.codigo === codigo && x.pontuou && Date.parse(x.criadoEm) > ha24h());
    const pontuou = !repetido; const ganho = pontuou ? xpDoScan(produto.ecoScore) : 0;
    db.leituras.push({ id: id(), usuarioId: eu.id, codigo, nome: produto.nome, marca: produto.marca || '', ecoScore: produto.ecoScore, origem: produto.origemPontuacao, xp: ganho, pontuou, criadoEm: new Date().toISOString() });
    eu.xp += ganho; eu.ecopontos += ganho;
    const conquistas = pontuou ? avaliarConquistas(eu) : [];
    return responder(res, 200, { produto, pontos: { xp: ganho, ecopontos: ganho, pontuou, motivo: pontuou ? 'ok' : 'ja-pontuou-hoje' }, usuario: apresentarUsuario(eu), conquistas });
  }

  if (rota === 'GET /api/quiz') return responder(res, 200, { xpPorAcerto: XP_QUIZ, perguntas: PERGUNTAS.map(({ id: i, pergunta, opcoes }) => ({ id: i, pergunta, opcoes })) });
  if (rota === 'POST /api/quiz/responder') {
    const p = PERGUNTAS.find((x) => x.id === Number(body.perguntaId)); const opcao = Number(body.opcao);
    if (!p || !Number.isInteger(opcao) || opcao < 0 || opcao >= p.opcoes.length) return responder(res, 400, { mensagem: 'Pergunta ou opção inválida.', codigo: 'dados_invalidos' });
    const correta = opcao === p.correta; const base = { correta, respostaCorreta: p.correta, explicacao: p.explicacao };
    if (!eu) return responder(res, 200, { ...base, xp: 0, pontuou: false, motivo: 'sem-sessao', conquistas: [] });
    const repetido = db.quiz.some((x) => x.usuarioId === eu.id && x.perguntaId === p.id && x.pontuou && Date.parse(x.criadoEm) > ha24h());
    const pontuou = correta && !repetido;
    db.quiz.push({ usuarioId: eu.id, perguntaId: p.id, correta, pontuou, criadoEm: new Date().toISOString() });
    if (pontuou) { eu.xp += XP_QUIZ; eu.ecopontos += XP_QUIZ; }
    const conquistas = pontuou ? avaliarConquistas(eu) : [];
    return responder(res, 200, { ...base, xp: pontuou ? XP_QUIZ : 0, pontuou, motivo: !correta ? 'incorreta' : pontuou ? 'ok' : 'ja-pontuou-hoje', usuario: apresentarUsuario(eu), conquistas });
  }
  if (rota === 'GET /api/missoes') return exigir() && responder(res, 200, { missoes: listarMissoes(eu) });
  if ((m = /^POST \/api\/missoes\/([\w-]+)\/resgatar$/.exec(rota))) {
    if (!exigir()) return null;
    const mis = MISSOES.find((x) => x.id === m[1]);
    if (!mis) return responder(res, 404, { mensagem: 'Missão não encontrada.', codigo: 'nao_encontrado' });
    if (medirMissao(mis, estatisticas(eu.id), calcularNivel(eu.xp)) < mis.total) return responder(res, 409, { mensagem: 'Esta missão ainda não foi concluída.', codigo: 'missao_incompleta' });
    if (db.missoes.some((x) => x.usuarioId === eu.id && x.id === mis.id)) return responder(res, 409, { mensagem: 'A recompensa desta missão já foi resgatada.', codigo: 'missao_resgatada' });
    db.missoes.push({ usuarioId: eu.id, id: mis.id });
    eu.xp += mis.xp; eu.ecopontos += mis.xp;
    return responder(res, 200, { xp: mis.xp, usuario: apresentarUsuario(eu), conquistas: avaliarConquistas(eu), missoes: listarMissoes(eu) });
  }
  if (rota === 'GET /api/conquistas') {
    if (!exigir()) return null;
    return responder(res, 200, { conquistas: CONQUISTAS.map((d) => { const c = db.conquistas.find((x) => x.usuarioId === eu.id && x.id === d.id); return apresentarConquista(d, c && c.quando); }) });
  }
  if (rota === 'GET /api/ranking') {
    const ordenados = db.usuarios.filter((u) => u.xp > 0).sort((a, b) => b.xp - a.xp || Number(a.id) - Number(b.id));
    const lista = ordenados.slice(0, 20).map((u, i) => { const n = calcularNivel(u.xp); return { posicao: i + 1, nome: v.nomePublico(u.nome), iniciais: v.iniciais(u.nome), avatarUrl: u.avatarUrl || null, cor: v.corDoUsuario(u.id), xp: u.xp, nivel: n.numero, titulo: n.titulo, voce: Boolean(eu && eu.id === u.id) }; });
    const pos = eu ? ordenados.findIndex((u) => u.id === eu.id) : -1;
    return responder(res, 200, { ranking: lista, minhaPosicao: pos >= 0 ? pos + 1 : null });
  }

  if (rota === 'GET /api/cupons') return responder(res, 200, { cupons: CUPONS.map((c) => ({ ...c, expirado: expirou(c) })), ecopontos: eu ? eu.ecopontos : null, aviso: 'Parceiros ilustrativos. Os cupons demonstram a troca de pontos e não geram desconto real.' });
  if ((m = /^POST \/api\/cupons\/([\w-]+)\/resgatar$/.exec(rota))) {
    if (!exigir()) return null;
    const c = CUPONS.find((x) => x.id === m[1]);
    if (!c) return responder(res, 404, { mensagem: 'Cupom não encontrado.', codigo: 'nao_encontrado' });
    if (expirou(c)) return responder(res, 409, { mensagem: 'Este cupom expirou.', codigo: 'cupom_expirado' });
    if (eu.ecopontos < c.custo) return responder(res, 409, { mensagem: `Pontos insuficientes. Você precisa de ${c.custo} pts.`, codigo: 'saldo_insuficiente' });
    eu.ecopontos -= c.custo;
    const codigo = `ECO-${crypto.randomBytes(2).toString('hex').toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    db.cupons.push({ usuarioId: eu.id, cupomId: c.id, custo: c.custo, codigo, criadoEm: new Date().toISOString() });
    return responder(res, 200, { codigo, cupom: { ...c, expirado: false }, usuario: apresentarUsuario(eu), conquistas: avaliarConquistas(eu) });
  }

  if (rota === 'GET /api/comunidade/resumo') {
    const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
    return responder(res, 200, { membros: db.usuarios.length, postsHoje: db.publicacoes.filter((p) => Date.parse(p.criadoEm) >= inicio.getTime()).length });
  }
  if (rota === 'GET /api/publicacoes') {
    const tag = url.searchParams.get('tag'); const cursor = url.searchParams.get('cursor'); const unica = url.searchParams.get('publicacao');
    const limite = v.limiteDe(url.searchParams.get('limite'), 20, 50);
    let l = db.publicacoes.slice().reverse();
    if (tag) l = l.filter((p) => p.tag === tag);
    if (unica) l = l.filter((p) => p.id === unica);
    if (cursor) l = l.filter((p) => Number(p.id) < Number(cursor));
    const pagina = l.slice(0, limite);
    return responder(res, 200, { publicacoes: pagina.map((p) => publicacaoJson(p, eu)), proximoCursor: l.length > limite ? pagina[pagina.length - 1].id : null });
  }
  if (rota === 'POST /api/publicacoes') {
    if (!exigir()) return null;
    const corpo = v.normalizarTexto(body.corpo); const tag = String(body.tag || '');
    if (!(eu.editor ? v.TAGS_FILTRO : v.TAGS_PUBLICAS).includes(tag)) return responder(res, 400, { mensagem: 'Escolha uma categoria válida.', campo: 'tag', codigo: 'dados_invalidos' });
    if (!corpo) return responder(res, 400, { mensagem: 'Escreva algo para publicar.', campo: 'corpo', codigo: 'dados_invalidos' });
    if (corpo.length > 280) return responder(res, 400, { mensagem: 'O texto pode ter até 280 caracteres.', campo: 'corpo', codigo: 'dados_invalidos' });
    const p = { id: id(), usuarioId: eu.id, tag, corpo, criadoEm: new Date().toISOString() };
    db.publicacoes.push(p);
    return responder(res, 201, { publicacao: publicacaoJson(p, eu), conquistas: avaliarConquistas(eu) });
  }
  if ((m = /^(DELETE|PUT|GET|POST) \/api\/publicacoes\/(\d+)(\/curtida|\/comentarios)?$/.exec(rota))) {
    const [, metodo, pid, sub] = m;
    const p = db.publicacoes.find((x) => x.id === pid);
    if (!p) return responder(res, 404, { mensagem: 'Publicação não encontrada.', codigo: 'nao_encontrado' });
    if (sub === '/comentarios' && metodo === 'GET') return responder(res, 200, { comentarios: db.comentarios.filter((c) => c.pubId === pid).map((c) => { const a = db.usuarios.find((u) => u.id === c.usuarioId); return { id: c.id, autor: { id: a.id, nome: v.nomePublico(a.nome), iniciais: v.iniciais(a.nome), avatarUrl: a.avatarUrl || null, cor: v.corDoUsuario(a.id) }, corpo: c.corpo, criadoEm: c.criadoEm }; }) });
    if (!exigir()) return null;
    if (sub === '/comentarios' && metodo === 'POST') {
      const corpo = v.normalizarTexto(body.corpo);
      if (!corpo) return responder(res, 400, { mensagem: 'Escreva um comentário.', campo: 'corpo', codigo: 'dados_invalidos' });
      const c = { id: id(), pubId: pid, usuarioId: eu.id, corpo, criadoEm: new Date().toISOString() };
      db.comentarios.push(c);
      return responder(res, 201, { comentario: { id: c.id, autor: { id: eu.id, nome: v.nomePublico(eu.nome), iniciais: v.iniciais(eu.nome), avatarUrl: eu.avatarUrl || null, cor: v.corDoUsuario(eu.id) }, corpo, criadoEm: c.criadoEm } });
    }
    if (sub === '/curtida') {
      db.curtidas = db.curtidas.filter((c) => !(c.pubId === pid && c.usuarioId === eu.id));
      if (metodo === 'PUT') db.curtidas.push({ pubId: pid, usuarioId: eu.id });
      return responder(res, 200, { curtiu: metodo === 'PUT', curtidas: db.curtidas.filter((c) => c.pubId === pid).length });
    }
    if (!sub && metodo === 'DELETE') {
      if (p.usuarioId !== eu.id) return responder(res, 404, { mensagem: 'Publicação não encontrada.', codigo: 'nao_encontrado' });
      db.publicacoes = db.publicacoes.filter((x) => x.id !== pid);
      return responder(res, 200, { ok: true });
    }
  }
  return responder(res, 404, { mensagem: 'Rota não encontrada.', codigo: 'nao_encontrado' });
}

function estatico(req, res, url) {
  let caminho = decodeURIComponent(url.pathname);
  if (caminho.endsWith('/')) caminho += 'index.html';
  const arquivo = path.normalize(path.join(RAIZ, caminho));
  if (!arquivo.startsWith(RAIZ) || !fs.existsSync(arquivo) || fs.statSync(arquivo).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Não encontrado');
  }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arquivo)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  return fs.createReadStream(arquivo).pipe(res);
}

function criarServidor() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) api(req, res, url).catch((e) => { console.error(e); responder(res, 500, { mensagem: 'Erro interno.', codigo: 'erro_interno' }); });
    else if (url.pathname === '/health') responder(res, 200, { ok: true });
    else estatico(req, res, url);
  });
}

if (require.main === module) {
  const porta = Number(process.env.PORT) || 3000;
  criarServidor().listen(porta, () => console.log(`Servidor simulado em http://localhost:${porta} (dados em memória)`));
}

module.exports = { criarServidor };
