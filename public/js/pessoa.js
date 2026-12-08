/* Perfil público de uma pessoa: apresentação, publicações, grupos e ações de amizade. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;
  const S = EB.social;
  S.montarNav('pessoas');
  const raiz = qs('#pessoa-raiz');
  const id = new URLSearchParams(location.search).get('id') || '';
  const mesAno = (iso) => new Date(iso).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const voltar = el('a', { class: 'botao botao--link social-voltar', href: EB.pagina('pessoas') }, icone('voltar'), 'Voltar para Pessoas e amizades');

  function naoEncontrada(texto) {
    limpar(raiz).append(voltar, EB.estadoVazio({ titulo: 'Pessoa não encontrada', texto: texto || 'O perfil não existe ou não está disponível para você.', mascote: 'arvore', acaoHref: { href: EB.pagina('pessoas'), rotulo: 'Buscar pessoas' } }));
  }
  if (!/^[1-9]\d{0,17}$/.test(id)) { naoEncontrada(); return; }
  if (String(id) === String(EB.user.id)) { location.replace(`${EB.pagina('perfil')}#publicacoes`); return; }

  EB.get(`/api/pessoas/${id}/perfil`).then((r) => {
    if (!r.ok) { naoEncontrada(r.status === 404 ? '' : r.data.mensagem); return; }
    const p = r.data.pessoa;
    document.title = `${p.nome} | EcoBadge`;
    const { estado, acoes } = S.acoesPessoa(p, { aoMudar: (acao) => { if (acao === 'bloqueou') location.href = EB.pagina('pessoas'); } });
    const dados = el('dl', { class: 'perfil-dados' },
      el('div', {}, el('dd', { text: EB.numero(p.publicacoes) }), el('dt', { text: 'publicações' })),
      el('div', {}, el('dd', { text: EB.numero(p.seguidores) }), el('dt', { text: p.seguidores === 1 ? 'seguidor' : 'seguidores' })),
      el('div', {}, el('dd', { text: EB.numero(p.gruposEmComum) }), el('dt', { text: p.gruposEmComum === 1 ? 'grupo em comum' : 'grupos em comum' })));
    const cabeca = el('section', { class: 'perfil-publico', 'aria-labelledby': 'perfil-nome' },
      EB.avatar(p, true),
      el('div', { class: 'perfil-publico__texto' },
        el('h1', { id: 'perfil-nome', text: p.nome }),
        el('p', { class: 'perfil-publico__bio', text: p.bio || 'Esta pessoa ainda não escreveu uma apresentação.' }),
        el('p', { class: 'campo__ajuda', text: `Nível ${p.nivel.numero}: ${p.nivel.titulo} · Membro desde ${mesAno(p.membroDesde)}` }),
        dados),
      el('div', { class: 'perfil-publico__acoes' }, estado, acoes));
    const aviso = el('p', { class: 'campo__ajuda social-ajuda' }, icone('escudo'), S.VISIBILIDADE.perfil);
    const abas = el('div', { class: 'abas social-abas', role: 'tablist', 'aria-label': 'Seções do perfil' });
    const painel = el('div', { role: 'tabpanel', id: 'pessoa-painel' });
    let atual = 'publicacoes';
    function abasDesenhar() {
      limpar(abas).append(...[['publicacoes', 'Publicações'], ['grupos', `Grupos (${p.grupos.length})`]].map(([k, t]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(k === atual), on: { click: () => { atual = k; abasDesenhar(); mostrar(); } } }, t)));
    }
    function mostrar() {
      limpar(painel);
      if (atual === 'publicacoes') {
        const area = el('div'); painel.append(area);
        EB.criarFeed({ raiz: area, autorId: p.id, podePublicar: false, filtros: false, vazio: { titulo: 'Nenhuma publicação ainda', texto: `${p.nome} ainda não publicou na comunidade.` } });
      } else if (!p.grupos.length) {
        painel.append(EB.estadoVazio({ titulo: 'Nenhum grupo ainda', texto: `${p.nome} ainda não participa de grupos.`, mascote: 'arvore' }));
      } else {
        painel.append(el('div', { class: 'social-lista' }, p.grupos.map((g) => cartaoGrupoMini(g))));
      }
    }
    limpar(raiz).append(voltar, cabeca, aviso, abas, painel);
    abasDesenhar(); mostrar();
  });

  function cartaoGrupoMini(g) {
    return el('a', { class: 'grupo-mini', href: S.linkGrupo(g.id) }, S.capa(g, 'capa--mini'),
      el('span', {}, el('strong', { text: g.nome }), el('small', { text: `${S.TEMAS[g.tema].nome} · ${S.membros(g.membros)}` })));
  }
});
