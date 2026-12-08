/* Criar grupo: página própria, sem diálogos. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;
  const S = EB.social;
  S.montarNav('grupos');
  const raiz = qs('#grupo-novo-raiz');

  const nome = el('input', { id: 'g-nome', name: 'nome', minlength: 3, maxlength: 80, required: true, autocomplete: 'off', placeholder: 'Ex.: Horta em apartamento' });
  const tema = el('select', { id: 'g-tema', name: 'tema', required: true }, el('option', { value: '', text: 'Escolha um tema' }), Object.entries(S.TEMAS).map(([k, t]) => el('option', { value: k, text: t.nome })));
  const descricao = el('textarea', { id: 'g-descricao', name: 'descricao', maxlength: 500, rows: 4, placeholder: 'Sobre o que o grupo vai conversar? O que as pessoas podem compartilhar?' });
  const contagem = el('span', { class: 'contagem', text: '0 / 500' });
  const imagem = el('input', { id: 'g-imagem', name: 'imagemUrl', type: 'url', maxlength: 2048, placeholder: 'https://exemplo.com/capa.jpg', 'aria-describedby': 'g-imagem-ajuda' });
  const previa = el('div', { class: 'grupo-previa', hidden: true });
  const erros = { nome: el('span', { class: 'campo__erro', role: 'alert' }), tema: el('span', { class: 'campo__erro', role: 'alert' }), imagem: el('span', { class: 'campo__erro', role: 'alert' }) };
  const enviar = el('button', { class: 'botao botao--grande', type: 'submit' }, 'Criar grupo');
  const form = el('form', { class: 'formulario grupo-form', novalidate: true },
    el('div', { class: 'campo' }, el('label', { for: 'g-nome', text: 'Nome do grupo' }), el('div', { class: 'entrada' }, nome), erros.nome),
    el('div', { class: 'campo' }, el('label', { for: 'g-tema', text: 'Tema' }), el('div', { class: 'entrada' }, tema), erros.tema),
    el('div', { class: 'campo' }, el('label', { for: 'g-descricao', text: 'Descrição' }), el('div', { class: 'entrada' }, descricao), contagem),
    el('div', { class: 'campo' }, el('label', { for: 'g-imagem', text: 'Imagem de capa (opcional)' }), el('div', { class: 'entrada' }, imagem),
      el('p', { id: 'g-imagem-ajuda', class: 'campo__ajuda', text: 'Use o link HTTPS de uma imagem pública. Sem imagem, o grupo usa a ilustração do tema.' }), erros.imagem, previa),
    el('div', { class: 'dialogo__acoes', 'data-acoes': '' }, el('a', { class: 'botao botao--claro', href: EB.pagina('grupos') }, 'Cancelar'), enviar));

  const regras = el('aside', { class: 'social-caixa', 'aria-label': 'Como o grupo funciona' },
    el('h2', { text: 'Como o grupo funciona' }),
    el('ul', {},
      el('li', { text: 'Quem pode ver: o grupo é público. Nome, descrição e publicações podem ser lidos por qualquer pessoa.' }),
      el('li', { text: 'Quem pode participar: qualquer pessoa com conta pode entrar. Só quem participa publica e comenta.' }),
      el('li', { text: 'Você será a criação do grupo: edita as informações, escolhe administradores, remove membros, transfere ou exclui o grupo.' }),
      el('li', { text: 'Administradores editam as informações, removem publicações, comentários e membros comuns. Não removem outros administradores.' })));

  raiz.append(S.cabecalho({ titulo: 'Criar grupo', texto: 'Reúna pessoas em torno de um assunto de sustentabilidade.' }),
    el('a', { class: 'botao botao--link social-voltar', href: EB.pagina('grupos') }, icone('voltar'), 'Voltar para Grupos'),
    el('div', { class: 'duas-colunas' }, form, regras));

  descricao.addEventListener('input', () => { contagem.textContent = `${descricao.value.length} / 500`; });
  imagem.addEventListener('input', () => {
    const v = imagem.value.trim(); erros.imagem.textContent = ''; limpar(previa);
    if (!v) { previa.hidden = true; return; }
    let ok = false;
    try { const u = new URL(v); ok = u.protocol === 'https:' && !u.username && !u.password; } catch (_) { ok = false; }
    if (!ok) { previa.hidden = true; erros.imagem.textContent = 'Informe um link HTTPS válido.'; return; }
    const img = el('img', { src: v, alt: 'Prévia da capa do grupo', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => { previa.hidden = true; erros.imagem.textContent = 'Não foi possível carregar essa imagem. Confira o link.'; });
    img.addEventListener('load', () => { previa.hidden = false; });
    previa.append(img);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    Object.values(erros).forEach((n) => { n.textContent = ''; });
    EB.erroDoFormulario(form, '');
    let primeiro = null;
    if (nome.value.trim().length < 3) { erros.nome.textContent = 'Use um nome com pelo menos 3 caracteres.'; primeiro = nome; }
    if (!tema.value) { erros.tema.textContent = 'Escolha um tema.'; primeiro = primeiro || tema; }
    if (primeiro) { primeiro.focus(); return; }
    EB.setBusy(enviar, true, 'Criando...');
    const r = await EB.post('/api/grupos', { nome: nome.value, tema: tema.value, descricao: descricao.value, ...(imagem.value.trim() ? { imagemUrl: imagem.value.trim() } : {}) });
    EB.setBusy(enviar, false);
    if (!r.ok) { EB.erroDoFormulario(form, r.data.mensagem || 'Não foi possível criar o grupo.'); return; }
    EB.toast('Grupo criado. Convide pessoas e faça a primeira publicação.', 'ok');
    location.href = S.linkGrupo(r.data.grupo.id);
  });
});
