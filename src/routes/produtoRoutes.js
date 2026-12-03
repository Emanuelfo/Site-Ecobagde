'use strict';

const express = require('express');
const auth = require('../middlewares/auth');
const { limitar } = require('../middlewares/rateLimit');
const produtoController = require('../controllers/produtoController');

const router = express.Router();

const limiteConsulta = limitar({
  chave: 'produto', janelaMs: 60 * 1000, maximo: 30,
  mensagem: 'Muitas consultas seguidas. Aguarde um instante.',
});

router.get('/api/produtos/:codigo', limiteConsulta, auth.opcional, produtoController.consultarProduto);

module.exports = router;
