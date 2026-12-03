'use strict';

// Regras de XP e nível portadas de AuthService (lib/main.dart do app Flutter).
// Funções puras: não acessam banco nem rede, o que facilita testá-las.

const TITULOS = ['', 'Iniciante', 'Consciente', 'Guardião', 'Ecologista', 'Protetor', 'Mestre Verde'];
const TITULO_MAXIMO = 'Lenda Verde';

// XP necessário para sair do nível informado: nível 1 → 2 = 100, 2 → 3 = 150, ...
function xpParaProximoNivel(nivel) {
  return 100 + (nivel - 1) * 50;
}

// XP total acumulado necessário para ENTRAR no nível alvo.
function xpTotalParaNivel(alvo) {
  let total = 0;
  for (let n = 1; n < alvo; n += 1) total += xpParaProximoNivel(n);
  return total;
}

function nivelPorXp(xp) {
  const valor = Math.max(0, Math.floor(Number(xp) || 0));
  let nivel = 1;
  while (valor >= xpTotalParaNivel(nivel + 1)) nivel += 1;
  return nivel;
}

function tituloDoNivel(nivel) {
  return nivel < TITULOS.length ? TITULOS[nivel] : TITULO_MAXIMO;
}

function calcularNivel(xp) {
  const total = Math.max(0, Math.floor(Number(xp) || 0));
  const numero = nivelPorXp(total);
  const xpNoNivel = total - xpTotalParaNivel(numero);
  const xpParaProximo = xpParaProximoNivel(numero);
  return {
    numero,
    titulo: tituloDoNivel(numero),
    xpNoNivel,
    xpParaProximo,
    progresso: Math.min(1, Math.max(0, xpNoNivel / xpParaProximo)),
  };
}

// Recompensa de um scan: 1 XP a cada 10 pontos da pontuação ecológica (divisão inteira).
function xpDoScan(ecoScore) {
  return Math.floor(Math.max(0, Math.min(100, Number(ecoScore) || 0)) / 10);
}

module.exports = {
  TITULOS,
  xpParaProximoNivel,
  xpTotalParaNivel,
  nivelPorXp,
  tituloDoNivel,
  calcularNivel,
  xpDoScan,
};
