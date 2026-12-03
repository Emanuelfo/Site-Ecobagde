'use strict';

const express = require('express');
const auth = require('../middlewares/auth');
const { limitar } = require('../middlewares/rateLimit');
const { validarCorpoJson } = require('../middlewares/validateJsonBody');
const usuarioController = require('../controllers/usuarioController');
const produtoController = require('../controllers/produtoController');
const cupomController = require('../controllers/cupomController');

const router = express.Router();

const limiteCadastro = limitar({
  chave: 'cadastro', janelaMs: 60 * 60 * 1000, maximo: 10,
  mensagem: 'Muitos cadastros a partir desta conexão. Tente novamente mais tarde.',
});

router.post('/api/usuarios', limiteCadastro, validarCorpoJson, usuarioController.cadastrar);
router.get('/api/me', auth.obrigatoria, usuarioController.me);
router.put('/api/me/perfil', auth.obrigatoria, validarCorpoJson, usuarioController.atualizarPerfil);
router.post('/api/me/excluir', limitar({ chave: 'excluir', janelaMs: 15 * 60 * 1000, maximo: 5 }), auth.obrigatoria, validarCorpoJson, usuarioController.excluirConta);
router.get('/api/me/leituras', auth.obrigatoria, produtoController.historico);
router.get('/api/me/cupons', auth.obrigatoria, cupomController.meusCupons);

module.exports = router;
