'use strict';

// Conteúdo do EcoBadge portado do app Flutter (GamesScreen, CouponsScreen).
// As respostas do quiz ficam só no servidor para que o XP não possa ser forjado pelo navegador.

const PERGUNTAS = [
  {
    id: 1,
    pergunta: 'Quanto tempo uma garrafa PET leva para se decompor na natureza?',
    opcoes: ['50 anos', '100 anos', '400 anos', '1.000 anos'],
    correta: 2,
    explicacao: 'Garrafas PET podem levar até 400 anos para se decompor, liberando microplásticos ao longo desse tempo.',
  },
  {
    id: 2,
    pergunta: 'Qual material demora mais para se decompor?',
    opcoes: ['Vidro', 'Papel', 'Plástico', 'Metal'],
    correta: 0,
    explicacao: 'O vidro pode levar mais de 1 milhão de anos para se decompor completamente.',
  },
  {
    id: 3,
    pergunta: 'Quantos litros de água são necessários para 1 kg de carne bovina?',
    opcoes: ['500 L', '2.000 L', '5.000 L', '15.000 L'],
    correta: 3,
    explicacao: 'A produção de 1 kg de carne bovina consome cerca de 15.000 litros de água em toda a cadeia produtiva.',
  },
  {
    id: 4,
    pergunta: 'O que é a pegada de carbono?',
    opcoes: ['Resíduos no solo', 'Total de CO₂ emitido por atividades humanas', 'Reserva de carbono', 'Combustível fóssil'],
    correta: 1,
    explicacao: 'A pegada de carbono mede o total de gases de efeito estufa emitidos direta ou indiretamente.',
  },
  {
    id: 5,
    pergunta: 'Qual é o principal gás responsável pelo efeito estufa?',
    opcoes: ['Metano (CH₄)', 'Dióxido de carbono (CO₂)', 'Óxido nitroso (N₂O)', 'Ozônio (O₃)'],
    correta: 1,
    explicacao: 'O CO₂ é o principal gás de efeito estufa gerado pelas atividades humanas, especialmente pela queima de combustíveis fósseis.',
  },
  {
    id: 6,
    pergunta: 'O que é compostagem?',
    opcoes: ['Queima de resíduos', 'Reciclagem de plásticos', 'Decomposição de matéria orgânica', 'Filtração de água'],
    correta: 2,
    explicacao: 'A compostagem é a decomposição controlada de matéria orgânica que gera adubo natural, ótima para o jardim.',
  },
];

const XP_QUIZ = 15;

// `medida` indica qual contador mede o progresso (ver medirMissao).
const MISSOES = [
  { id: 'escaneador-iniciante', titulo: 'Escaneador Iniciante', descricao: 'Escanear 5 produtos', xp: 50, icone: 'scanner', dificuldade: 'facil', total: 5, medida: 'leituras' },
  { id: 'eco-escolha', titulo: 'Eco Escolha', descricao: 'Escanear 3 produtos com pontuação acima de 80', xp: 100, icone: 'folha', dificuldade: 'media', total: 3, medida: 'leiturasBoas' },
  { id: 'membro-ativo', titulo: 'Membro Ativo', descricao: 'Publicar na comunidade', xp: 30, icone: 'usuarios', dificuldade: 'facil', total: 1, medida: 'publicacoes' },
  { id: 'quiz-mestre', titulo: 'Quiz Mestre', descricao: 'Acertar 6 perguntas do quiz', xp: 150, icone: 'quiz', dificuldade: 'media', total: 6, medida: 'quizzes' },
  { id: 'heroi-verde', titulo: 'Herói Verde', descricao: 'Atingir o nível 3', xp: 300, icone: 'trofeu', dificuldade: 'dificil', total: 1, medida: 'nivel3' },
  { id: 'colecionador', titulo: 'Colecionador', descricao: 'Escanear 20 produtos diferentes', xp: 200, icone: 'codigo', dificuldade: 'dificil', total: 20, medida: 'produtosDistintos' },
];

// As datas de validade do protótipo (abr–dez/2026) já passaram ou estão por passar; foram renovadas em 1 ano.
// Os parceiros são ilustrativos, como no app original: o resgate não gera desconto real.
const CUPONS = [
  { id: 'organicos', titulo: '10% off em produtos orgânicos', parceiro: 'Hortifruti Natural', custo: 100, validade: '2027-04-30', icone: 'folha', cor: 'verde' },
  { id: 'cafe', titulo: 'Café especial grátis', parceiro: 'EcoCafé', custo: 80, validade: '2027-04-15', icone: 'cafe', cor: 'marrom' },
  { id: 'ecobags', titulo: '15% off em ecobags', parceiro: 'Sustentável Store', custo: 150, validade: '2027-05-31', icone: 'sacola', cor: 'terracota' },
  { id: 'solar', titulo: 'Consulta de energia solar', parceiro: 'SolarTech', custo: 500, validade: '2027-06-30', icone: 'sol', cor: 'ambar' },
  { id: 'arvore', titulo: 'Plantar 1 árvore nativa', parceiro: 'Refloresta Brasil', custo: 200, validade: '2027-12-31', icone: 'arvore', cor: 'mata' },
];

// Conquistas calculadas a partir dos mesmos contadores das missões.
const CONQUISTAS = [
  { id: 'primeira-leitura', titulo: 'Primeira leitura', descricao: 'Escaneou o primeiro produto', icone: 'scanner', quando: (s) => s.leituras >= 1 },
  { id: 'leitor-10', titulo: 'Olho treinado', descricao: 'Escaneou 10 produtos', icone: 'codigo', quando: (s) => s.leituras >= 10 },
  { id: 'boa-escolha', titulo: 'Boa escolha', descricao: 'Escaneou um produto com pontuação acima de 80', icone: 'folha', quando: (s) => s.leiturasBoas >= 1 },
  { id: 'estudioso', titulo: 'Estudioso', descricao: 'Acertou 5 perguntas do quiz', icone: 'quiz', quando: (s) => s.quizzes >= 5 },
  { id: 'nivel-3', titulo: 'Guardião', descricao: 'Chegou ao nível 3', icone: 'trofeu', quando: (s, n) => n.numero >= 3 },
  { id: 'voz-ativa', titulo: 'Voz ativa', descricao: 'Fez a primeira publicação', icone: 'usuarios', quando: (s) => s.publicacoes >= 1 },
  { id: 'missao-cumprida', titulo: 'Missão cumprida', descricao: 'Resgatou a recompensa de uma missão', icone: 'bandeira', quando: (s) => s.missoesResgatadas >= 1 },
  { id: 'primeiro-cupom', titulo: 'Primeiro cupom', descricao: 'Trocou Ecopontos por um cupom', icone: 'ingresso', quando: (s) => s.cupons >= 1 },
];

function medirMissao(missao, stats, nivel) {
  if (missao.medida === 'nivel3') return nivel.numero >= 3 ? 1 : 0;
  return Number(stats[missao.medida]) || 0;
}

module.exports = { PERGUNTAS, XP_QUIZ, MISSOES, CUPONS, CONQUISTAS, medirMissao };
