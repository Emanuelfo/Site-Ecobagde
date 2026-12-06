/* Pessoas, relações e grupos públicos da comunidade. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar } = EB;
  const painel = qs('#social-painel'), nav = qs('#social-nav'), faixa = qs('#grupo-atual');
  const params = new URLSearchParams(location.search);
  if (params.has('publicacao')) return;
  let aba = 'geral', filtro = 'todos', grupo = null, versao = 0;
  const login = () => { if (EB.user) return true; EB.pedirLogin(); return false; };
  const erro = r => EB.toast(r.data.mensagem || 'Não foi possível concluir. Tente novamente.', 'erro');
  const membros = n => `${n} ${n === 1 ? 'membro' : 'membros'}`;
  function botao(texto, acao, classe = 'botao botao--claro botao--pequeno') {
    const b = el('button', { type: 'button', class: classe, text: texto });
    b.addEventListener('click', async () => { b.disabled = true; try { await acao(); } finally { b.disabled = false; } });
    return b;
  }
  function dialogo(titulo, corpo) {
    const d = el('dialog', { 'aria-labelledby': 'social-titulo' },
      el('div', { class: 'dialogo__cabeca' }, el('h3', { id: 'social-titulo', text: titulo }), botao('Fechar', () => d.close())),
      el('div', { class: 'dialogo__corpo' }, corpo));
    d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); return d;
  }
  function navegar(nova) {
    if (['seguindo', 'pessoas'].includes(nova) && !login()) return;
    aba = nova; grupo = null; versao++;
    const url = new URL(location.href); url.searchParams.delete('grupo'); history.replaceState(null, '', url);
    desenharNav(); faixa.hidden = true;
    const lista = ['pessoas', 'grupos'].includes(aba);
    painel.hidden = !lista; qs('#linha-tempo').hidden = lista; qs('#btn-publicar').hidden = lista;
    if (lista) descobrir();
    else document.dispatchEvent(new CustomEvent('eb:espaco', { detail: { seguidos: aba === 'seguindo' } }));
  }
  function desenharNav() {
    limpar(nav).append(...[['geral', 'Comunidade geral'], ['seguindo', 'Seguindo'], ['pessoas', 'Pessoas e amizades'], ['grupos', 'Grupos']].map(([id, nome]) =>
      el('button', { type: 'button', text: nome, 'aria-pressed': String(aba === id), on: { click: () => navegar(id) } })));
  }
  async function alterarPessoa(p, caminho, metodo) {
    const r = await EB[metodo](`/api/pessoas/${p.id}/${caminho}`, metodo === 'post' ? {} : undefined);
    if (!r.ok) { erro(r); return false; }
    return true;
  }
  function cartaoPessoa(p, atualizar) {
    const acoes = el('div', { class: 'social-acoes' });
    const render = () => {
      limpar(acoes).append(botao(p.seguindo ? 'Deixar de seguir' : 'Seguir', async () => {
        if (await alterarPessoa(p, 'seguir', p.seguindo ? 'del' : 'put')) { p.seguindo = !p.seguindo; render(); }
      }));
      if (p.amizade === 'nenhuma') acoes.append(botao('Adicionar amizade', async () => {
        if (await alterarPessoa(p, 'amizade', 'post')) { p.amizade = 'enviado'; render(); }
      }));
      if (p.amizade === 'recebido') acoes.append(botao('Aceitar amizade', async () => {
        if (await alterarPessoa(p, 'amizade', 'put')) { p.amizade = 'amigos'; render(); }
      }));
      if (p.amizade !== 'nenhuma') acoes.append(botao(({ enviado: 'Cancelar pedido', recebido: 'Recusar pedido', amigos: 'Desfazer amizade' })[p.amizade], async () => {
        if (p.amizade === 'amigos' && !(await EB.confirmar({ titulo: 'Desfazer amizade', texto: `Deseja desfazer a amizade com ${p.nome}?`, rotuloOk: 'Desfazer' }))) return;
        if (await alterarPessoa(p, 'amizade', 'del')) { p.amizade = 'nenhuma'; render(); }
      }));
      estado.textContent = ({ nenhuma: '', enviado: 'Pedido enviado', recebido: 'Quer ser seu amigo', amigos: 'Vocês são amigos' })[p.amizade];
      if (atualizar) atualizar();
    };
    const estado = el('p', { class: 'campo__ajuda', role: 'status' });
    render();
    return el('article', { class: 'social-cartao pessoa-cartao' }, EB.avatar(p), el('h3', { text: p.nome }), estado, acoes);
  }
  document.addEventListener('eb:pessoa', async e => {
    if (!login()) return;
    if (String(e.detail.id) === String(EB.user.id)) { location.href = EB.pagina('perfil'); return; }
    const r = await EB.get(`/api/pessoas/${e.detail.id}`);
    if (!r.ok) { erro(r); return; }
    const p = r.data.pessoas.find(p => p.id === e.detail.id);
    if (p) dialogo('Pessoa da comunidade', cartaoPessoa(p));
    else EB.toast('Pessoa não encontrada na busca. Procure em Pessoas e amizades.');
  });
  async function abrirGrupo(g) {
    versao++; grupo = g; aba = 'grupos'; desenharNav(); painel.hidden = true; qs('#linha-tempo').hidden = false;
    const url = new URL(location.href); url.searchParams.set('grupo', g.id); history.replaceState(null, '', url);
    desenharGrupo();
    document.dispatchEvent(new CustomEvent('eb:espaco', { detail: { grupoId: g.id } }));
  }
  function desenharGrupo() {
    const g = grupo;
    faixa.hidden = false; qs('#btn-publicar').hidden = !g.participa;
    limpar(faixa).append(el('div', {}, el('span', { class: 'etiqueta', text: 'Grupo público' }), el('h2', { text: g.nome }), el('p', { text: g.descricao }), el('small', { text: `${membros(g.membros)} · ${g.participa ? 'Você participa deste grupo.' : 'Entre para publicar e comentar.'}` })),
      el('div', { class: 'social-acoes' }, botao('Voltar aos grupos', () => navegar('grupos')),
        !g.meu ? botao(g.participa ? 'Sair do grupo' : 'Entrar no grupo', async () => {
          if (!login()) return;
          const r = await EB[g.participa ? 'del' : 'put'](`/api/grupos/${g.id}/membros`);
          if (!r.ok) { erro(r); return; }
          g.participa = !g.participa; g.membros += g.participa ? 1 : -1; desenharGrupo();
        }) : botao('Excluir grupo', async () => {
          if (!(await EB.confirmar({ titulo: 'Excluir grupo', texto: 'O grupo e suas publicações serão excluídos. Deseja continuar?', rotuloOk: 'Excluir', perigo: true }))) return;
          const r = await EB.del(`/api/grupos/${g.id}`); if (r.ok) navegar('grupos'); else erro(r);
        })));
  }
  function criarGrupo() {
    if (!login()) return;
    const nome = el('input', { id: 'grupo-nome', minlength: 3, maxlength: 80, required: true });
    const descricao = el('textarea', { id: 'grupo-descricao', maxlength: 500, rows: 4 });
    const aviso = el('p', { role: 'alert', class: 'campo__erro' });
    const salvar = el('button', { type: 'submit', class: 'botao', text: 'Criar grupo' });
    const form = el('form', { class: 'formulario' }, el('p', { text: 'Crie um espaço para conversar sobre um assunto. O nome, a descrição e as publicações serão públicos.' }),
      el('div', { class: 'campo' }, el('label', { for: 'grupo-nome', text: 'Nome do grupo' }), el('div', { class: 'entrada' }, nome)),
      el('div', { class: 'campo' }, el('label', { for: 'grupo-descricao', text: 'Sobre qual assunto vocês vão conversar?' }), el('div', { class: 'entrada' }, descricao)), aviso, salvar);
    const d = dialogo('Criar grupo', form);
    form.addEventListener('submit', async e => {
      e.preventDefault(); salvar.disabled = true;
      const r = await EB.post('/api/grupos', { nome: nome.value, descricao: descricao.value }); salvar.disabled = false;
      if (!r.ok) { aviso.textContent = r.data.mensagem; return; }
      d.close(); abrirGrupo({ ...r.data.grupo, meu: true, participa: true, membros: 1 });
    });
  }
  function descobrir() {
    const pessoas = aba === 'pessoas', atual = ++versao;
    const busca = el('input', { type: 'search', id: 'social-busca', maxlength: 80, placeholder: pessoas ? 'Buscar pessoas pelo nome' : 'Buscar grupos pelo assunto' });
    const lista = el('div', { class: 'social-lista', 'aria-live': 'polite' });
    let buscaVersao = 0;
    async function carregar() {
      const pedido = ++buscaVersao;
      limpar(lista).append(EB.carregando());
      const r = await EB.get(pessoas ? `/api/pessoas?q=${encodeURIComponent(busca.value)}&filtro=${filtro}` : `/api/grupos?q=${encodeURIComponent(busca.value)}`);
      if (atual !== versao || pedido !== buscaVersao) return;
      limpar(lista);
      if (!r.ok) { lista.append(el('p', { role: 'alert', text: r.data.mensagem || 'Não foi possível carregar.' }), botao('Tentar novamente', carregar)); return; }
      const itens = pessoas ? r.data.pessoas : r.data.grupos;
      if (!itens.length) lista.append(el('p', { class: 'campo__ajuda', text: pessoas ? 'Nenhuma pessoa encontrada neste filtro.' : 'Nenhum grupo encontrado. Crie o primeiro sobre esse assunto!' }));
      itens.forEach(p => lista.append(pessoas ? cartaoPessoa(p) : el('article', { class: 'social-cartao' },
        el('span', { class: 'etiqueta', text: 'Grupo público' }), el('h3', { text: p.nome }), el('p', { text: p.descricao }), el('small', { text: `${membros(p.membros)}${p.participa ? ' · Você participa' : ''}` }), botao('Ver grupo', () => abrirGrupo(p)))));
    }
    const form = el('form', { class: 'social-busca' }, el('label', { for: 'social-busca', text: pessoas ? 'Encontrar pessoas' : 'Encontrar grupos' }), el('div', { class: 'entrada' }, busca), el('button', { class: 'botao botao--claro', type: 'submit', text: 'Buscar' }));
    form.addEventListener('submit', e => { e.preventDefault(); carregar(); });
    limpar(painel).append(el('h2', { text: pessoas ? 'Pessoas e amizades' : 'Grupos por assunto' }), form);
    if (pessoas) {
      const filtros = el('div', { class: 'filtros', role: 'group', 'aria-label': 'Filtrar pessoas' });
      function desenhar() {
        limpar(filtros).append(...[['todos', 'Descobrir'], ['seguindo', 'Quem sigo'], ['amigos', 'Amigos'], ['pedidos', 'Pedidos recebidos']].map(([id, nome]) => el('button', { type: 'button', text: nome, 'aria-pressed': String(id === filtro), on: { click: () => { filtro = id; desenhar(); carregar(); } } })));
      }
      desenhar(); painel.append(filtros);
    } else painel.append(botao('Criar grupo', criarGrupo, 'botao'));
    painel.append(el('p', { class: 'campo__ajuda', text: 'Mostrando até 50 resultados. Use a busca para encontrar mais.' }), lista); carregar();
  }
  desenharNav();
  if (/^[1-9]\d{0,17}$/.test(params.get('grupo') || '')) {
    EB.get(`/api/grupos/${params.get('grupo')}`).then(r => {
      if (r.ok && r.data.grupos.length) abrirGrupo(r.data.grupos[0]);
      else { navegar('grupos'); EB.toast('Grupo não encontrado.', 'erro'); }
    });
  }
});
