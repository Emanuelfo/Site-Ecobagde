/* Dicas: guia de contêineres, hábitos filtráveis e curiosidades. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;

  // Cores da coleta seletiva (Resolução CONAMA nº 275/2001).
  const CONTEINERES = [
    { cor: 'azul', nome: 'Azul', material: 'Papel e papelão' },
    { cor: 'vermelho', nome: 'Vermelho', material: 'Plástico' },
    { cor: 'verde', nome: 'Verde', material: 'Vidro' },
    { cor: 'amarelo', nome: 'Amarelo', material: 'Metal' },
    { cor: 'marrom', nome: 'Marrom', material: 'Resíduos orgânicos' },
    { cor: 'cinza', nome: 'Cinza', material: 'Não reciclável ou misturado' },
    { cor: 'laranja', nome: 'Laranja', material: 'Resíduos perigosos, como pilhas e baterias' },
  ];

  const HABITOS = [
    { tema: 'Descarte', icone: 'reciclar', titulo: 'Esvazie e enxágue as embalagens', texto: 'Resíduos de comida e líquidos contaminam o material e podem impedir a reciclagem.' },
    { tema: 'Descarte', icone: 'alerta', titulo: 'Pilhas e baterias não vão para o lixo comum', texto: 'Leve a pontos de coleta específicos. Use a página de pontos de coleta para achar um perto de você.' },
    { tema: 'Descarte', icone: 'lixeira', titulo: 'Remova rótulos e tampas quando for possível', texto: 'Cada material segue um caminho de reciclagem diferente. Separar as partes ajuda.' },
    { tema: 'Consumo', icone: 'busca', titulo: 'Leia o rótulo antes de comprar', texto: 'Compare embalagens, certificações e origem. O scanner do EcoBadge ajuda nessa leitura.' },
    { tema: 'Consumo', icone: 'sacola', titulo: 'Leve sua própria sacola', texto: 'Uma ecobag reutilizada evita sacolas descartáveis a cada ida ao mercado.' },
    { tema: 'Consumo', icone: 'lista', titulo: 'Compre só o que vai usar', texto: 'Planejar as compras reduz o desperdício de alimentos e de embalagens.' },
    { tema: 'Casa', icone: 'folha', titulo: 'Separe o lixo orgânico', texto: 'Restos de frutas e legumes podem virar adubo por meio da compostagem.' },
    { tema: 'Casa', icone: 'gota', titulo: 'Feche a torneira enquanto escova os dentes', texto: 'Pequenos hábitos diários somam muita água economizada ao longo do ano.' },
    { tema: 'Casa', icone: 'sol', titulo: 'Aproveite a luz natural', texto: 'Abrir as cortinas durante o dia reduz o uso de lâmpadas e a conta de energia.' },
  ];

  const SABIA = [
    'Garrafas PET podem levar até 400 anos para se decompor, liberando microplásticos ao longo desse tempo.',
    'O vidro pode levar mais de 1 milhão de anos para se decompor completamente.',
    'A produção de 1 kg de carne bovina consome cerca de 15.000 litros de água em toda a cadeia produtiva.',
    'A pegada de carbono mede o total de gases de efeito estufa emitidos direta ou indiretamente.',
    'O CO₂ é o principal gás de efeito estufa gerado pelas atividades humanas, especialmente pela queima de combustíveis fósseis.',
    'A compostagem é a decomposição controlada de matéria orgânica que gera adubo natural.',
  ];

  qs('#conteineres').append(...CONTEINERES.map((c) => el('li', { class: `conteiner conteiner--${c.cor}` },
    el('span', { class: 'conteiner__cor', aria: { hidden: 'true' } }), el('div', {}, el('strong', { text: c.nome }), el('span', { text: c.material })))));

  const temas = ['Todas', ...new Set(HABITOS.map((h) => h.tema))];
  let tema = 'Todas';
  function desenharHabitos() {
    limpar(qs('#filtros-dicas')).append(...temas.map((t) => el('button', { type: 'button', 'aria-pressed': String(t === tema), on: { click: () => { tema = t; desenharHabitos(); } } }, t)));
    limpar(qs('#lista-dicas')).append(...HABITOS.filter((h) => tema === 'Todas' || h.tema === tema).map((h) =>
      el('li', { class: 'dica' }, icone(h.icone), el('div', {}, el('h3', { text: h.titulo }), el('p', { text: h.texto }), el('span', { class: 'etiqueta etiqueta--neutra', text: h.tema })))));
  }
  desenharHabitos();

  qs('#lista-sabia').append(...SABIA.map((t) => el('li', { class: 'dica' }, icone('dica'), el('p', { text: t }))));
});
