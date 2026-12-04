'use strict';

const express = require('express');
const auth = require('../middlewares/auth');
const cupomController = require('../controllers/cupomController');
const { validarCorpoJson } = require('../middlewares/validateJsonBody');
const { limitar } = require('../middlewares/rateLimit');

const router = express.Router();

router.get('/api/cupons', auth.opcional, cupomController.listar);
router.post('/api/cupons/:id/resgatar', auth.obrigatoria,
  limitar({ chave: 'cupom-usuario', janelaMs: 60 * 1000, maximo: 10, identificador: (req) => String(req.usuario.id) }),
  validarCorpoJson, cupomController.resgatar);

module.exports = router;
