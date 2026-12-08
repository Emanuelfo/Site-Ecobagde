'use strict';

const bcrypt = require('bcrypt');
const { avatarValido } = require('../utils/avatar');
const { consultar } = require('../config/database');
const { gerarToken, definirCookie, limparCookie, revogarToken } = require('../services/session');
const { apresentarUsuario } = require('../services/progresso');
const { normalizarEmail, normalizarTexto, emailValido, nomeValido, senhaValida, camposPermitidos } = require('../utils/validacao');

async function cadastrar(req, res) {
  if (!camposPermitidos(req.body, ['nome', 'email', 'senha', 'confirmarSenha'])) return res.status(400).json({ mensagem: 'Dados de cadastro inválidos.', codigo: 'dados_invalidos' });
  const nome = normalizarTexto(req.body.nome);
  const email = normalizarEmail(req.body.email);
  const senha = req.body.senha;
  const erro = (campo, mensagem) => res.status(400).json({ mensagem, campo, codigo: 'dados_invalidos' });

  if (!nomeValido(nome)) return erro('nome', 'Informe seu nome (2 a 80 caracteres).');
  if (!emailValido(email)) return erro('email', 'E-mail inválido.');
  if (!senhaValida(senha)) return erro('senha', 'Use pelo menos 8 caracteres e no máximo 72 bytes na senha.');
  if (req.body.confirmarSenha !== undefined && req.body.confirmarSenha !== senha) {
    return erro('confirmarSenha', 'As senhas não coincidem.');
  }

  const existente = await consultar('SELECT 1 FROM usuarios WHERE lower(email) = :email', { email });
  if (existente.length) {
    return res.status(409).json({ mensagem: 'Este e-mail já está cadastrado.', campo: 'email', codigo: 'email_em_uso' });
  }

  const senhaHash = await bcrypt.hash(senha, 10);
  let linha;
  try {
    [linha] = await consultar(
      `INSERT INTO usuarios (nome, email, senha_hash) VALUES (:nome, :email, :senhaHash)
       RETURNING id, nome, email, xp, ecopontos, notificacoes, editor, avatar_url, bio, criado_em`,
      { nome, email, senhaHash },
    );
  } catch (e) {
    // Dois cadastros simultâneos com o mesmo e-mail: o índice único decide.
    if (e && e.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ mensagem: 'Este e-mail já está cadastrado.', campo: 'email', codigo: 'email_em_uso' });
    }
    throw e;
  }
  // O cadastro abre uma sessão temporária (8 horas).
  definirCookie(req, res, gerarToken(linha.id, false), false);
  return res.status(201).json({ usuario: apresentarUsuario(linha) });
}

function me(req, res) {
  return res.json({ usuario: apresentarUsuario(req.usuario) });
}

async function atualizarPerfil(req, res) {
  if (!camposPermitidos(req.body, ['nome', 'notificacoes', 'avatarUrl', 'bio'])) return res.status(400).json({ mensagem: 'Campos de perfil inválidos.', codigo: 'dados_invalidos' });
  const campos = [];
  const valores = { id: req.usuario.id };
  if (req.body.nome !== undefined) {
    const nome = normalizarTexto(req.body.nome);
    if (!nomeValido(nome)) return res.status(400).json({ mensagem: 'Informe um nome de 2 a 80 caracteres.', campo: 'nome', codigo: 'dados_invalidos' });
    campos.push('nome = :nome');
    valores.nome = nome;
  }
  if (req.body.notificacoes !== undefined) {
    if (typeof req.body.notificacoes !== 'boolean') return res.status(400).json({ mensagem: 'Valor inválido para notificações.', campo: 'notificacoes', codigo: 'dados_invalidos' });
    campos.push('notificacoes = :notificacoes');
    valores.notificacoes = req.body.notificacoes;
  }
  if (req.body.avatarUrl !== undefined) {
    if (!avatarValido(req.body.avatarUrl)) return res.status(400).json({ mensagem: 'Escolha um avatar ou informe um link HTTPS válido.', campo: 'avatarUrl', codigo: 'dados_invalidos' });
    campos.push('avatar_url = :avatarUrl');
    valores.avatarUrl = req.body.avatarUrl;
  }
  if (req.body.bio !== undefined) {
    if (typeof req.body.bio !== 'string') return res.status(400).json({ mensagem: 'Apresentação inválida.', campo: 'bio', codigo: 'dados_invalidos' });
    const bio = normalizarTexto(req.body.bio);
    if (bio.length > 160) return res.status(400).json({ mensagem: 'A apresentação pode ter até 160 caracteres.', campo: 'bio', codigo: 'dados_invalidos' });
    campos.push('bio = :bio');
    valores.bio = bio;
  }
  if (!campos.length) return res.status(400).json({ mensagem: 'Nada para atualizar.', codigo: 'dados_invalidos' });
  const [linha] = await consultar(
    `UPDATE usuarios SET ${campos.join(', ')} WHERE id = :id
     RETURNING id, nome, email, xp, ecopontos, notificacoes, editor, avatar_url, bio, criado_em`,
    valores,
  );
  return res.json({ usuario: apresentarUsuario(linha) });
}

// Exclusão da conta (LGPD): confirma a senha e apaga o usuário; as demais tabelas caem em cascata.
async function excluirConta(req, res) {
  if (!camposPermitidos(req.body, ['senha'])) return res.status(400).json({ mensagem: 'Dados inválidos.', codigo: 'dados_invalidos' });
  const senha = typeof req.body.senha === 'string' ? req.body.senha : '';
  const [linha] = await consultar('SELECT senha_hash FROM usuarios WHERE id = :id', { id: req.usuario.id });
  if (!senha || Buffer.byteLength(senha, 'utf8') > 72 || !linha || !(await bcrypt.compare(senha, linha.senha_hash))) {
    return res.status(403).json({ mensagem: 'Senha incorreta.', campo: 'senha', codigo: 'credenciais_invalidas' });
  }
  await consultar('DELETE FROM usuarios WHERE id = :id RETURNING id', { id: req.usuario.id });
  if (req.sessao) await revogarToken(req.sessao.token, req.sessao.exp);
  limparCookie(req, res);
  return res.json({ ok: true });
}

module.exports = { cadastrar, me, atualizarPerfil, excluirConta };
