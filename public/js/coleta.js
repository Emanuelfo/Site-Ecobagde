/* Pontos de coleta: busca de locais de reciclagem no OpenStreetMap (Overpass e Nominatim). */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;

  const OVERPASS = 'https://overpass-api.de/api/interpreter';
  const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
  const MATERIAIS = [
    { id: '', rotulo: 'Todos os materiais' },
    { id: 'glass', rotulo: 'Vidro', tags: ['recycling:glass', 'recycling:glass_bottles'] },
    { id: 'paper', rotulo: 'Papel', tags: ['recycling:paper', 'recycling:cardboard'] },
    { id: 'plastic', rotulo: 'Plástico', tags: ['recycling:plastic', 'recycling:plastic_bottles'] },
    { id: 'metal', rotulo: 'Metal', tags: ['recycling:metal', 'recycling:cans', 'recycling:scrap_metal'] },
    { id: 'batteries', rotulo: 'Pilhas e baterias', tags: ['recycling:batteries'] },
    { id: 'electronics', rotulo: 'Eletrônicos', tags: ['recycling:electrical_appliances', 'recycling:small_appliances', 'recycling:electronics'] },
    { id: 'clothes', rotulo: 'Roupas', tags: ['recycling:clothes', 'recycling:shoes'] },
  ];
  const ROTULOS = {
    'recycling:glass': 'Vidro', 'recycling:glass_bottles': 'Vidro', 'recycling:paper': 'Papel', 'recycling:cardboard': 'Papelão',
    'recycling:plastic': 'Plástico', 'recycling:plastic_bottles': 'Plástico', 'recycling:metal': 'Metal', 'recycling:cans': 'Latas',
    'recycling:scrap_metal': 'Sucata', 'recycling:batteries': 'Pilhas e baterias', 'recycling:electrical_appliances': 'Eletrônicos',
    'recycling:small_appliances': 'Eletrônicos', 'recycling:electronics': 'Eletrônicos', 'recycling:clothes': 'Roupas', 'recycling:shoes': 'Calçados',
    'recycling:green_waste': 'Resíduos verdes', 'recycling:organic': 'Orgânicos', 'recycling:waste': 'Resíduos gerais',
  };

  const resultado = qs('#resultado-coleta');
  const selectMaterial = qs('#material');
  const campoLocal = qs('#local');
  let centro = null;
  let raio = 5;

  MATERIAIS.forEach((m) => selectMaterial.append(el('option', { value: m.id, text: m.rotulo })));

  const distanciaKm = (a, b) => {
    const rad = (g) => (g * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat);
    const dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  };

  function mensagem(titulo, texto, acao) {
    limpar(resultado).append(EB.estadoVazio({ titulo, texto, mascote: 'arvore', acao }));
  }

  async function buscarPontos() {
    limpar(resultado).append(EB.carregando('Buscando pontos de coleta...'));
    const material = MATERIAIS.find((m) => m.id === selectMaterial.value);
    const filtro = material && material.tags ? material.tags.map((t) => `["${t}"="yes"]`) : [''];
    const consultas = filtro.flatMap((f) => ['node', 'way'].map((tipo) => `${tipo}["amenity"="recycling"]${f}(around:${raio * 1000},${centro.lat},${centro.lon});`));
    const q = `[out:json][timeout:20];(${consultas.join('')});out center tags 100;`;
    let dados;
    try {
      const r = await fetch(OVERPASS, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(q)}`, signal: AbortSignal.timeout(25000) });
      if (!r.ok) throw new Error(String(r.status));
      dados = await r.json();
    } catch (_) {
      mensagem('Não foi possível buscar agora', 'O serviço de mapas não respondeu. Verifique sua internet e tente de novo.', { rotulo: 'Tentar novamente', aoClicar: buscarPontos });
      return;
    }
    const vistos = new Set();
    const pontos = (Array.isArray(dados?.elements) ? dados.elements.slice(0, 200) : []).filter((e) => e && typeof e === 'object').map((e) => {
      const lat = e.lat ?? (e.center && e.center.lat);
      const lon = e.lon ?? (e.center && e.center.lon);
      return { id: `${e.type}${e.id}`, lat, lon, tags: e.tags || {} };
    }).filter((p) => Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180 && !vistos.has(p.id) && vistos.add(p.id))
      .map((p) => ({ ...p, km: distanciaKm(centro, p) })).sort((a, b) => a.km - b.km).slice(0, 30);

    if (!pontos.length) {
      mensagem('Nenhum ponto encontrado', `Não há pontos mapeados em ${raio} km${material && material.id ? ` para ${material.rotulo.toLowerCase()}` : ''}. O OpenStreetMap pode estar incompleto nesta região.`,
        raio < 20 ? { rotulo: 'Ampliar para 20 km', aoClicar: () => { raio = 20; buscarPontos(); } } : null);
      return;
    }
    limpar(resultado).append(
      el('div', { class: 'secao__titulo' }, el('h2', { text: `${pontos.length} ${pontos.length === 1 ? 'ponto' : 'pontos'} em até ${raio} km` })),
      el('ul', { class: 'pontos' }, pontos.map(desenharPonto)));
  }

  function desenharPonto(p) {
    const t = p.tags;
    const nome = t.name || t.operator || (t.recycling_type === 'centre' ? 'Centro de reciclagem' : 'Ponto de coleta');
    const materiais = [...new Set(Object.keys(ROTULOS).filter((k) => t[k] === 'yes').map((k) => ROTULOS[k]))];
    const endereco = [t['addr:street'], t['addr:housenumber'], t['addr:suburb']].filter(Boolean).join(', ');
    const mapa = `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=18/${p.lat}/${p.lon}`;
    return el('li', { class: 'ponto' },
      el('span', { class: 'ponto__km' }, el('strong', { text: p.km < 1 ? `${Math.round(p.km * 1000)} m` : `${p.km.toFixed(1).replace('.', ',')} km` })),
      el('div', { class: 'ponto__texto' },
        el('h3', { text: nome }),
        endereco ? el('p', { text: endereco }) : null,
        t.opening_hours ? el('p', { class: 'ponto__horario' }, icone('relogio'), t.opening_hours) : null,
        materiais.length ? el('p', {}, materiais.map((m) => el('span', { class: 'etiqueta', text: m }))) : el('p', { class: 'campo__ajuda', text: 'Materiais não informados no mapa.' })),
      el('a', { class: 'botao botao--claro botao--pequeno', href: mapa, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir no mapa', icone('externo')));
  }

  async function geocodificar(texto) {
    const q = new URLSearchParams({ format: 'jsonv2', limit: '1', countrycodes: 'br', 'accept-language': 'pt-BR', q: texto });
    const r = await fetch(`${NOMINATIM}?${q}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(String(r.status));
    const lista = await r.json();
    if (!Array.isArray(lista) || !lista[0]) return null;
    const lat = Number(lista[0].lat); const lon = Number(lista[0].lon);
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) return null;
    return { lat, lon };
  }

  qs('#form-busca').addEventListener('submit', async (e) => {
    e.preventDefault();
    const texto = campoLocal.value.trim();
    if (texto.length < 3) { EB.erroDoCampo(campoLocal, 'Digite ao menos 3 letras ou use sua localização.'); campoLocal.focus(); return; }
    EB.erroDoCampo(campoLocal, '');
    limpar(resultado).append(EB.carregando('Localizando...'));
    try {
      const ponto = await geocodificar(texto);
      if (!ponto) { mensagem('Local não encontrado', 'Tente incluir a cidade, por exemplo: "Maracanã, Rio de Janeiro".'); return; }
      centro = ponto; raio = 5;
      buscarPontos();
    } catch (_) {
      mensagem('Não foi possível localizar', 'O serviço de endereços não respondeu. Tente de novo em instantes.', { rotulo: 'Tentar novamente', aoClicar: () => qs('#form-busca').requestSubmit() });
    }
  });
  campoLocal.addEventListener('input', () => EB.erroDoCampo(campoLocal, ''));
  selectMaterial.addEventListener('change', () => { if (centro) { raio = 5; buscarPontos(); } });

  qs('#btn-local').addEventListener('click', () => {
    if (!navigator.geolocation) { EB.toast('Este navegador não oferece localização.', 'erro'); return; }
    limpar(resultado).append(EB.carregando('Obtendo sua localização...'));
    navigator.geolocation.getCurrentPosition(
      (pos) => { centro = { lat: pos.coords.latitude, lon: pos.coords.longitude }; raio = 5; buscarPontos(); },
      (erro) => mensagem(erro.code === 1 ? 'Localização bloqueada' : 'Não foi possível obter a localização',
        erro.code === 1 ? 'Permita o acesso à localização no navegador ou digite uma cidade ou bairro.' : 'Digite uma cidade ou bairro para buscar.'),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
  });

  mensagem('Onde você está?', 'Use sua localização ou digite uma cidade ou bairro para ver os pontos de coleta mais próximos.');
});
