/* Feed reutilizável: comunidade geral, página do grupo, perfil de uma pessoa e "Seguindo".
   O compositor é parte da página (sem diálogo) e sempre diz para onde a publicação vai e quem poderá vê-la. */
(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;
  const S = EB.social;
  const TAGS = ['Dica', 'Curiosidade', 'Ação', 'Experiência'];
  const FILTROS = ['Tudo', 'Dica', 'Novidade', 'Curiosidade', 'Ação', 'Experiência'];
  const slug = (tag) => tag.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  /* opcoes: { raiz, grupo (objeto do grupo), autorId, seguidos, publicacaoId, podePublicar,
               filtros (bool), vazio {titulo,texto,acao}, aoPublicar } */
  EB.criarFeed = function criarFeed(opcoes) {
    const { raiz } = opcoes;
    const grupo = opcoes.grupo || null;
    let filtro = 'Tudo';
    let cursor = null;
    let pedido = 0;
    const barra = el('div', { class: 'filtros', role: 'group', 'aria-label': 'Filtrar por categoria' });
    const lista = el('div', { id: 'feed', class: 'feed', 'aria-live': 'polite' });
    const mais = el('button', { class: 'botao botao--claro', type: 'button', hidden: true, on: { click: () => carregar(false) } }, 'Carregar mais publicações');
    const topo = el('div', { class: 'feed__topo' });
    limpar(raiz).append(topo, opcoes.filtros === false || opcoes.publicacaoId ? null : barra, lista, el('div', { class: 'feed__mais' }, mais));

    /* ---------- Compositor ---------- */
    function compositor() {
      limpar(topo);
      if (opcoes.publicacaoId || opcoes.podePublicar === false) return;
      if (!EB.user) {
        topo.append(el('div', { class: 'aviso' }, icone('info'), el('p', {}, el('a', { href: `${EB.pagina('login')}?voltar=${encodeURIComponent(`${location.pathname.split('/').pop()}${location.search}`)}`, text: 'Entre na sua conta' }), ' para publicar, curtir e comentar.')));
        return;
      }
      const destino = grupo ? `Grupo ${grupo.nome}` : 'Comunidade geral';
      const select = el('select', { id: 'pub-tag', name: 'tag', 'aria-label': 'Categoria da publicação' }, TAGS.concat(EB.user.editor ? ['Novidade'] : []).map((t) => el('option', { value: t, text: t })));
      const texto = el('textarea', { id: 'pub-corpo', name: 'corpo', maxlength: 280, rows: 3, placeholder: grupo ? `Compartilhe algo com o grupo ${grupo.nome}...` : 'Compartilhe uma dica ou experiência sustentável...' });
      const contagem = el('span', { class: 'contagem', 'aria-live': 'off', text: '0 / 280' });
      const erro = el('p', { class: 'campo__erro', role: 'alert' });
      const enviar = el('button', { class: 'botao', type: 'submit' }, grupo ? 'Publicar no grupo' : 'Publicar na comunidade');
      const form = el('form', { class: 'compositor', novalidate: true },
        el('p', { class: 'compositor__destino' }, icone(grupo ? 'folha' : 'balao'), el('span', {}, 'Publicando em ', el('strong', { text: destino }))),
        el('div', { class: 'campo' }, el('label', { for: 'pub-corpo', class: 'sr-only', text: 'Texto da publicação' }), el('div', { class: 'entrada' }, texto), erro),
        el('p', { class: 'campo__ajuda compositor__visibilidade' }, icone(grupo ? 'usuarios' : 'olho'), S.VISIBILIDADE[grupo ? 'grupo' : 'geral']),
        el('div', { class: 'compositor__rodape' }, select, contagem, enviar));
      texto.addEventListener('input', () => {
        contagem.textContent = `${texto.value.length} / 280`;
        contagem.classList.toggle('contagem--limite', texto.value.length >= 270);
        erro.textContent = '';
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const corpo = texto.value.trim();
        if (!corpo) { erro.textContent = 'Escreva algo para publicar.'; texto.focus(); return; }
        EB.setBusy(enviar, true, 'Publicando...');
        const r = await EB.post('/api/publicacoes', { tag: select.value, corpo, ...(grupo ? { grupoId: grupo.id } : {}) });
        EB.setBusy(enviar, false);
        if (!r.ok) { erro.textContent = r.data.mensagem || 'Não foi possível publicar.'; return; }
        EB.aplicarResposta(r.data);
        texto.value = ''; contagem.textContent = '0 / 280';
        EB.toast(grupo ? `Publicado no grupo ${grupo.nome}.` : 'Publicado na comunidade geral.', 'ok');
        if (opcoes.aoPublicar) opcoes.aoPublicar(r.data.publicacao);
        if (filtro !== 'Tudo' && filtro !== r.data.publicacao.tag) { filtro = 'Tudo'; desenharFiltros(); }
        carregar(true);
      });
      topo.append(form);
    }

    function desenharFiltros() {
      limpar(barra).append(...FILTROS.map((f) => el('button', { type: 'button', 'aria-pressed': String(f === filtro), on: { click: () => { filtro = f; desenharFiltros(); carregar(true); } } }, f)));
    }

    /* ---------- Publicação ---------- */
    function destinoDe(post) {
      return post.grupo
        ? el('a', { class: 'etiqueta etiqueta--grupo', href: S.linkGrupo(post.grupo.id), title: S.VISIBILIDADE.grupo }, icone('folha'), `Grupo ${post.grupo.nome}`)
        : el('span', { class: 'etiqueta etiqueta--neutra', title: S.VISIBILIDADE.geral }, icone('balao'), 'Comunidade geral');
    }

    async function curtir(post, botao) {
      if (!EB.user) { EB.pedirLogin(); return; }
      const queria = !post.curtiu;
      post.curtiu = queria; post.curtidas += queria ? 1 : -1; pintarCurtida(post, botao);
      const r = await (queria ? EB.put : EB.del)(`/api/publicacoes/${post.id}/curtida`);
      if (!r.ok) { post.curtiu = !queria; post.curtidas += queria ? -1 : 1; pintarCurtida(post, botao); EB.toast(r.data.mensagem || 'Não foi possível curtir agora.', 'erro'); return; }
      post.curtidas = r.data.curtidas; pintarCurtida(post, botao);
    }
    function pintarCurtida(post, botao) {
      botao.setAttribute('aria-pressed', String(post.curtiu));
      botao.setAttribute('aria-label', `${post.curtiu ? 'Descurtir' : 'Curtir'}. ${post.curtidas} curtidas`);
      botao.lastChild.textContent = String(post.curtidas);
    }

    async function compartilhar(post) {
      const u = new URL(location.href); u.search = `?publicacao=${post.id}`; u.hash = '';
      u.pathname = u.pathname.replace(/[^/]+$/, 'comunidade.html');
      const dados = { title: 'EcoBadge', text: post.corpo.slice(0, 100), url: u.toString() };
      try {
        if (navigator.share) { await navigator.share(dados); return; }
        await navigator.clipboard.writeText(dados.url);
        EB.toast('Link copiado.');
      } catch (e) { if (e && e.name !== 'AbortError') EB.toast('Não foi possível compartilhar agora.', 'erro'); }
    }

    async function excluir(post, no) {
      const moderando = !post.meu;
      const ok = await EB.confirmar({ titulo: 'Excluir publicação', texto: moderando ? 'Você está removendo uma publicação de outra pessoa como administração do grupo. A pessoa será avisada.' : 'Esta ação não pode ser desfeita.', rotuloOk: 'Excluir', perigo: true });
      if (!ok) return;
      const r = await EB.del(`/api/publicacoes/${post.id}`);
      if (!r.ok) { EB.toast(r.data.mensagem || 'Não foi possível excluir.', 'erro'); return; }
      no.remove(); EB.toast('Publicação excluída.');
      if (!lista.children.length) vazio();
    }

    function comentarios(post, botaoComentarios, area) {
      const itens = el('div', { class: 'comentarios', 'aria-live': 'polite' }, EB.carregando());
      const campo = el('input', { type: 'text', maxlength: 280, placeholder: 'Escreva um comentário...', 'aria-label': 'Escreva um comentário', autocomplete: 'off' });
      const rodape = EB.user
        ? el('form', { class: 'comentar', novalidate: true }, el('div', { class: 'entrada' }, campo), el('button', { class: 'botao', type: 'submit', 'aria-label': 'Enviar comentário' }, icone('enviar')))
        : el('p', { class: 'campo__ajuda' }, el('a', { href: `${EB.pagina('login')}?voltar=${encodeURIComponent(`comunidade.html?publicacao=${post.id}`)}`, text: 'Entre' }), ' para comentar.');
      const podeComentar = !post.grupo || post.souMembro;
      limpar(area).append(itens, EB.user && !podeComentar ? el('p', { class: 'campo__ajuda' }, 'Entre no grupo para comentar.') : rodape);
      const contar = () => { botaoComentarios.lastChild.textContent = String(post.comentarios); botaoComentarios.setAttribute('aria-label', `Comentários: ${post.comentarios}`); };
      const item = (c) => {
        const no = el('div', { class: 'comentario' }, EB.avatar(c.autor),
          el('div', {}, el('strong', {}, el('a', { href: S.linkPessoa(c.autor), text: c.autor.nome })), el('small', { text: EB.tempoRelativo(c.criadoEm) }), el('p', { text: c.corpo }),
            el('div', { class: 'comentario__acoes' },
              c.podeExcluir ? S.botao('Excluir', async () => {
                if (!(await EB.confirmar({ titulo: 'Excluir comentário', texto: 'Esta ação não pode ser desfeita.', rotuloOk: 'Excluir', perigo: true }))) return;
                const r = await EB.del(`/api/comentarios/${c.id}`);
                if (!r.ok) { S.erro(r); return; }
                no.remove(); post.comentarios = Math.max(0, post.comentarios - 1); contar();
              }, 'botao botao--link botao--pequeno') : null,
              EB.user && !c.meu ? S.botao('Denunciar', () => S.denunciar({ tipo: 'comentario', alvoId: c.id, titulo: 'Denunciar comentário', aoEnviar: () => { no.remove(); } }), 'botao botao--link botao--pequeno') : null)));
        return no;
      };
      EB.get(`/api/publicacoes/${post.id}/comentarios`).then((r) => {
        limpar(itens);
        if (!r.ok) { itens.append(el('p', { text: r.data.mensagem || 'Não foi possível carregar os comentários.' })); return; }
        if (!r.data.comentarios.length) itens.append(el('p', { class: 'campo__ajuda', text: 'Ainda não há comentários. Comece a conversa!' }));
        r.data.comentarios.forEach((c) => itens.append(item(c)));
      });
      if (EB.user && podeComentar) {
        rodape.addEventListener('submit', async (e) => {
          e.preventDefault();
          const corpo = campo.value.trim();
          if (!corpo) { campo.focus(); return; }
          const botao = qs('button', rodape); botao.disabled = true;
          const r = await EB.post(`/api/publicacoes/${post.id}/comentarios`, { corpo });
          botao.disabled = false;
          if (!r.ok) { EB.toast(r.data.mensagem || 'Não foi possível comentar.', 'erro'); return; }
          const vazio = qs('.campo__ajuda', itens); if (vazio) vazio.remove();
          itens.append(item(r.data.comentario)); campo.value = ''; post.comentarios += 1; contar();
        });
      }
    }

    function desenharPost(post) {
      post.souMembro = grupo ? Boolean(grupo.participa) : false;
      const botaoCurtir = el('button', { class: 'acao', type: 'button' }, icone('coracao'), String(post.curtidas));
      botaoCurtir.addEventListener('click', () => curtir(post, botaoCurtir));
      pintarCurtida(post, botaoCurtir);
      const area = el('div', { class: 'post__comentarios', hidden: true });
      const botaoCom = el('button', { class: 'acao', type: 'button', 'aria-expanded': 'false', 'aria-label': `Comentários: ${post.comentarios}` }, icone('balao'), String(post.comentarios));
      botaoCom.addEventListener('click', () => {
        const abrir = area.hidden;
        area.hidden = !abrir; botaoCom.setAttribute('aria-expanded', String(abrir));
        if (abrir) {
          if (post.grupo && !grupo && EB.user) {
            EB.get(`/api/grupos/${post.grupo.id}`).then((r) => { post.souMembro = Boolean(r.ok && r.data.grupo && r.data.grupo.participa); comentarios(post, botaoCom, area); });
          } else comentarios(post, botaoCom, area);
        }
      });
      const no = el('article', { class: `post${opcoes.publicacaoId ? ' post--destaque' : ''}`, id: `post-${post.id}` },
        EB.avatar(post.autor),
        el('header', { class: 'post__cabeca' },
          el('a', { class: 'post__autor', href: S.linkPessoa(post.autor), text: post.autor.nome }),
          el('time', { class: 'post__tempo', datetime: post.criadoEm, text: EB.tempoRelativo(post.criadoEm) }),
          el('span', { class: `etiqueta etiqueta--tag-${slug(post.tag)}`, text: post.tag })),
        el('div', { class: 'post__destino' }, destinoDe(post)),
        el('p', { class: 'post__corpo', text: post.corpo }),
        el('div', { class: 'post__acoes' }, botaoCurtir, botaoCom,
          el('button', { class: 'acao acao--fim', type: 'button', on: { click: () => compartilhar(post) } }, icone('compartilhar'), 'Compartilhar'),
          post.podeExcluir ? el('button', { class: 'acao', type: 'button', 'aria-label': 'Excluir publicação', on: { click: () => excluir(post, no) } }, icone('lixeira')) : null,
          EB.user && !post.meu ? S.menuMais([
            { rotulo: 'Denunciar publicação', acao: () => S.denunciar({ tipo: 'publicacao', alvoId: post.id, titulo: 'Denunciar publicação', aoEnviar: () => { no.remove(); if (!lista.children.length) vazio(); } }) },
            { rotulo: `Bloquear ${post.autor.nome}`, perigo: true, acao: () => S.bloquear(post.autor, () => carregar(true)) },
          ], 'Mais opções da publicação') : null),
        area);
      return no;
    }

    function vazio() {
      const v = opcoes.vazio || {};
      const padrao = {
        titulo: filtro === 'Tudo' ? 'Ainda não há publicações' : `Nenhuma publicação em "${filtro}"`,
        texto: filtro === 'Tudo' ? 'Seja a primeira pessoa a compartilhar uma dica ou uma experiência.' : 'Tente outra categoria ou publique a primeira.',
      };
      limpar(lista).append(EB.estadoVazio({ titulo: filtro === 'Tudo' && v.titulo ? v.titulo : padrao.titulo, texto: filtro === 'Tudo' && v.texto ? v.texto : padrao.texto, mascote: 'arvore',
        ...(filtro === 'Tudo' && v.acaoHref ? { acaoHref: v.acaoHref } : {}) }));
    }

    async function carregar(reiniciar) {
      const id = ++pedido;
      if (reiniciar) { cursor = null; limpar(lista).append(EB.carregando()); mais.hidden = true; }
      const q = new URLSearchParams({ limite: '15' });
      if (opcoes.publicacaoId) q.set('publicacao', opcoes.publicacaoId);
      else {
        if (grupo) q.set('grupo', grupo.id);
        if (opcoes.autorId) q.set('autor', opcoes.autorId);
        if (opcoes.seguidos) q.set('seguidos', '1');
        if (filtro !== 'Tudo') q.set('tag', filtro);
        if (cursor) q.set('cursor', cursor);
      }
      const r = await EB.get(`/api/publicacoes?${q}`);
      if (id !== pedido) return;
      if (reiniciar) limpar(lista);
      if (!r.ok) { limpar(lista).append(EB.estadoVazio({ titulo: 'Não foi possível carregar', texto: r.data.mensagem, acao: { rotulo: 'Tentar novamente', aoClicar: () => carregar(true) } })); return; }
      if (!r.data.publicacoes.length && reiniciar) { vazio(); return; }
      r.data.publicacoes.forEach((p) => lista.append(desenharPost(p)));
      cursor = r.data.proximoCursor; mais.hidden = !cursor;
    }

    compositor();
    desenharFiltros();
    carregar(true);
    return { recarregar: () => carregar(true) };
  };
})();
