'use strict';

const express = require('express');
const auth = require('../middlewares/auth');
const cupomController = require('../controllers/cupomController');

const router = express.Router();

router.get('/api/cupons', auth.opcional, cupomController.listar);
router.post('/api/cupons/:id/resgatar', auth.obrigatoria, cupomController.resgatar);

module.exports = router;
