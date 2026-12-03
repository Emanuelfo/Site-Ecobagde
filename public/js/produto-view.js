/* Renderização do resultado de um produto no formato de rótulo. */
(function () {
  'use strict';
  const { el, icone } = EB;

  const ORIGEM_PONTUACAO = {
    ecoscore: 'Pontuação do Eco-Score, calculado pela Open Food Facts.',
    nutriscore: 'Estimativa a partir do Nutri-Score. Ela mede a qualidade nutricional, não o impacto ambiental.',
    'sem-dados': 'A base não tem dados ambientais deste produto. A pontuação 50 é uma estimativa neutra, não uma medição.',
    demonstracao: 'Produto de demonstração. Os valores são ilustrativos e não foram verificados.',
  };

  const tomImpacto = (impacto) => (impacto === 'Baixo' ? 'tom--ok' : impacto === 'Médio' ? 'tom--medio' : 'tom--alto');
  const tomNivel = (score) => (score >= 80 ? 'tom--ok' : score >= 50 ? 'tom--medio' : 'tom--alto');

  function secao(titulo, nomeIcone, ...filhos) {
    return el('section', { class: 'rotulo__secao' }, el('h2', {}, nomeIcone ? icone(nomeIcone) : null, titulo), ...filhos);
  }

  function linhaDado(rotulo, valor, classe) {
    return el('div', { class: 'dado' }, el('dt', { text: rotulo }), el('dd', { class: classe || false, text: valor }));
  }

  function mensagemDePontos(pontos, logado) {
    if (!logado) {
      return el('p', { class: 'rotulo__pontos rotulo__pontos--neutro' }, icone('info'),
        el('span', {}, 'Entre para ganhar pontos com seus scans. ', el('a', { href: EB.pagina('login') + '?voltar=scanner.html', text: 'Entrar' })));
    }
    if (!pontos) return null;
    if (pontos.motivo === 'demonstracao') return el('p', { class: 'rotulo__pontos rotulo__pontos--neutro' }, icone('frasco'), 'Produto de demonstração: não gera pontos.');
    if (pontos.motivo === 'ja-pontuou-hoje') return el('p', { class: 'rotulo__pontos rotulo__pontos--neutro' }, icone('relogio'), 'Você já pontuou com este produto hoje. Volte amanhã ou escaneie outro.');
    if (pontos.xp === 0) return el('p', { class: 'rotulo__pontos rotulo__pontos--neutro' }, icone('info'), 'Este produto não rendeu pontos, porque a pontuação ficou abaixo de 10.');
    return el('p', { class: 'rotulo__pontos' }, icone('plus'), `+${pontos.xp} XP e +${pontos.ecopontos} Ecopontos adicionados`);
  }

  function blocoReciclagem(r) {
    const itens = (lista, positivo) => el('ul', { class: 'lista-material' }, lista.map((texto) =>
      el('li', { class: positivo ? 'lista-material__sim' : 'lista-material__nao' }, icone(positivo ? 'reciclar' : 'cancelar'), texto)));
    return secao('Informações de reciclagem', 'reciclar',
      el('p', { class: `estado-reciclagem ${r.reciclavel ? 'estado-reciclagem--sim' : 'estado-reciclagem--parcial'}` },
        icone(r.reciclavel ? 'check' : 'alerta'), r.reciclavel ? 'Produto reciclável' : 'Reciclagem parcial ou especial'),
      r.partes.length ? el('div', {}, el('h3', { text: 'O que pode ser reciclado' }), itens(r.partes, true)) : null,
      r.naoReciclaveis.length ? el('div', {}, el('h3', { text: 'O que não pode ser reciclado' }), itens(r.naoReciclaveis, false)) : null,
      r.instrucao ? el('p', { class: 'nota-instrucao' }, icone('info'), r.instrucao) : null);
  }

  function blocoMotivos(motivos) {
    const grupo = (titulo, positivo) => {
      const lista = motivos.filter((m) => m.positivo === positivo);
      if (!lista.length) return null;
      return el('div', {}, el('h3', { class: positivo ? 'motivo-titulo--mais' : 'motivo-titulo--menos', text: titulo }),
        el('ul', { class: 'motivos' }, lista.map((m) => el('li', { class: positivo ? 'motivo motivo--mais' : 'motivo motivo--menos' },
          icone(m.icone), el('span', { text: m.texto }), icone(positivo ? 'plus' : 'x', 'motivo__sinal')))));
    };
    return secao('Por que essa pontuação?', 'lista',
      el('p', { class: 'campo__ajuda', text: 'Fatores que influenciaram a pontuação:' }),
      grupo('Pontos positivos', true), grupo('Pontos negativos', false),
      el('p', { class: 'campo__ajuda', text: 'A pontuação considera dados ambientais, embalagem e certificações informados na base.' }));
  }

  function blocoDetalhes(p) {
    const linhas = [];
    if (p.embalagem) linhas.push(['caixa', 'Embalagem', p.embalagem]);
    if (p.ingredientes) linhas.push(['lista', 'Ingredientes', p.ingredientes]);
    p.certificacoes.forEach((c) => linhas.push(['verificado', 'Certificação', c]));
    if (!linhas.length) return null;
    return secao('Detalhes do produto', 'caixa', el('dl', { class: 'detalhes' }, linhas.map(([ic, rotulo, valor]) =>
      el('div', { class: 'detalhes__linha' }, icone(ic), el('div', {}, el('dt', { text: rotulo }), el('dd', { text: valor }))))));
  }

  EB.renderProduto = function renderProduto(p, pontos, logado, acoes) {
    const demo = p.fonte === 'demonstracao';
    const imagem = p.imagem
      ? el('img', { class: 'rotulo__foto', src: p.imagem, alt: `Embalagem de ${p.nome}`, width: 112, height: 112, loading: 'lazy', referrerpolicy: 'no-referrer' })
      : el('span', { class: 'rotulo__foto rotulo__foto--vazia', aria: { hidden: 'true' } }, icone('caixa'));
    imagem.addEventListener('error', () => imagem.replaceWith(el('span', { class: 'rotulo__foto rotulo__foto--vazia', aria: { hidden: 'true' } }, icone('caixa'))));

    const resumo = el('div', { class: 'rotulo__resumo' },
      el('header', { class: 'rotulo__cabeca' }, imagem,
        el('div', {}, el('h1', { text: p.nome }), p.marca ? el('p', { class: 'rotulo__marca', text: p.marca }) : null,
          el('p', {}, el('span', { class: 'etiqueta', text: p.categoria }), demo ? ' ' : null, demo ? el('span', { class: 'etiqueta etiqueta--marrom', text: 'Demonstração' }) : null))),
      (p.quantidade || p.origem) ? el('dl', { class: 'dados dados--duplos' }, p.quantidade ? linhaDado('Quantidade', p.quantidade) : null, p.origem ? linhaDado('Origem', p.origem) : null) : null,
      el('div', { class: 'rotulo__nota' },
        el('span', { class: `selo selo--${p.nota.letra.toLowerCase()}`, role: 'img', 'aria-label': `Nota ${p.nota.letra}` }, p.nota.letra),
        el('div', {},
          el('h2', { text: 'Pontuação de sustentabilidade' }),
          el('p', { class: 'rotulo__descricao', text: `${p.nota.descricao}, ${p.ecoScore} de 100` }),
          el('div', { class: 'progresso', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': p.ecoScore, 'aria-label': 'Pontuação de sustentabilidade', estilo: { '--p': p.ecoScore / 100 } }, el('span')))),
      el('p', { class: 'rotulo__origem', text: ORIGEM_PONTUACAO[p.origemPontuacao] || '' }),
      mensagemDePontos(pontos, logado),
      el('div', { class: 'eco-fala' }, el('img', { src: EB.mascote(p.mensagemEco.mascote), alt: '', width: 72, height: 72 }),
        el('div', {}, el('strong', { text: 'Eco diz:' }), el('p', { text: p.mensagemEco.texto }))),
      el('div', { class: 'rotulo__acoes' },
        el('button', { class: 'botao', type: 'button', on: { click: acoes.outro } }, icone('scanner'), 'Escanear outro produto'),
        el('button', { class: 'botao botao--contorno', type: 'button', on: { click: acoes.inicio } }, 'Voltar ao início')));

    const detalhes = el('div', { class: 'rotulo__detalhes' },
      secao('Visão geral', 'lista', el('dl', { class: 'dados dados--triplos' },
        linhaDado('Tipo', p.tipo), linhaDado('Impacto', p.impacto, tomImpacto(p.impacto)), linhaDado('Nível', p.nivelSustentabilidade, tomNivel(p.ecoScore)))),
      blocoReciclagem(p.reciclagem),
      blocoMotivos(p.motivos),
      blocoDetalhes(p),
      el('p', { class: 'rotulo__fonte' }, demo
        ? 'Fonte: conjunto de demonstração do EcoBadge, sem verificação.'
        : ['Fonte: ', el('a', { href: `https://world.openfoodfacts.org/product/${encodeURIComponent(p.codigo)}`, target: '_blank', rel: 'noopener noreferrer', text: 'Open Food Facts' }), ', base colaborativa. Os dados podem estar incompletos.']));

    return el('article', { class: 'rotulo' }, resumo, detalhes);
  };
})();
