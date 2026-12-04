'use strict';

const express = require('express');
const auth = require('../middlewares/auth');
const { limitar } = require('../middlewares/rateLimit');
const { validarCorpoJson } = require('../middlewares/validateJsonBody');
const authController = require('../controllers/authController');
const { normalizarEmail } = require('../utils/validacao');

const router = express.Router();

const limiteLogin = limitar({
  chave: 'login', janelaMs: 15 * 60 * 1000, maximo: 15,
  mensagem: 'Muitas tentativas de entrada. Aguarde alguns minutos e tente de novo.',
});

const limiteConta = limitar({
  chave: 'login-conta', janelaMs: 15 * 60 * 1000, maximo: 20,
  identificador: (req) => normalizarEmail(req.body.email).slice(0, 254) || 'invalido',
});
router.post('/api/login', limiteLogin, validarCorpoJson, limiteConta, authController.login);
router.post('/api/logout', auth.opcional, authController.logout);

module.exports = router;
