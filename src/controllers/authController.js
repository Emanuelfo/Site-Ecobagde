'use strict';

const bcrypt = require('bcrypt');
const { consultar } = require('../config/database');
const { gerarToken, definirCookie, limparCookie, revogarToken } = require('../services/session');
const { apresentarUsuario } = require('../services/progresso');
const { normalizarEmail, emailValido, camposPermitidos } = require('../utils/validacao');

// Hash de uma senha qualquer: usado para gastar o mesmo tempo quando o e-mail não existe.
const HASH_FALSO = bcrypt.hashSync('senha-que-nao-existe', 10);

async function login(req, res) {
  if (!camposPermitidos(req.body, ['email', 'senha', 'lembrar']) || (req.body.lembrar !== undefined && typeof req.body.lembrar !== 'boolean')) {
    return res.status(400).json({ mensagem: 'Dados de entrada inválidos.', codigo: 'dados_invalidos' });
  }
  const email = normalizarEmail(req.body.email);
  const senha = typeof req.body.senha === 'string' ? req.body.senha : '';
  const lembrar = req.body.lembrar === true;
  if (!emailValido(email) || !senha || Buffer.byteLength(senha, 'utf8') > 72) {
    return res.status(400).json({ mensagem: 'Informe e-mail e senha.', codigo: 'dados_invalidos' });
  }
  const [linha] = await consultar(
    `SELECT id, nome, email, senha_hash, xp, ecopontos, notificacoes, editor, avatar_url, bio, criado_em
       FROM usuarios WHERE lower(email) = :email`,
    { email },
  );
  const confere = await bcrypt.compare(senha, linha ? linha.senha_hash : HASH_FALSO);
  if (!linha || !confere) {
    return res.status(401).json({ mensagem: 'E-mail ou senha incorretos.', codigo: 'credenciais_invalidas' });
  }
  definirCookie(req, res, gerarToken(linha.id, lembrar), lembrar);
  return res.json({ usuario: apresentarUsuario(linha) });
}

async function logout(req, res) {
  if (req.sessao) await revogarToken(req.sessao.token, req.sessao.exp);
  limparCookie(req, res);
  return res.json({ ok: true });
}

module.exports = { login, logout };
