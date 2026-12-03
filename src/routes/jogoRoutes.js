'use strict';

const express = require('express');
const auth = require('../middlewares/auth');
const { validarCorpoJson } = require('../middlewares/validateJsonBody');
const jogoController = require('../controllers/jogoController');

const router = express.Router();

router.get('/api/quiz', jogoController.listarPerguntas);
router.post('/api/quiz/responder', auth.opcional, validarCorpoJson, jogoController.responderPergunta);
router.get('/api/missoes', auth.obrigatoria, jogoController.listarDesafios);
router.post('/api/missoes/:id/resgatar', auth.obrigatoria, jogoController.resgatarMissao);
router.get('/api/conquistas', auth.obrigatoria, jogoController.conquistas);
router.get('/api/ranking', auth.opcional, jogoController.ranking);

module.exports = router;
