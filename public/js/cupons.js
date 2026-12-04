/* Cupons: saldo de Ecopontos, resgate e histórico. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;
  const raiz = qs('#lista-cupons');
  let cupons = [];
  const resgatesPendentes = new Map();

  function mostrarSaldo() {
    const saldo = qs('#saldo');
    saldo.hidden = !EB.user;
    if (EB.user) qs('#saldo-valor').textContent = EB.numero(EB.user.ecopontos);
  }
  document.addEventListener('eb:usuario', () => { mostrarSaldo(); desenhar(); });

  function mostrarCodigo(resultado) {
    const dialogo = el('dialog', { aria: { labelledby: 'cod-titulo' } },
      el('div', { class: 'dialogo__cabeca' }, el('h3', { id: 'cod-titulo', text: 'Cupom resgatado' })),
      el('div', { class: 'dialogo__corpo' },
        el('p', { text: `${resultado.cupom.titulo}, ${resultado.cupom.parceiro}.` }),
        el('p', { class: 'codigo-cupom', text: resultado.codigo }),
        el('p', { class: 'campo__ajuda', text: 'Código de demonstração: não gera desconto real.' })),
      el('div', { class: 'dialogo__acoes' },
        el('button', { class: 'botao botao--claro', type: 'button', on: { click: async () => { try { await navigator.clipboard.writeText(resultado.codigo); EB.toast('Código copiado.'); } catch (_) { EB.toast('Não foi possível copiar.', 'erro'); } } } }, icone('copiar'), 'Copiar'),
        el('button', { class: 'botao', type: 'button', on: { click: () => dialogo.close() } }, 'Fechar')));
    dialogo.addEventListener('close', () => dialogo.remove());
    document.body.append(dialogo);
    dialogo.showModal();
  }

  async function resgatar(c, botao) {
    const ok = await EB.confirmar({ titulo: 'Resgatar cupom', texto: `Trocar ${c.custo} Ecopontos por "${c.titulo}"?`, rotuloOk: 'Resgatar' });
    if (!ok) return;
    EB.setBusy(botao, true, 'Resgatando...');
    if (!resgatesPendentes.has(c.id)) resgatesPendentes.set(c.id, crypto.randomUUID());
    const r = await EB.post(`/api/cupons/${c.id}/resgatar`, { requisicaoId: resgatesPendentes.get(c.id) });
    EB.setBusy(botao, false);
    if (!r.ok) {
      // Em falha de rede/servidor, uma nova tentativa reutiliza o identificador.
      if (r.status >= 400 && r.status < 500) resgatesPendentes.delete(c.id);
      EB.toast(r.data.mensagem || 'Não foi possível resgatar.', 'erro'); return;
    }
    resgatesPendentes.delete(c.id);
    EB.aplicarResposta(r.data);
    mostrarCodigo(r.data);
    carregarMeus();
  }

  function linha(c) {
    const saldo = EB.user ? EB.user.ecopontos : 0;
    let acao;
    if (c.expirado) acao = el('span', { class: 'etiqueta etiqueta--alerta', text: 'Expirado' });
    else if (!EB.user) acao = el('a', { class: 'botao botao--pequeno botao--claro', href: `${EB.pagina('login')}?voltar=cupons.html`, text: 'Entrar para resgatar' });
    else if (saldo < c.custo) acao = el('span', { class: 'falta', text: `Faltam ${EB.numero(c.custo - saldo)} pts` });
    else acao = el('button', { class: 'botao botao--pequeno', type: 'button', on: { click: (e) => resgatar(c, e.currentTarget) } }, 'Resgatar');
    return el('li', { class: `cupom${c.expirado ? ' cupom--expirado' : ''}` },
      el('span', { class: `cupom__icone cupom__icone--${c.cor}` }, icone(c.icone)),
      el('div', { class: 'cupom__texto' }, el('h3', { text: c.titulo }), el('p', { text: c.parceiro }), el('small', { text: `Válido até ${EB.dataCurta(c.validade)}` })),
      el('div', { class: 'cupom__lado' }, el('strong', { class: 'cupom__custo', text: `${EB.numero(c.custo)} pts` }), acao));
  }

  function desenhar() {
    limpar(raiz).append(el('div', { class: 'secao__titulo' }, el('h2', { text: 'Disponíveis' }), el('span', { text: `${cupons.length} cupons` })), el('ul', { class: 'linhas' }, cupons.map(linha)));
  }

  async function carregarMeus() {
    if (!EB.user) return;
    const r = await EB.get('/api/me/cupons');
    if (!r.ok) return;
    qs('#meus-cupons').hidden = !r.data.resgates.length;
    limpar(qs('#lista-meus')).append(...r.data.resgates.map((g) => el('li', { class: 'cupom' },
      el('span', { class: `cupom__icone cupom__icone--${g.cupom.cor}` }, icone(g.cupom.icone)),
      el('div', { class: 'cupom__texto' }, el('h3', { text: g.cupom.titulo }), el('p', { text: g.cupom.parceiro }), el('small', { text: `Resgatado ${EB.tempoRelativo(g.resgatadoEm)}` })),
      el('div', { class: 'cupom__lado' }, el('code', { class: 'cupom__codigo', text: g.codigo })))));
  }

  (async function iniciar() {
    mostrarSaldo();
    raiz.append(EB.carregando());
    const r = await EB.get('/api/cupons');
    if (!r.ok) { limpar(raiz).append(EB.estadoVazio({ titulo: 'Não foi possível carregar', texto: r.data.mensagem, acao: { rotulo: 'Tentar novamente', aoClicar: iniciar } })); return; }
    cupons = r.data.cupons;
    desenhar();
    carregarMeus();
  })();
});
