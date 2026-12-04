'use strict';

const express = require('express');
const auth = require('../middlewares/auth');
const { validarCorpoJson } = require('../middlewares/validateJsonBody');
const jogoController = require('../controllers/jogoController');
const { limitar } = require('../middlewares/rateLimit');

const router = express.Router();

router.get('/api/quiz', jogoController.listarPerguntas);
router.post('/api/quiz/responder', auth.opcional,
  limitar({ chave: 'quiz', janelaMs: 60 * 1000, maximo: 30, identificador: (req) => req.usuario ? `usuario:${req.usuario.id}` : `ip:${req.ip}` }),
  validarCorpoJson, jogoController.responderPergunta);
router.get('/api/missoes', auth.obrigatoria, jogoController.listarDesafios);
router.post('/api/missoes/:id/resgatar', auth.obrigatoria,
  limitar({ chave: 'missao-usuario', janelaMs: 60 * 1000, maximo: 10, identificador: (req) => String(req.usuario.id) }),
  jogoController.resgatarMissao);
router.get('/api/conquistas', auth.obrigatoria, jogoController.conquistas);
router.get('/api/ranking', auth.opcional, jogoController.ranking);

module.exports = router;
