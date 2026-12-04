/* Entrar e criar conta. */
EB.ready(function (usuario) {
  'use strict';
  const { qs } = EB;
  const form = qs('#form-auth');
  const modo = document.body.dataset.page === 'criar-conta' ? 'cadastro' : 'login';
  const destino = EB.destinoAposLogin();

  if (usuario) { window.location.replace(destino); return; }

  // Mantém o destino ao alternar entre entrar e criar conta.
  const voltar = new URLSearchParams(window.location.search).get('voltar');
  if (voltar) EB.qsa('[data-mantem-destino]').forEach((a) => { a.href += `?voltar=${encodeURIComponent(voltar)}`; });

  EB.qsa('.botao-ver').forEach((botao) => {
    botao.addEventListener('click', () => {
      const entrada = botao.parentElement.querySelector('input');
      const mostrar = entrada.type === 'password';
      entrada.type = mostrar ? 'text' : 'password';
      botao.setAttribute('aria-label', mostrar ? 'Ocultar senha' : 'Mostrar senha');
      botao.replaceChildren(EB.icone(mostrar ? 'olho-off' : 'olho'));
    });
  });

  function validar() {
    let valido = true;
    const campos = {
      nome: (v) => (modo === 'cadastro' && v.trim().length < 2 ? 'Informe seu nome.' : ''),
      email: (v) => (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? 'E-mail inválido.' : ''),
      senha: (v) => (modo === 'cadastro' && v.length < 15 ? 'A senha deve ter ao menos 15 caracteres.' : !v ? 'Informe sua senha.' : ''),
      confirmarSenha: (v) => (modo === 'cadastro' && v !== form.senha.value ? 'As senhas não coincidem.' : ''),
    };
    let primeiro = null;
    Object.entries(campos).forEach(([nome, regra]) => {
      const campo = form.elements[nome];
      if (!campo) return;
      const erro = regra(campo.value);
      EB.erroDoCampo(campo, erro);
      if (erro && valido) { valido = false; primeiro = campo; }
    });
    if (primeiro) primeiro.focus();
    return valido;
  }

  EB.qsa('input', form).forEach((i) => i.addEventListener('input', () => { EB.erroDoCampo(i, ''); EB.erroDoFormulario(form, ''); }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    EB.erroDoFormulario(form, '');
    if (!validar()) return;
    const botao = qs('button[type="submit"]', form);
    EB.setBusy(botao, true, modo === 'login' ? 'Entrando...' : 'Criando conta...');
    const corpo = modo === 'login'
      ? { email: form.email.value, senha: form.senha.value, lembrar: form.lembrar.checked }
      : { nome: form.nome.value, email: form.email.value, senha: form.senha.value, confirmarSenha: form.confirmarSenha.value };
    const r = await EB.post(modo === 'login' ? '/api/login' : '/api/usuarios', corpo);
    if (r.ok) { window.location.href = destino; return; }
    EB.setBusy(botao, false);
    const campo = r.data.campo && form.elements[r.data.campo];
    if (campo) { EB.erroDoCampo(campo, r.data.mensagem); campo.focus(); }
    else EB.erroDoFormulario(form, r.data.mensagem || 'Não foi possível concluir. Tente novamente.');
  });
});
