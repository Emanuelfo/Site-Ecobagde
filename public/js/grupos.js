/* Grupos de sustentabilidade: os que eu participo e os disponíveis para descobrir. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;
  const S = EB.social;
  S.montarNav('grupos');
  const raiz = qs('#grupos-raiz');
  const params = new URLSearchParams(location.search);
  let aba = params.get('aba') === 'meus' && EB.user ? 'meus' : (EB.user ? 'meus' : 'descobrir');
  if (params.get('aba') === 'descobrir') aba = 'descobrir';
  let tema = '';
  let termo = '';
  let versao = 0;

  const criar = el('a', { class: 'botao botao--grande', href: EB.pagina('grupo-novo') }, icone('plus'), 'Criar grupo');
  const abasNo = el('div', { class: 'abas social-abas', role: 'tablist', 'aria-label': 'Grupos' });
  const temas = el('div', { class: 'filtros', role: 'group', 'aria-label': 'Filtrar por tema' });
  const busca = el('input', { type: 'search', id: 'grupos-busca', maxlength: 80, placeholder: 'Nome ou assunto do grupo' });
  const form = el('form', { class: 'social-busca', role: 'search' }, el('label', { for: 'grupos-busca', text: 'Buscar grupos' }), el('div', { class: 'entrada' }, busca), el('button', { class: 'botao botao--claro', type: 'submit' }, 'Buscar'));
  const lista = el('div', { class: 'social-lista social-lista--grupos', 'aria-live': 'polite' });
  const mais = el('button', { class: 'botao botao--claro', type: 'button', hidden: true }, 'Carregar mais grupos');
  const painel = el('div', { role: 'tabpanel', id: 'grupos-painel' }, form, temas, lista, el('div', { class: 'feed__mais' }, mais));

  raiz.append(S.cabecalho({ titulo: 'Grupos de sustentabilidade', texto: 'Conversem sobre reciclagem, compostagem, hortas, consumo consciente e preservação ambiental.', acao: criar }),
    el('p', { class: 'campo__ajuda social-ajuda' }, icone('olho'), S.VISIBILIDADE.grupo), abasNo, painel);

  function desenharAbas() {
    limpar(abasNo).append(...[['meus', 'Meus grupos'], ['descobrir', 'Descobrir grupos']].map(([k, t]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(k === aba), 'aria-controls': 'grupos-painel',
      on: { click: () => { aba = k; const u = new URL(location.href); u.searchParams.set('aba', k); history.replaceState(null, '', u); desenharAbas(); carregar(true); } } }, t)));
    limpar(temas).append(el('button', { type: 'button', 'aria-pressed': String(tema === ''), on: { click: () => { tema = ''; desenharAbas(); carregar(true); } } }, 'Todos os temas'),
      ...Object.entries(S.TEMAS).map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(tema === k), on: { click: () => { tema = k; desenharAbas(); carregar(true); } } }, t.nome)));
  }

  function cartao(g) {
    const t = S.TEMAS[g.tema] || S.TEMAS.outros;
    const acoes = el('div', { class: 'social-acoes' });
    const no = el('article', { class: 'social-cartao grupo-cartao' }, S.capa(g),
      el('div', { class: 'grupo-cartao__texto' }, el('span', { class: 'etiqueta' }, icone(t.icone), t.nome),
        el('h2', {}, el('a', { href: S.linkGrupo(g.id), text: g.nome })),
        el('p', { text: g.descricao || 'Este grupo ainda não tem descrição.' }),
        el('small', { text: `${S.membros(g.membros)}${g.papel ? ` · ${S.ROTULO_PAPEL[g.papel] === 'Membro' ? 'Você participa' : `Você é ${g.papel === 'criador' ? 'criador(a)' : 'administrador(a)'}`}` : ''}` })), acoes);
    acoes.append(el('a', { class: 'botao botao--claro botao--pequeno', href: S.linkGrupo(g.id) }, 'Ver grupo'));
    if (!g.participa) acoes.append(S.botao('Entrar no grupo', async () => {
      if (!EB.user) { EB.pedirLogin(); return; }
      const r = await EB.put(`/api/grupos/${g.id}/membros`);
      if (!r.ok) { S.erro(r); return; }
      EB.toast(`Você entrou no grupo ${g.nome}.`, 'ok'); location.href = S.linkGrupo(g.id);
    }, 'botao botao--pequeno'));
    return no;
  }

  async function carregar(reiniciar, deslocamento = 0) {
    const atual = ++versao;
    if (reiniciar) { limpar(lista).append(EB.carregando()); mais.hidden = true; }
    if (aba === 'meus' && !EB.user) {
      limpar(lista).append(EB.estadoVazio({ titulo: 'Entre para ver seus grupos', texto: 'Com uma conta você participa de grupos, publica e comenta.', mascote: 'arvore', acaoHref: { href: `${EB.pagina('login')}?voltar=${encodeURIComponent('grupos.html')}`, rotulo: 'Entrar' } }));
      return;
    }
    const r = await EB.get(`/api/grupos?escopo=${aba}&q=${encodeURIComponent(termo)}&tema=${tema}&deslocamento=${deslocamento}`);
    if (atual !== versao) return;
    if (reiniciar) limpar(lista);
    if (!r.ok) { lista.append(EB.estadoVazio({ titulo: 'Não foi possível carregar', texto: r.data.mensagem, acao: { rotulo: 'Tentar novamente', aoClicar: () => carregar(true) } })); return; }
    if (!r.data.grupos.length && reiniciar) {
      const filtrando = termo || tema;
      lista.append(filtrando
        ? EB.estadoVazio({ titulo: 'Nenhum grupo encontrado', texto: 'Mude o tema ou a busca. Se o assunto ainda não existe, você pode criar o primeiro grupo.', mascote: 'arvore', acaoHref: { href: EB.pagina('grupo-novo'), rotulo: 'Criar grupo' } })
        : aba === 'meus'
          ? EB.estadoVazio({ titulo: 'Você ainda não participa de nenhum grupo', texto: 'Entre em um grupo para trocar ideias com quem se interessa pelo mesmo assunto, ou crie o seu.', mascote: 'arvore', acao: { rotulo: 'Descobrir grupos', aoClicar: () => { aba = 'descobrir'; desenharAbas(); carregar(true); } } })
          : EB.estadoVazio({ titulo: 'Você já participa de todos os grupos', texto: 'Quando surgirem novos grupos, eles aparecem aqui. Que tal criar o seu?', mascote: 'arvore', acaoHref: { href: EB.pagina('grupo-novo'), rotulo: 'Criar grupo' } }));
      return;
    }
    r.data.grupos.forEach((g) => lista.append(cartao(g)));
    mais.hidden = !r.data.proximo; mais.onclick = () => carregar(false, r.data.proximo);
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); termo = busca.value.trim(); carregar(true); });
  desenharAbas(); carregar(true);
});
