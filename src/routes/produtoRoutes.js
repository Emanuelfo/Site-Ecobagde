'use strict';

const express = require('express');
const auth = require('../middlewares/auth');
const { limitar } = require('../middlewares/rateLimit');
const produtoController = require('../controllers/produtoController');
const { validarCorpoJson } = require('../middlewares/validateJsonBody');

const router = express.Router();

const limiteConsulta = limitar({
  chave: 'produto', janelaMs: 60 * 1000, maximo: 30,
  mensagem: 'Muitas consultas seguidas. Aguarde um instante.',
});

router.get('/api/produtos/:codigo', limiteConsulta, auth.opcional, produtoController.consultarProduto);
router.post('/api/produtos/:codigo/registrar', limiteConsulta, auth.obrigatoria,
  limitar({ chave: 'scan-usuario', janelaMs: 60 * 1000, maximo: 30, identificador: (req) => String(req.usuario.id) }),
  validarCorpoJson, (req, res, next) => {
    if (Object.keys(req.body).length) return res.status(400).json({ mensagem: 'A análise é calculada pelo servidor.', codigo: 'dados_invalidos' });
    return next();
  }, produtoController.consultarProduto);

module.exports = router;
