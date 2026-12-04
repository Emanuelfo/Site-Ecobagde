/* Ranking de XP. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar } = EB;
  const raiz = qs('#ranking');

  async function carregar() {
    limpar(raiz).append(EB.carregando());
    const r = await EB.get('/api/ranking?limite=20');
    limpar(raiz);
    if (!r.ok) { raiz.append(EB.estadoVazio({ titulo: 'Não foi possível carregar o ranking', texto: r.data.mensagem, acao: { rotulo: 'Tentar novamente', aoClicar: carregar } })); return; }
    if (r.data.minhaPosicao) { qs('#posicao-valor').textContent = `${r.data.minhaPosicao}º`; qs('#minha-posicao').hidden = false; }
    if (!r.data.ranking.length) {
      raiz.append(EB.estadoVazio({ titulo: 'O ranking ainda está vazio', texto: 'Escaneie um produto ou responda ao quiz para abrir a disputa.', mascote: 'arvore', acaoHref: { href: EB.pagina('scanner'), rotulo: 'Abrir o scanner' } }));
      return;
    }
    if (!EB.user) raiz.append(el('p', { class: 'aviso aviso--discreto' }, EB.icone('info'), el('span', {}, el('a', { href: `${EB.pagina('login')}?voltar=ranking.html`, text: 'Entre' }), ' para entrar na disputa e ver sua posição.')));
    raiz.append(el('table', { class: 'tabela-ranking' },
      el('caption', { class: 'visualmente-oculto', text: 'Ranking por XP' }),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: 'Posição' }), el('th', { scope: 'col', text: 'Participante' }), el('th', { scope: 'col', class: 'col-nivel', text: 'Nível' }), el('th', { scope: 'col', class: 'num', text: 'XP' }))),
      el('tbody', {}, r.data.ranking.map((l) => el('tr', { class: l.voce ? 'voce' : false },
        el('td', { class: `pos pos--${l.posicao <= 3 ? l.posicao : 'n'}`, text: `${l.posicao}º` }),
        el('td', {}, el('span', { class: 'part' }, EB.avatar(l), el('span', { text: l.nome }), l.voce ? el('span', { class: 'etiqueta', text: 'Você' }) : null)),
        el('td', { class: 'col-nivel', text: `${l.nivel} · ${l.titulo}` }),
        el('td', { class: 'num', text: EB.numero(l.xp) }))))));
  }
  carregar();
});
