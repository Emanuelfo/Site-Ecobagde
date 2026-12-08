'use strict';

const router = require('express').Router();
const auth = require('../middlewares/auth');
const { limitar } = require('../middlewares/rateLimit');
const { validarCorpoJson } = require('../middlewares/validateJsonBody');
const social = require('../controllers/socialController');
const grupos = require('../controllers/grupoController');
const denuncias = require('../controllers/denunciaController');
const notificacoes = require('../controllers/notificacaoController');

const escrita = limitar({ chave: 'social', janelaMs: 60000, maximo: 40 });
const denunciar = limitar({ chave: 'denuncia', janelaMs: 60 * 60 * 1000, maximo: 20, mensagem: 'Você enviou muitas denúncias em pouco tempo. Tente novamente mais tarde.' });

// Pessoas, perfil público e relações
router.get('/api/social/resumo', auth.obrigatoria, social.resumo);
router.get('/api/pessoas', auth.obrigatoria, social.pessoas);
router.get('/api/pessoas/:id', auth.obrigatoria, social.pessoas);
router.get('/api/pessoas/:id/perfil', auth.obrigatoria, social.perfil);
router.put('/api/pessoas/:id/seguir', auth.obrigatoria, escrita, social.seguir);
router.delete('/api/pessoas/:id/seguir', auth.obrigatoria, escrita, social.seguir);
router.post('/api/pessoas/:id/amizade', auth.obrigatoria, escrita, social.amizade);
router.put('/api/pessoas/:id/amizade', auth.obrigatoria, escrita, social.amizade);
router.delete('/api/pessoas/:id/amizade', auth.obrigatoria, escrita, social.amizade);
router.put('/api/pessoas/:id/bloqueio', auth.obrigatoria, escrita, social.bloquear);
router.delete('/api/pessoas/:id/bloqueio', auth.obrigatoria, escrita, social.bloquear);
router.get('/api/me/bloqueios', auth.obrigatoria, social.listarBloqueios);

// Grupos
router.get('/api/grupos', auth.opcional, grupos.grupos);
router.get('/api/grupos/:id', auth.opcional, grupos.grupos);
router.get('/api/grupos/:id/membros', auth.obrigatoria, grupos.membros);
router.post('/api/grupos', auth.obrigatoria, escrita, validarCorpoJson, grupos.criarGrupo);
router.put('/api/grupos/:id', auth.obrigatoria, escrita, validarCorpoJson, grupos.editarGrupo);
router.delete('/api/grupos/:id', auth.obrigatoria, escrita, grupos.excluirGrupo);
router.put('/api/grupos/:id/membros', auth.obrigatoria, escrita, grupos.participar);
router.delete('/api/grupos/:id/membros', auth.obrigatoria, escrita, grupos.participar);
router.delete('/api/grupos/:id/membros/:usuarioId', auth.obrigatoria, escrita, grupos.removerMembro);
router.put('/api/grupos/:id/membros/:usuarioId/papel', auth.obrigatoria, escrita, validarCorpoJson, grupos.definirPapel);
router.put('/api/grupos/:id/criador', auth.obrigatoria, escrita, validarCorpoJson, grupos.transferirCriacao);

// Denúncias e notificações
router.post('/api/denuncias', auth.obrigatoria, denunciar, validarCorpoJson, denuncias.denunciar);
router.get('/api/notificacoes', auth.obrigatoria, notificacoes.listar);
router.post('/api/notificacoes/lidas', auth.obrigatoria, escrita, validarCorpoJson, notificacoes.marcarLidas);

module.exports = router;
