'use strict';
const { lerJsonLimitado } = require('../utils/jsonLimitado');

// Consulta e interpretação de produtos. Portado de ProductService e ProductData (lib/main.dart).
// A consulta é feita no servidor porque a Open Food Facts pede um User-Agent identificável,
// o que o navegador não permite definir.

const API_OFF = 'https://world.openfoodfacts.org/api/v2/product';
const CAMPOS_OFF = [
  'product_name', 'product_name_pt', 'brands', 'categories', 'ecoscore_score', 'nutriscore_grade',
  'quantity', 'packaging', 'ingredients_text_pt', 'ingredients_text', 'labels_tags', 'countries', 'image_url',
].join(',');
const USER_AGENT = 'EcoBadge/6.0 (projeto web; olimpiadas ONDA e OBT)';
const TEMPO_LIMITE_MS = 10000;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAXIMO = 500;

const cache = new Map();

// Produtos de demonstração do protótipo. Os valores NÃO são dados verificados:
// a interface os marca como demonstração e eles não geram pontos.
const DEMONSTRACAO = {
  '7891910000197': {
    nome: 'Arroz Integral Orgânico', marca: 'Camil Orgânico', categoria: 'Cereais', ecoScore: 91,
    quantidade: '1 kg', embalagem: 'Embalagem biodegradável', origem: 'Brasil',
    ingredientes: 'Arroz integral orgânico', certificacoes: ['Orgânico Brasil', 'IBD'],
    tipo: 'Alimento', impacto: 'Baixo', nivelSustentabilidade: 'Muito sustentável',
    motivos: [
      { texto: 'Produto orgânico certificado', positivo: true, icone: 'folha' },
      { texto: 'Embalagem biodegradável', positivo: true, icone: 'reciclar' },
      { texto: 'Produção nacional', positivo: true, icone: 'bandeira' },
      { texto: 'Sem agrotóxicos', positivo: true, icone: 'broto' },
    ],
    reciclagem: { reciclavel: true, partes: ['Embalagem biodegradável (compostável)'], naoReciclaveis: [], instrucao: 'Descarte no lixo orgânico ou compostagem.' },
  },
  '7894900011517': {
    nome: 'Refrigerante Cola', marca: 'Coca-Cola', categoria: 'Bebidas', ecoScore: 42,
    quantidade: '350 ml', embalagem: 'Lata de alumínio reciclável', origem: 'Brasil',
    ingredientes: 'Água gaseificada, açúcar, extrato de noz de cola, caramelo, ácido fosfórico, cafeína',
    certificacoes: [], tipo: 'Bebida', impacto: 'Médio', nivelSustentabilidade: 'Moderado',
    motivos: [
      { texto: 'Embalagem de alumínio reciclável', positivo: true, icone: 'reciclar' },
      { texto: 'Alto teor de açúcar', positivo: false, icone: 'alerta' },
      { texto: 'Aditivos artificiais', positivo: false, icone: 'frasco' },
      { texto: 'Alta pegada de carbono industrial', positivo: false, icone: 'fabrica' },
    ],
    reciclagem: { reciclavel: true, partes: ['Lata de alumínio (100% reciclável)'], naoReciclaveis: ['Anel de abertura'], instrucao: 'Deposite no contêiner amarelo (metal). Amasse a lata antes de descartar.' },
  },
  '7891000315507': {
    nome: 'Água Mineral Natural', marca: 'Crystal', categoria: 'Bebidas', ecoScore: 80,
    quantidade: '500 ml', embalagem: 'Garrafa PET reciclável', origem: 'Brasil',
    ingredientes: 'Água mineral natural', certificacoes: ['ISO 14001'],
    tipo: 'Bebida', impacto: 'Baixo', nivelSustentabilidade: 'Sustentável',
    motivos: [
      { texto: 'Produto natural, sem aditivos', positivo: true, icone: 'gota' },
      { texto: 'Certificação ambiental ISO 14001', positivo: true, icone: 'verificado' },
      { texto: 'Garrafa PET: descarte exigido', positivo: false, icone: 'lixeira' },
    ],
    reciclagem: { reciclavel: true, partes: ['Garrafa PET', 'Tampa de polipropileno (PP)'], naoReciclaveis: ['Rótulo plástico (remova antes)'], instrucao: 'Esvazie, remova o rótulo e amasse. Contêiner vermelho (plástico).' },
  },
};

