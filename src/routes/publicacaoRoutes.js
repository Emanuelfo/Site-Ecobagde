'use strict';

const express = require('express');
const auth = require('../middlewares/auth');
const { limitar } = require('../middlewares/rateLimit');
const { validarCorpoJson } = require('../middlewares/validateJsonBody');
const publicacaoController = require('../controllers/publicacaoController');

const router = express.Router();

const limiteEscrita = limitar({
  chave: 'publicacao', janelaMs: 60 * 1000, maximo: 10,
  mensagem: 'Você está publicando rápido demais. Aguarde um instante.',
});

router.get('/api/comunidade/resumo', publicacaoController.resumo);
router.get('/api/publicacoes', auth.opcional, publicacaoController.listar);
router.post('/api/publicacoes', limiteEscrita, auth.obrigatoria, validarCorpoJson, publicacaoController.criar);
router.delete('/api/publicacoes/:id', auth.obrigatoria, publicacaoController.excluir);
router.put('/api/publicacoes/:id/curtida', auth.obrigatoria, publicacaoController.curtir);
router.delete('/api/publicacoes/:id/curtida', auth.obrigatoria, publicacaoController.descurtir);
router.get('/api/publicacoes/:id/comentarios', auth.opcional, publicacaoController.listarComentarios);
router.post('/api/publicacoes/:id/comentarios', limiteEscrita, auth.obrigatoria, validarCorpoJson, publicacaoController.comentar);
router.delete('/api/comentarios/:id', auth.obrigatoria, publicacaoController.excluirComentario);

module.exports = router;
