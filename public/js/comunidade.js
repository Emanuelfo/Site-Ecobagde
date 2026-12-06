/* Comunidade: feed, filtros, curtidas, comentários, publicação e compartilhamento. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;

  const FILTROS = ['Tudo', 'Dica', 'Novidade', 'Curiosidade', 'Ação', 'Experiência'];
  const slug = (tag) => tag.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const feed = qs('#feed');
  const botaoMais = qs('#btn-mais');
  const params = new URLSearchParams(window.location.search);
  const unica = /^\d{1,18}$/.test(params.get('publicacao') || '') ? params.get('publicacao') : null;
  let filtro = 'Tudo';
  let cursor = null;
  let pedido = 0;
  let grupoId = /^\d{1,18}$/.test(params.get('grupo') || '') ? params.get('grupo') : null;
  let seguidos = false;
  document.addEventListener('eb:espaco', (e) => {
    grupoId = e.detail.grupoId || null;
    seguidos = Boolean(e.detail.seguidos);
    carregar(true);
  });

  const exigirLogin = () => {
    if (EB.user) return true;
    EB.toast('Entre na sua conta para participar.');
    setTimeout(EB.pedirLogin, 900);
    return false;
  };

  /* ---------- Resumo ---------- */
  EB.get('/api/comunidade/resumo').then((r) => {
    if (!r.ok) return;
    qs('#resumo-membros').textContent = EB.numero(r.data.membros);
    qs('#resumo-posts').textContent = EB.numero(r.data.postsHoje);
    qs('#resumo').hidden = false;
  });

  /* ---------- Filtros ---------- */
  function desenharFiltros() {
    limpar(qs('#filtros')).append(...FILTROS.map((f) => el('button', {
      type: 'button', 'aria-pressed': String(f === filtro),
      on: { click: () => { filtro = f; desenharFiltros(); carregar(true); } },
    }, f)));
  }

  /* ---------- Publicação ---------- */
  async function compartilhar(post) {
    const url = new URL(window.location.href);
    url.search = `?publicacao=${post.id}`;
    url.hash = '';
    const dados = { title: 'EcoBadge', text: post.corpo.slice(0, 100), url: url.toString() };
    try {
      if (navigator.share) { await navigator.share(dados); return; }
      await navigator.clipboard.writeText(dados.url);
      EB.toast('Link copiado.');
    } catch (e) {
      if (e && e.name !== 'AbortError') EB.toast('Não foi possível compartilhar agora.', 'erro');
    }
  }

  async function curtir(post, botao) {
    if (!exigirLogin()) return;
    const queria = !post.curtiu;
    post.curtiu = queria;
    post.curtidas += queria ? 1 : -1;
    atualizarCurtida(post, botao);
    const r = await (queria ? EB.put : EB.del)(`/api/publicacoes/${post.id}/curtida`);
    if (!r.ok) {
      post.curtiu = !queria;
      post.curtidas += queria ? -1 : 1;
      atualizarCurtida(post, botao);
      EB.toast(r.data.mensagem || 'Não foi possível curtir agora.', 'erro');
    } else {
      post.curtidas = r.data.curtidas;
      atualizarCurtida(post, botao);
    }
  }

  function atualizarCurtida(post, botao) {
    botao.setAttribute('aria-pressed', String(post.curtiu));
    botao.setAttribute('aria-label', `${post.curtiu ? 'Descurtir' : 'Curtir'}. ${post.curtidas} curtidas`);
    botao.lastChild.textContent = String(post.curtidas);
  }

  async function excluir(post, no) {
    const ok = await EB.confirmar({ titulo: 'Excluir publicação', texto: 'Esta ação não pode ser desfeita.', rotuloOk: 'Excluir', perigo: true });
    if (!ok) return;
    const r = await EB.del(`/api/publicacoes/${post.id}`);
    if (r.ok) { no.remove(); EB.toast('Publicação excluída.'); if (!feed.children.length) desenharVazio(); }
    else EB.toast(r.data.mensagem || 'Não foi possível excluir.', 'erro');
  }

  function desenharPost(post) {
    const botaoCurtir = el('button', { class: 'acao', type: 'button' }, icone('coracao'), String(post.curtidas));
    botaoCurtir.addEventListener('click', () => curtir(post, botaoCurtir));
    atualizarCurtida(post, botaoCurtir);
    const botaoComentarios = el('button', { class: 'acao', type: 'button', 'aria-label': `Comentários: ${post.comentarios}`, on: { click: () => abrirComentarios(post, botaoComentarios) } }, icone('balao'), String(post.comentarios));
    const no = el('article', { class: `post${unica ? ' post--destaque' : ''}`, id: `post-${post.id}` },
      EB.avatar(post.autor),
      el('header', { class: 'post__cabeca' },
        el('button', { class: 'post__autor social-autor', type: 'button', text: post.autor.nome, on: { click: () => document.dispatchEvent(new CustomEvent('eb:pessoa', { detail: post.autor })) } }),
        el('time', { class: 'post__tempo', datetime: post.criadoEm, text: EB.tempoRelativo(post.criadoEm) }),
        el('span', { class: `etiqueta etiqueta--tag-${slug(post.tag)}`, text: post.tag })),
      el('p', { class: 'post__corpo', text: post.corpo }),
      el('div', { class: 'post__acoes' }, botaoCurtir, botaoComentarios,
        el('button', { class: 'acao acao--fim', type: 'button', on: { click: () => compartilhar(post) } }, icone('compartilhar'), 'Compartilhar'),
        post.meu ? el('button', { class: 'acao', type: 'button', 'aria-label': 'Excluir publicação', on: { click: () => excluir(post, no) } }, icone('lixeira')) : null));
    return no;
  }

  function desenharVazio() {
    limpar(feed).append(EB.estadoVazio({
      titulo: filtro === 'Tudo' ? 'Ainda não há publicações' : `Nenhuma publicação em "${filtro}"`,
      texto: filtro === 'Tudo' ? 'Seja o primeiro a compartilhar uma dica ou uma experiência.' : 'Tente outra categoria ou publique a primeira.',
      mascote: 'arvore',
    }));
  }

  async function carregar(reiniciar) {
    const id = ++pedido;
    if (reiniciar) { cursor = null; limpar(feed).append(EB.carregando()); botaoMais.hidden = true; }
    const q = new URLSearchParams({ limite: '15' });
    if (grupoId) q.set('grupo', grupoId);
    if (seguidos) q.set('seguidos', '1');
    if (unica) q.set('publicacao', unica);
    else {
      if (filtro !== 'Tudo') q.set('tag', filtro);
      if (cursor) q.set('cursor', cursor);
    }
    const r = await EB.get(`/api/publicacoes?${q}`);
    if (id !== pedido) return;
    if (reiniciar) limpar(feed);
    if (!r.ok) {
      limpar(feed).append(EB.estadoVazio({ titulo: 'Não foi possível carregar', texto: r.data.mensagem, acao: { rotulo: 'Tentar novamente', aoClicar: () => carregar(true) } }));
      return;
    }
    if (!r.data.publicacoes.length && reiniciar) { desenharVazio(); return; }
    r.data.publicacoes.forEach((p) => feed.append(desenharPost(p)));
    cursor = r.data.proximoCursor;
    botaoMais.hidden = !cursor;
  }

  /* ---------- Diálogos ---------- */
  function abrirPublicar() {
    if (!exigirLogin()) return;
    const tags = ['Dica', 'Curiosidade', 'Ação', 'Experiência'].concat(EB.user.editor ? ['Novidade'] : []);
    const select = el('select', { id: 'pub-tag', name: 'tag' }, tags.map((t) => el('option', { value: t, text: t })));
    const texto = el('textarea', { id: 'pub-corpo', name: 'corpo', maxlength: 280, rows: 4, placeholder: 'Compartilhe sua experiência...', required: true });
    const contagem = el('span', { class: 'contagem', 'aria-live': 'off', text: '0 / 280' });
    const form = el('form', { class: 'formulario', novalidate: true },
      el('div', { class: 'campo' }, el('label', { for: 'pub-tag', text: 'Categoria' }), el('div', { class: 'entrada' }, select)),
      el('div', { class: 'campo' }, el('label', { for: 'pub-corpo', text: 'Conteúdo' }), el('div', { class: 'entrada' }, texto), contagem, el('span', { class: 'campo__erro', role: 'alert' })),
      el('div', { class: 'dialogo__acoes', 'data-acoes': '' },
        el('button', { class: 'botao botao--claro', type: 'button', on: { click: () => dialogo.close() } }, 'Cancelar'),
        el('button', { class: 'botao', type: 'submit' }, 'Publicar')));
    const dialogo = el('dialog', { aria: { labelledby: 'pub-titulo' } },
      el('div', { class: 'dialogo__cabeca' }, el('h3', { id: 'pub-titulo', text: 'Nova publicação' })),
      el('div', { class: 'dialogo__corpo' }, form));
    texto.addEventListener('input', () => {
      contagem.textContent = `${texto.value.length} / 280`;
      contagem.classList.toggle('contagem--limite', texto.value.length >= 270);
      EB.erroDoCampo(texto, '');
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const corpo = texto.value.trim();
      if (!corpo) { EB.erroDoCampo(texto, 'Escreva algo para publicar.'); texto.focus(); return; }
      const botao = qs('button[type="submit"]', form);
      EB.setBusy(botao, true, 'Publicando...');
      const r = await EB.post('/api/publicacoes', { tag: select.value, corpo, ...(grupoId ? { grupoId } : {}) });
      EB.setBusy(botao, false);
      if (!r.ok) { EB.erroDoFormulario(form, r.data.mensagem || 'Não foi possível publicar.'); return; }
      dialogo.close();
      EB.aplicarResposta(r.data);
      EB.toast('Publicado.', 'ok');
      if (unica) { window.location.href = 'comunidade.html'; return; }
      if (filtro !== 'Tudo' && filtro !== r.data.publicacao.tag) { filtro = 'Tudo'; desenharFiltros(); await carregar(true); return; }
      if (feed.querySelector('.vazio')) limpar(feed);
      await carregar(true);
    });
    dialogo.addEventListener('close', () => dialogo.remove());
    document.body.append(dialogo);
    dialogo.showModal();
    texto.focus();
  }

  async function abrirComentarios(post, botaoOrigem) {
    const lista = el('div', { class: 'comentarios', tabindex: '0', 'aria-label': 'Comentários', 'aria-live': 'polite' }, EB.carregando());
    const campo = el('input', { id: 'com-corpo', type: 'text', maxlength: 280, placeholder: 'Escreva um comentário...', 'aria-label': 'Escreva um comentário', autocomplete: 'off' });
    const rodape = EB.user
      ? el('form', { class: 'comentar', novalidate: true }, el('div', { class: 'entrada' }, campo),
        el('button', { class: 'botao', type: 'submit', 'aria-label': 'Enviar comentário' }, icone('enviar')))
      : el('p', { class: 'aviso' }, icone('info'), el('span', {}, el('a', { href: `${EB.pagina('login')}?voltar=${encodeURIComponent(`comunidade.html?publicacao=${post.id}`)}`, text: 'Entre' }), ' para comentar.'));
    const titulo = el('h3', { id: 'com-titulo', text: `Comentários (${post.comentarios})` });
    const dialogo = el('dialog', { aria: { labelledby: 'com-titulo' } },
      el('div', { class: 'dialogo__cabeca' }, titulo, el('button', { class: 'botao-icone', type: 'button', 'aria-label': 'Fechar', on: { click: () => dialogo.close() } }, icone('x'))),
      el('div', { class: 'dialogo__corpo' }, lista, rodape));
    const itemDe = (c) => el('div', { class: 'comentario' }, EB.avatar(c.autor),
      el('div', {}, el('strong', { text: c.autor.nome }), el('small', { text: EB.tempoRelativo(c.criadoEm) }), el('p', { text: c.corpo })));
    dialogo.addEventListener('close', () => { dialogo.remove(); botaoOrigem.focus(); });
    document.body.append(dialogo);
    dialogo.showModal();

    const r = await EB.get(`/api/publicacoes/${post.id}/comentarios`);
    limpar(lista);
    if (!r.ok) { lista.append(el('p', { text: r.data.mensagem || 'Não foi possível carregar os comentários.' })); }
    else if (!r.data.comentarios.length) lista.append(el('p', { class: 'campo__ajuda', text: 'Seja o primeiro a comentar!' }));
    else r.data.comentarios.forEach((c) => lista.append(itemDe(c)));

    if (EB.user) {
      rodape.addEventListener('submit', async (e) => {
        e.preventDefault();
        const corpo = campo.value.trim();
        if (!corpo) { campo.focus(); return; }
        const botao = qs('button', rodape);
        botao.disabled = true;
        const enviado = await EB.post(`/api/publicacoes/${post.id}/comentarios`, { corpo });
        botao.disabled = false;
        if (!enviado.ok) { EB.toast(enviado.data.mensagem || 'Não foi possível comentar.', 'erro'); return; }
        const vazio = qs('.campo__ajuda', lista);
        if (vazio) vazio.remove();
        lista.append(itemDe(enviado.data.comentario));
        lista.scrollTop = lista.scrollHeight;
        campo.value = '';
        post.comentarios += 1;
        titulo.textContent = `Comentários (${post.comentarios})`;
        botaoOrigem.lastChild.textContent = String(post.comentarios);
        botaoOrigem.setAttribute('aria-label', `Comentários: ${post.comentarios}`);
      });
    }
  }

  /* ---------- Início ---------- */
  qs('#btn-publicar').addEventListener('click', abrirPublicar);
  botaoMais.addEventListener('click', () => carregar(false));
  if (unica) { qs('#aviso-unica').hidden = false; qs('#filtros').hidden = true; }
  else desenharFiltros();
  carregar(true);
});
