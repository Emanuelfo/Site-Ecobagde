/* Notificações internas: pedidos de amizade e respostas relevantes. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;
  const S = EB.social;
  S.montarNav('pessoas');
  const raiz = qs('#notificacoes-raiz');
  const lista = el('ul', { class: 'notificacoes', 'aria-live': 'polite' });
  const mais = el('button', { class: 'botao botao--claro', type: 'button', hidden: true }, 'Carregar notificações anteriores');
  const marcar = S.botao('Marcar todas como lidas', async () => {
    const r = await EB.post('/api/notificacoes/lidas', { todas: true });
    if (!r.ok) { S.erro(r); return; }
    EB.qsa('.notificacao--nova', lista).forEach((n) => n.classList.remove('notificacao--nova'));
    S.atualizarContadores();
  }, 'botao botao--claro');
  raiz.append(S.cabecalho({ titulo: 'Notificações', texto: 'Pedidos de amizade e respostas relevantes. Ficam só aqui no site, sem e-mail.', acao: marcar }),
    el('p', { class: 'campo__ajuda social-ajuda' }, icone('escudo'), 'Mostramos apenas avisos sobre você: pedidos de amizade, comentários nas suas publicações e mudanças nos seus grupos.'),
    lista, el('div', { class: 'feed__mais' }, mais));

  function item(n) {
    const d = S.descreverNotificacao(n);
    const acoes = el('div', { class: 'social-acoes' });
    const corpo = el('div', { class: 'notificacao__corpo' },
      el('p', {}, el('a', { href: d.href }, el('strong', { text: d.quem }), ` ${d.texto}`)), el('small', { text: EB.tempoRelativo(n.criadoEm) }), acoes);
    const li = el('li', { class: `notificacao${n.lida ? '' : ' notificacao--nova'}` }, n.ator ? EB.avatar(n.ator) : el('span', { class: 'avatar avatar--marrom', 'aria-hidden': 'true' }, icone('folha')), corpo);
    // O pedido pode ser respondido aqui mesmo, enquanto estiver pendente.
    if (n.tipo === 'amizade_pedido' && n.ator && n.amizade === 'recebido') {
      const p = { id: n.ator.id, nome: n.ator.nome, amizade: 'recebido', seguindo: false };
      const { estado, acoes: botoes } = S.acoesPessoa(p, { completo: false, aoMudar: () => { estado.hidden = false; } });
      acoes.append(botoes); corpo.insertBefore(estado, acoes);
    } else if (n.tipo === 'amizade_pedido' && n.amizade === 'amigos') corpo.insertBefore(el('span', { class: 'estado estado--amigos', text: 'Vocês são amigos' }), acoes);
    return li;
  }

  let cursor = null;
  async function carregar(reiniciar) {
    if (reiniciar) { limpar(lista).append(el('li', {}, EB.carregando())); }
    const r = await EB.get(`/api/notificacoes?limite=30${cursor && !reiniciar ? `&cursor=${cursor}` : ''}`);
    if (reiniciar) limpar(lista);
    if (!r.ok) { lista.append(el('li', {}, EB.estadoVazio({ titulo: 'Não foi possível carregar', texto: r.data.mensagem, acao: { rotulo: 'Tentar novamente', aoClicar: () => carregar(true) } }))); return; }
    if (!r.data.notificacoes.length && reiniciar) {
      marcar.hidden = true;
      lista.append(el('li', {}, EB.estadoVazio({ titulo: 'Nenhuma notificação por enquanto', texto: 'Quando alguém pedir sua amizade, comentar numa publicação sua ou mudar algo nos seus grupos, você vê aqui.', mascote: 'medalha', acaoHref: { href: EB.pagina('pessoas'), rotulo: 'Encontrar pessoas' } })));
      return;
    }
    const novas = r.data.notificacoes.filter((n) => !n.lida).map((n) => n.id);
    r.data.notificacoes.forEach((n) => lista.append(item(n)));
    cursor = r.data.proximoCursor; mais.hidden = !cursor;
    marcar.hidden = r.data.naoLidas === 0 && !qs('.notificacao--nova', lista);
    // Abrir a página conta como ler; os avisos continuam destacados até sair daqui.
    if (novas.length) EB.post('/api/notificacoes/lidas', { ids: novas }).then(() => S.atualizarContadores());
  }
  mais.addEventListener('click', () => carregar(false));
  carregar(true);
});