const CODIGOS_DEMONSTRACAO = Object.keys(DEMONSTRACAO);

// --- Regras de pontuação e texto -----------------------------------------------------------

function notaPorPontuacao(score) {
  if (score >= 80) return { letra: 'A', descricao: 'Excelente' };
  if (score >= 65) return { letra: 'B', descricao: 'Bom' };
  if (score >= 50) return { letra: 'C', descricao: 'Regular' };
  if (score >= 35) return { letra: 'D', descricao: 'Ruim' };
  return { letra: 'E', descricao: 'Crítico' };
}

function impactoPorPontuacao(score) {
  if (score >= 80) return 'Baixo';
  if (score >= 55) return 'Médio';
  return 'Alto';
}

function sustentabilidadePorPontuacao(score) {
  if (score >= 80) return 'Muito sustentável';
  if (score >= 65) return 'Sustentável';
  if (score >= 50) return 'Moderado';
  if (score >= 35) return 'Pouco sustentável';
  return 'Não sustentável';
}

function mensagemDoEco(score) {
  const texto = score >= 80
    ? 'Ótima escolha! Este produto tem excelente pontuação ambiental.'
    : score >= 60
      ? 'Boa escolha. Lembre-se de descartar a embalagem corretamente.'
      : 'Existem alternativas mais sustentáveis. Considere opções orgânicas.';
  return { texto, mascote: score >= 70 ? 'medalha' : 'padrao' };
}

function inferirTipo(categoria) {
  const c = categoria.toLowerCase();
  if (/bebid|drink|suco/.test(c)) return 'Bebida';
  if (/laticín|dairy|leite/.test(c)) return 'Laticínio';
  if (/higien|cosmet|shampoo/.test(c)) return 'Higiene';
  if (/limpez|clean|deterg/.test(c)) return 'Limpeza';
  if (/snack|biscoito|salgad/.test(c)) return 'Snack';
  return 'Alimento';
}

function inferirReciclagem(embalagem, ecoScore) {
  const pkg = embalagem.toLowerCase();
  if (/biodegrad/.test(pkg)) {
    return { reciclavel: true, partes: ['Embalagem (compostável)', 'Material interno'], naoReciclaveis: [], instrucao: 'Descarte na compostagem ou em lixo orgânico.' };
  }
  if (/alumín|alumin/.test(pkg)) {
    return { reciclavel: true, partes: ['Lata de alumínio'], naoReciclaveis: ['Tampa de plástico (se houver)'], instrucao: 'Deposite no contêiner amarelo (metal). Lave e amasse antes de descartar.' };
  }
  if (/\bpet\b|plástic|plastic/.test(pkg)) {
    return { reciclavel: true, partes: ['Garrafa/embalagem PET', 'Tampa (PP)'], naoReciclaveis: ['Rótulo de papel (remover antes)'], instrucao: 'Deposite no contêiner vermelho (plástico). Esvazie e enxágue antes.' };
  }
  if (/papel|paper|papelão/.test(pkg)) {
    return { reciclavel: true, partes: ['Embalagem de papel/papelão'], naoReciclaveis: ['Papel plastificado ou engordurado'], instrucao: 'Deposite no contêiner azul (papel). Mantenha seco e sem resíduos.' };
  }
  if (/vidro|glass/.test(pkg)) {
    return { reciclavel: true, partes: ['Recipiente de vidro'], naoReciclaveis: ['Tampa metálica (descarte separado no amarelo)'], instrucao: 'Deposite no contêiner verde (vidro). Esvazie e higienize antes.' };
  }
  const boa = ecoScore >= 60;
  return {
    reciclavel: boa,
    partes: boa ? ['Verifique o símbolo de reciclagem na embalagem'] : [],
    naoReciclaveis: boa ? [] : ['Embalagem não reciclável ou material misto'],
    instrucao: 'Consulte os símbolos na embalagem para orientação de descarte correto.',
  };
}

