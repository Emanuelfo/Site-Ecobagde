'use strict';

// Denúncias de publicações, comentários, pessoas e grupos. A pessoa que denuncia deixa de ver o conteúdo.
const { consultar } = require('../config/database');
const { normalizarTexto, idValido, camposPermitidos } = require('../utils/validacao');
const { MOTIVOS } = require('../services/social');

const erro = (res, mensagem, status = 400) => res.status(status).json({ mensagem, codigo: status === 404 ? 'nao_encontrado' : 'dados_invalidos' });

// Para cada tipo: consulta que devolve o autor do conteúdo (ou null para grupo) se ele existir.
const ALVOS = {
  publicacao: 'SELECT usuario_id AS autor FROM publicacoes WHERE id = :alvo',
  comentario: 'SELECT usuario_id AS autor FROM comentarios WHERE id = :alvo',
  pessoa: 'SELECT id AS autor FROM usuarios WHERE id = :alvo',
  grupo: 'SELECT criador_id AS autor FROM grupos WHERE id = :alvo',
};

async function denunciar(req, res) {
  if (!camposPermitidos(req.body, ['tipo', 'alvoId', 'motivo', 'detalhes'])) return erro(res, 'Dados inválidos.');
  const { tipo, alvoId, motivo } = req.body;
  if (!Object.prototype.hasOwnProperty.call(ALVOS, tipo)) return erro(res, 'Escolha o que deseja denunciar.');
  if (!['string', 'number'].includes(typeof alvoId) || !idValido(alvoId)) return erro(res, 'Conteúdo inválido.');
  if (!MOTIVOS.includes(motivo)) return erro(res, 'Escolha um motivo.');
  if (req.body.detalhes !== undefined && typeof req.body.detalhes !== 'string') return erro(res, 'Detalhes inválidos.');
  const detalhes = normalizarTexto(req.body.detalhes);
  if (detalhes.length > 300) return erro(res, 'Os detalhes podem ter até 300 caracteres.');
  const [alvo] = await consultar(ALVOS[tipo], { alvo: alvoId });
  if (!alvo) return erro(res, 'Esse conteúdo não existe mais.', 404);
  if (String(alvo.autor) === String(req.usuario.id)) return erro(res, 'Você não pode denunciar o seu próprio conteúdo.');
  await consultar(
    `INSERT INTO denuncias (denunciante_id, tipo, alvo_id, motivo, detalhes) VALUES (:eu, :tipo, :alvo, :motivo, :detalhes)
     ON CONFLICT (denunciante_id, tipo, alvo_id) DO NOTHING RETURNING id`,
    { eu: req.usuario.id, tipo, alvo: alvoId, motivo, detalhes });
  return res.status(201).json({ ok: true });
}

module.exports = { denunciar };
