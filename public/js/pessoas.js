/* Pessoas e amizades: descobrir, amigos, pedidos recebidos e enviados, seguindo e bloqueados. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;
  const S = EB.social;
  S.montarNav('pessoas');
  const raiz = qs('#pessoas-raiz');
  const ABAS = [
    { id: 'descobrir', rotulo: 'Descobrir', contador: null },
    { id: 'amigos', rotulo: 'Amigos', contador: 'amigos' },
    { id: 'recebidos', rotulo: 'Recebidos', contador: 'recebidos' },
    { id: 'enviados', rotulo: 'Enviados', contador: 'enviados' },
    { id: 'seguindo', rotulo: 'Seguindo', contador: 'seguindo' },
    { id: 'bloqueados', rotulo: 'Bloqueados', contador: null },
  ];
  const params = new URLSearchParams(location.search);
  let aba = ABAS.some((a) => a.id === params.get('aba')) ? params.get('aba') : 'descobrir';
  let termo = '';
  let versao = 0;

  const abasNo = el('div', { class: 'abas social-abas', role: 'tablist', 'aria-label': 'Suas conexões' });
  const busca = el('input', { type: 'search', id: 'pessoas-busca', maxlength: 40, placeholder: 'Primeiro nome da pessoa', autocomplete: 'off' });
  const form = el('form', { class: 'social-busca', role: 'search' },
    el('label', { for: 'pessoas-busca', text: 'Buscar pessoas pelo primeiro nome' }), el('div', { class: 'entrada' }, busca), el('button', { class: 'botao botao--claro', type: 'submit' }, 'Buscar'));
  const painel = el('div', { class: 'social-painel', role: 'tabpanel', 'aria-live': 'polite' });
  const lista = el('div', { class: 'social-lista' });
  const mais = el('button', { class: 'botao botao--claro', type: 'button', hidden: true }, 'Carregar mais pessoas');

  raiz.append(
    S.cabecalho({ titulo: 'Pessoas e amizades', texto: 'Encontre pessoas, envie pedidos de amizade e responda aos que chegaram.' }),
    el('details', { class: 'ajuda-social' }, el('summary', {}, icone('info'), 'Qual a diferença entre seguir e adicionar amizade?'),
      el('ul', {}, el('li', {}, el('strong', { text: 'Seguir ' }), 'é só acompanhar: as publicações da pessoa aparecem em "De quem eu sigo". Não precisa de aprovação e a pessoa não é avisada.'),
        el('li', {}, el('strong', { text: 'Adicionar amizade ' }), 'é uma conexão dos dois lados: a outra pessoa precisa aceitar. Só amigos aparecem na sua lista de amigos.'))),
    abasNo, painel);

  function desenharAbas() {
    const r = EB.resumoSocial || {};
    limpar(abasNo).append(...ABAS.map((a) => {
      const n = a.contador ? Number(r[a.contador] || 0) : null;
      return el('button', { type: 'button', role: 'tab', id: `aba-${a.id}`, 'aria-selected': String(a.id === aba), 'aria-controls': 'pessoas-painel', on: { click: () => trocar(a.id) } },
        a.rotulo, n ? el('b', { class: `contador${a.id === 'recebidos' ? ' contador--destaque' : ''}`, text: String(n) }) : null);
    }));
    painel.id = 'pessoas-painel';
    painel.setAttribute('aria-labelledby', `aba-${aba}`);
  }
  function trocar(nova) {
    aba = nova; termo = ''; busca.value = '';
    const u = new URL(location.href); u.searchParams.set('aba', aba); history.replaceState(null, '', u);
    desenharAbas(); carregar(true);
  }

  const VAZIOS = {
    descobrir: { titulo: 'Ninguém para mostrar agora', texto: 'Tente buscar pelo primeiro nome. Entrar em grupos também ajuda a encontrar gente com os mesmos interesses.', acaoHref: { href: EB.pagina('grupos'), rotulo: 'Explorar grupos' } },
    amigos: { titulo: 'Você ainda não tem amigos por aqui', texto: 'Procure pessoas em Descobrir e envie um pedido de amizade. Quando alguém aceitar, a pessoa aparece aqui.', acao: () => trocar('descobrir'), rotuloAcao: 'Descobrir pessoas' },
    recebidos: { titulo: 'Nenhum pedido recebido', texto: 'Quando alguém quiser ser seu amigo, o pedido aparece aqui e em Notificações.' },
    enviados: { titulo: 'Nenhum pedido enviado', texto: 'Pedidos que você enviou e que ainda não foram respondidos ficam aqui. Você pode cancelá-los quando quiser.', acao: () => trocar('descobrir'), rotuloAcao: 'Descobrir pessoas' },
    seguindo: { titulo: 'Você ainda não segue ninguém', texto: 'Siga pessoas para ver as publicações delas em "De quem eu sigo", sem precisar de aprovação.', acao: () => trocar('descobrir'), rotuloAcao: 'Descobrir pessoas' },
    bloqueados: { titulo: 'Nenhuma pessoa bloqueada', texto: 'Quem você bloquear fica aqui, e você pode desbloquear quando quiser.' },
  };
  const vazio = (id) => { const v = VAZIOS[id]; return EB.estadoVazio({ titulo: v.titulo, texto: v.texto, mascote: 'arvore', acao: v.acao ? { rotulo: v.rotuloAcao, aoClicar: v.acao } : undefined, acaoHref: v.acaoHref }); };

  async function carregar(reiniciar, deslocamento = 0) {
    const atual = ++versao;
    if (reiniciar) { limpar(painel); limpar(lista); lista.append(EB.carregando()); mais.hidden = true; }
    if (reiniciar) {
      painel.append(...(aba === 'bloqueados' ? [] : [form]), lista, el('div', { class: 'feed__mais' }, mais));
    }
    const r = aba === 'bloqueados' ? await EB.get('/api/me/bloqueios') : await EB.get(`/api/pessoas?filtro=${aba}&q=${encodeURIComponent(termo)}&deslocamento=${deslocamento}`);
    if (atual !== versao) return;
    if (reiniciar) limpar(lista);
    if (!r.ok) { lista.append(EB.estadoVazio({ titulo: 'Não foi possível carregar', texto: r.data.mensagem, acao: { rotulo: 'Tentar novamente', aoClicar: () => carregar(true) } })); return; }
    const itens = aba === 'bloqueados' ? r.data.bloqueios : r.data.pessoas;
    if (!itens.length && reiniciar) {
      lista.append(termo ? EB.estadoVazio({ titulo: `Ninguém encontrado para "${termo}"`, texto: 'Confira o primeiro nome ou limpe a busca.', mascote: 'arvore', acao: { rotulo: 'Limpar busca', aoClicar: () => { termo = ''; busca.value = ''; carregar(true); } } }) : vazio(aba));
      return;
    }
    itens.forEach((p) => lista.append(aba === 'bloqueados' ? cartaoBloqueado(p) : S.cartaoPessoa(p, { aoMudar: (acao, _p, cartao) => aoMudar(acao, cartao) })));
    mais.hidden = !r.data.proximo;
    mais.onclick = () => carregar(false, r.data.proximo);
  }

  // Quando o estado muda e a pessoa não pertence mais à aba atual, ela sai da lista.
  function aoMudar(acao, cartao) {
    desenharAbas();
    const sai = (aba === 'recebidos' && ['aceitou', 'recusou'].includes(acao)) || (aba === 'enviados' && acao === 'cancelou') || (aba === 'amigos' && acao === 'desfez')
      || (aba === 'seguindo' && acao === 'seguiu') || (aba === 'descobrir' && ['pediu'].includes(acao) && false) || acao === 'bloqueou';
    if (sai && cartao) { cartao.remove(); if (!lista.children.length) lista.append(vazio(aba)); }
  }

  function cartaoBloqueado(p) {
    const no = el('article', { class: 'social-cartao pessoa-cartao' }, el('div', { class: 'pessoa-cartao__id' }, EB.avatar(p, true), el('span', {}, el('strong', { text: p.nome }), el('small', { text: 'Bloqueada: vocês não se veem na comunidade' }))),
      S.botao('Desbloquear', async () => {
        const r = await EB.del(`/api/pessoas/${p.id}/bloqueio`);
        if (!r.ok) { S.erro(r); return; }
        no.remove(); EB.toast(`${p.nome} foi desbloqueada.`, 'ok'); if (!lista.children.length) lista.append(vazio('bloqueados'));
      }));
    return no;
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); termo = busca.value.trim().split(' ')[0] || ''; carregar(true); });
  document.addEventListener('eb:resumo', desenharAbas);
  desenharAbas();
  carregar(true);
});
