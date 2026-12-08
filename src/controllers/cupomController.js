'use strict';

const crypto = require('crypto');
const { sequelize, consultar } = require('../config/database');
const { CUPONS } = require('../services/catalogo');
const { bloquearUsuario, avaliarConquistas, apresentarUsuario } = require('../services/progresso');
const { requisicaoValida, camposPermitidos } = require('../utils/validacao');

const ALFABETO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function gerarCodigo() {
  const bytes = crypto.randomBytes(8);
  const letras = Array.from(bytes, (b) => ALFABETO_CODIGO[b % ALFABETO_CODIGO.length]).join('');
  return `ECO-${letras.slice(0, 4)}-${letras.slice(4)}`;
}

// A validade vale até o fim do dia, no horário de Brasília.
const expirou = (cupom) => new Date(`${cupom.validade}T23:59:59-03:00`).getTime() < Date.now();

const apresentarCupom = (c) => ({ ...c, expirado: expirou(c) });

async function listar(req, res) {
  return res.json({
    cupons: CUPONS.map(apresentarCupom),
    ecopontos: req.usuario ? Number(req.usuario.ecopontos) : null,
    aviso: 'Parceiros ilustrativos. Os cupons demonstram a troca de pontos e não geram desconto real.',
  });
}

async function resgatar(req, res) {
  const requisicaoId = req.body.requisicaoId;
  if (!camposPermitidos(req.body, ['requisicaoId']) || !requisicaoValida(requisicaoId)) {
    return res.status(400).json({ mensagem: 'Identificador de resgate inválido.', codigo: 'dados_invalidos' });
  }
  const cupom = CUPONS.find((c) => c.id === req.params.id);
  if (!cupom) return res.status(404).json({ mensagem: 'Cupom não encontrado.', codigo: 'nao_encontrado' });
  if (expirou(cupom)) return res.status(409).json({ mensagem: 'Este cupom expirou.', codigo: 'cupom_expirado' });

  const resultado = await sequelize.transaction(async (t) => {
    const usuario = await bloquearUsuario(req.usuario.id, t);
    const [anterior] = await consultar(
      'SELECT cupom_id, codigo FROM cupons_resgatados WHERE usuario_id = :id AND requisicao_id = :requisicao',
      { id: req.usuario.id, requisicao: requisicaoId }, t,
    );
    if (anterior) {
      if (anterior.cupom_id !== cupom.id) return { erro: 'requisicao' };
      return { linha: usuario, codigo: anterior.codigo, conquistas: [], repetido: true };
    }
    const atualizados = await consultar(
      `UPDATE usuarios SET ecopontos = ecopontos - :custo WHERE id = :id AND ecopontos >= :custo
       RETURNING id, nome, email, xp, ecopontos, notificacoes, editor, avatar_url, bio, criado_em`,
      { id: req.usuario.id, custo: cupom.custo },
      t,
    );
    if (!atualizados.length) return { erro: 'saldo' };
    const codigo = gerarCodigo();
    await consultar(
      'INSERT INTO cupons_resgatados (usuario_id, cupom_id, custo, codigo, requisicao_id) VALUES (:id, :cupom, :custo, :codigo, :requisicao) RETURNING id',
      { id: req.usuario.id, cupom: cupom.id, custo: cupom.custo, codigo, requisicao: requisicaoId },
      t,
    );
    const conquistas = await avaliarConquistas(atualizados[0], t);
    return { linha: atualizados[0], codigo, conquistas };
  });

  if (resultado.erro === 'requisicao') return res.status(409).json({ mensagem: 'Esse identificador já foi usado em outro resgate.', codigo: 'resgate_incompativel' });
  if (resultado.erro === 'saldo') {
    return res.status(409).json({ mensagem: `Pontos insuficientes. Você precisa de ${cupom.custo} pts.`, codigo: 'saldo_insuficiente' });
  }
  return res.json({ codigo: resultado.codigo, cupom: apresentarCupom(cupom), usuario: apresentarUsuario(resultado.linha), conquistas: resultado.conquistas });
}

async function meusCupons(req, res) {
  const linhas = await consultar(
    'SELECT cupom_id, custo, codigo, criado_em FROM cupons_resgatados WHERE usuario_id = :id ORDER BY id DESC LIMIT 50',
    { id: req.usuario.id },
  );
  return res.json({
    resgates: linhas.flatMap((l) => {
      const c = CUPONS.find((x) => x.id === l.cupom_id);
      return c ? [{ cupom: apresentarCupom(c), custo: l.custo, codigo: l.codigo, resgatadoEm: l.criado_em }] : [];
    }),
  });
}

module.exports = { listar, resgatar, meusCupons };
