/* Comunidade geral: publicações abertas a todos, com categorias, curtidas e comentários. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;
  const S = EB.social;
  S.montarNav('comunidade');
  const raiz = qs('#comunidade-raiz');
  const params = new URLSearchParams(location.search);
  const unica = /^\d{1,18}$/.test(params.get('publicacao') || '') ? params.get('publicacao') : null;
  let aba = params.get('aba') === 'seguindo' && EB.user ? 'seguindo' : 'todas';

  const resumo = el('dl', { class: 'mini-dados', hidden: true },
    el('div', {}, el('dd', { id: 'resumo-membros', text: '0' }), el('dt', { text: 'membros' })),
    el('div', {}, el('dd', { id: 'resumo-posts', text: '0' }), el('dt', { text: 'publicações hoje' })));
  const cabeca = S.cabecalho({ titulo: 'Comunidade geral', texto: 'Dicas, experiências e novidades sobre consumo e vida sustentável. Tudo o que é publicado aqui é aberto a qualquer pessoa.' });
  cabeca.firstChild.append(resumo);
  const abas = el('div', { class: 'filtros social-abas', role: 'group', 'aria-label': 'Quais publicações mostrar' });
  const ajuda = el('p', { class: 'campo__ajuda social-ajuda' });
  const feedRaiz = el('div');

  function desenharAbas() {
    limpar(abas).append(
      el('button', { type: 'button', 'aria-pressed': String(aba === 'todas'), on: { click: () => { aba = 'todas'; montar(); } } }, 'Todas as publicações'),
      el('button', { type: 'button', 'aria-pressed': String(aba === 'seguindo'), on: { click: () => { if (!EB.user) { EB.pedirLogin(); return; } aba = 'seguindo'; montar(); } } }, 'De quem eu sigo'));
    ajuda.textContent = aba === 'seguindo'
      ? 'Mostra as publicações da comunidade geral de quem você segue. Seguir não exige aprovação e é diferente de amizade.'
      : 'Publicações dos grupos aparecem dentro de cada grupo, não aqui.';
  }
  function montar() {
    desenharAbas();
    EB.criarFeed({
      raiz: feedRaiz, seguidos: aba === 'seguindo', publicacaoId: unica,
      vazio: aba === 'seguindo'
        ? { titulo: 'Nada por aqui ainda', texto: 'Você ainda não segue ninguém ou as pessoas que você segue não publicaram. Encontre pessoas para seguir.', acaoHref: { href: EB.pagina('pessoas'), rotulo: 'Encontrar pessoas' } }
        : { titulo: 'Ainda não há publicações', texto: 'Compartilhe a primeira dica ou experiência e inspire a comunidade.' },
      podePublicar: aba !== 'seguindo',
    });
  }

  limpar(raiz).append(cabeca);
  if (unica) {
    raiz.append(el('div', { class: 'aviso' }, icone('info'), el('p', {}, 'Mostrando uma publicação. ', el('a', { href: EB.pagina('comunidade'), text: 'Ver todas' }))), feedRaiz);
    EB.criarFeed({ raiz: feedRaiz, publicacaoId: unica });
  } else {
    raiz.append(abas, ajuda, feedRaiz);
    montar();
  }
  EB.get('/api/comunidade/resumo').then((r) => {
    if (!r.ok) return;
    qs('#resumo-membros').textContent = EB.numero(r.data.membros);
    qs('#resumo-posts').textContent = EB.numero(r.data.postsHoje);
    resumo.hidden = false;
  });
});