function montarMotivos({ eco, embalagem, certificacoes, organico }) {
  const motivos = [];
  const pkg = embalagem.toLowerCase();
  if (organico) motivos.push({ texto: 'Produto orgânico certificado', positivo: true, icone: 'folha' });
  if (/biodegrad/.test(pkg)) motivos.push({ texto: 'Embalagem biodegradável', positivo: true, icone: 'reciclar' });
  else if (/recicl|recycl|alumín|alumin|\bpet\b|plástic|plastic|papel|paper|papelão|vidro|glass/.test(pkg)) motivos.push({ texto: 'Embalagem reciclável', positivo: true, icone: 'reciclar' });
  else if (pkg) motivos.push({ texto: 'Embalagem não reciclável', positivo: false, icone: 'lixeira' });
  if (certificacoes.length) motivos.push({ texto: `Possui ${certificacoes.length} certificação(ões)`, positivo: true, icone: 'verificado' });
  if (eco < 40) motivos.push({ texto: 'Alto impacto ambiental de produção', positivo: false, icone: 'fabrica' });
  if (eco < 55 && !organico) motivos.push({ texto: 'Sem certificação orgânica', positivo: false, icone: 'cancelar' });
  if (!motivos.length) {
    motivos.push(eco >= 70
      ? { texto: 'Boas práticas de produção', positivo: true, icone: 'joinha' }
      : { texto: 'Dados ambientais limitados', positivo: false, icone: 'info' });
  }
  return motivos;
}

// --- Interpretação da resposta da Open Food Facts ----------------------------------------------

const texto = (v) => typeof v === 'string' ? v.trim().slice(0, 4096) : '';
const semPrefixoDeIdioma = (s) => s.replace(/^[a-z]{2}:/, '');

function imagemSegura(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol === 'https:' && /(^|\.)openfoodfacts\.org$/.test(u.hostname)) return u.toString();
  } catch (_) { /* URL inválida */ }
  return null;
}

function pontuacaoDe(p) {
  const bruto = p.ecoscore_score;
  if (typeof bruto === 'number' && Number.isFinite(bruto)) {
    return { ecoScore: Math.min(100, Math.max(0, Math.trunc(bruto))), origemPontuacao: 'ecoscore' };
  }
  const mapa = { A: 85, B: 70, C: 55, D: 40, E: 25 };
  const nota = texto(p.nutriscore_grade).toUpperCase();
  if (mapa[nota]) return { ecoScore: mapa[nota], origemPontuacao: 'nutriscore' };
  return { ecoScore: 50, origemPontuacao: 'sem-dados' };
}

function categoriaDe(p) {
  const partes = texto(p.categories).split(',').map((s) => s.trim()).filter(Boolean);
  if (!partes.length) return 'Produto alimentar';
  let cat = semPrefixoDeIdioma(partes[partes.length - 1]);
  if (!cat || cat.length > 35) cat = semPrefixoDeIdioma(partes[0]);
  return cat || 'Produto alimentar';
}

function parsearProduto(codigo, p) {
  const nome = texto(p.product_name) || texto(p.product_name_pt);
  const { ecoScore, origemPontuacao } = pontuacaoDe(p);
  const categoria = categoriaDe(p);
  const certificacoes = (Array.isArray(p.labels_tags) ? p.labels_tags : [])
    .slice(0, 100).filter((l) => typeof l === 'string')
    .map((l) => semPrefixoDeIdioma(l).replace(/-/g, ' ').trim())
    .filter((l) => l && l.length < 40)
    .slice(0, 3);
  const embalagem = texto(p.packaging);
  const organico = certificacoes.some((l) => /orgân|organic/i.test(l));
  return montarProduto({
    codigo,
    nome: nome || 'Produto sem nome',
    marca: texto(p.brands),
    categoria,
    tipo: inferirTipo(categoria),
    quantidade: texto(p.quantity),
    embalagem,
    ingredientes: texto(p.ingredients_text_pt) || texto(p.ingredients_text),
    certificacoes,
    origem: texto(p.countries).split(',').map((s) => semPrefixoDeIdioma(s.trim())).filter(Boolean).join(', '),
    imagem: imagemSegura(p.image_url),
    ecoScore,
    origemPontuacao,
    fonte: 'openfoodfacts',
    motivos: montarMotivos({ eco: ecoScore, embalagem, certificacoes, organico }),
    reciclagem: inferirReciclagem(embalagem, ecoScore),
  });
}

function produtoDemonstracao(codigo) {
  const d = DEMONSTRACAO[codigo];
  if (!d) return null;
  return montarProduto({ codigo, imagem: null, origemPontuacao: 'demonstracao', fonte: 'demonstracao', ...d });
}

function montarProduto(base) {
  return {
    ...base,
    nota: notaPorPontuacao(base.ecoScore),
    impacto: base.impacto || impactoPorPontuacao(base.ecoScore),
    nivelSustentabilidade: base.nivelSustentabilidade || sustentabilidadePorPontuacao(base.ecoScore),
    mensagemEco: mensagemDoEco(base.ecoScore),
  };
}

// --- Consulta ------------------------------------------------------------------------------------

async function consultarOpenFoodFacts(codigo) {
  const url = `${API_OFF}/${encodeURIComponent(codigo)}?fields=${CAMPOS_OFF}`;
  let resposta;
  try {
    resposta = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
      redirect: 'error',
    });
  } catch (_) {
    return { estado: 'indisponivel' };
  }
  if (resposta.status === 404) return { estado: 'nao-encontrado' };
  if (!resposta.ok) return { estado: 'indisponivel' };
  let json;
  try { json = await lerJsonLimitado(resposta); } catch (_) { return { estado: 'indisponivel' }; }
  const encontrado = json && (json.status === 1 || json.status === 'success') && json.product;
  const p = encontrado ? json.product : null;
  if (!p || !(texto(p.product_name) || texto(p.product_name_pt))) return { estado: 'nao-encontrado' };
  return { estado: 'ok', produto: parsearProduto(codigo, p) };
}

function guardarNoCache(codigo, produto) {
  if (cache.size >= CACHE_MAXIMO) cache.delete(cache.keys().next().value);
  cache.set(codigo, { produto, expira: Date.now() + CACHE_TTL_MS });
}

// Retorna { estado: 'ok' | 'nao-encontrado' | 'indisponivel', produto? }.
async function buscarProduto(codigo, { demonstracao = false } = {}) {
  if (demonstracao) {
    const demo = produtoDemonstracao(codigo);
    return demo ? { estado: 'ok', produto: demo } : { estado: 'nao-encontrado' };
  }
  const guardado = cache.get(codigo);
  if (guardado && guardado.expira > Date.now()) return { estado: 'ok', produto: guardado.produto };

  const resultado = await consultarOpenFoodFacts(codigo);
  if (resultado.estado === 'ok') {
    guardarNoCache(codigo, resultado.produto);
    return resultado;
  }
  // Mesmo comportamento do app: sem resposta da API, usa o conjunto local (agora sinalizado como demonstração).
  const demo = produtoDemonstracao(codigo);
  return demo ? { estado: 'ok', produto: demo } : resultado;
}

module.exports = {
  CODIGOS_DEMONSTRACAO,
  notaPorPontuacao,
  impactoPorPontuacao,
  sustentabilidadePorPontuacao,
  mensagemDoEco,
  inferirTipo,
  inferirReciclagem,
  parsearProduto,
  produtoDemonstracao,
  buscarProduto,
};
