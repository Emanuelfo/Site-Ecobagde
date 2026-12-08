/* Página de um grupo: publicações, membros e informações, com permissões por papel. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;
  const S = EB.social;
  S.montarNav('grupos');
  const raiz = qs('#grupo-raiz');
  const params = new URLSearchParams(location.search);
  const id = params.get('id') || '';
  const data = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  let grupo = null;
  let aba = ['publicacoes', 'membros', 'sobre'].includes(params.get('aba')) ? params.get('aba') : 'publicacoes';

  const voltar = el('a', { class: 'botao botao--link social-voltar', href: EB.pagina('grupos') }, icone('voltar'), 'Voltar para Grupos');
  function naoEncontrado() {
    limpar(raiz).append(voltar, EB.estadoVazio({ titulo: 'Grupo não encontrado', texto: 'O grupo não existe mais ou o link está incorreto.', mascote: 'arvore', acaoHref: { href: EB.pagina('grupos'), rotulo: 'Ver grupos' } }));
  }
  if (!/^[1-9]\d{0,17}$/.test(id)) { naoEncontrado(); return; }

  async function carregar() {
    const r = await EB.get(`/api/grupos/${id}`);
    if (!r.ok || !r.data.grupo) { naoEncontrado(); return; }
    grupo = r.data.grupo;
    document.title = `${grupo.nome} | EcoBadge`;
    desenhar();
  }

  async function entrar() {
    if (!EB.user) { EB.pedirLogin(); return; }
    const r = await EB.put(`/api/grupos/${grupo.id}/membros`);
    if (!r.ok) { S.erro(r); return; }
    EB.toast(`Você entrou no grupo ${grupo.nome}.`, 'ok'); S.atualizarContadores(); await carregar();
  }
  async function sair() {
    if (!(await EB.confirmar({ titulo: 'Sair do grupo', texto: `Você deixará de publicar e comentar em ${grupo.nome}. Suas publicações continuam no grupo.`, rotuloOk: 'Sair', perigo: true }))) return;
    const r = await EB.del(`/api/grupos/${grupo.id}/membros`);
    if (!r.ok) { S.erro(r); return; }
    EB.toast('Você saiu do grupo.'); S.atualizarContadores(); await carregar();
  }

  function desenhar() {
    const t = S.TEMAS[grupo.tema] || S.TEMAS.outros;
    const acoes = el('div', { class: 'social-acoes' });
    if (!EB.user) acoes.append(S.botao('Entrar para participar', () => EB.pedirLogin(), 'botao'));
    else if (!grupo.participa) acoes.append(S.botao('Entrar no grupo', entrar, 'botao'));
    else if (grupo.papel !== 'criador') acoes.append(S.botao('Sair do grupo', sair, 'botao botao--contorno botao--pequeno'));
    if (EB.user && grupo.papel !== 'criador') acoes.append(S.menuMais([{ rotulo: 'Denunciar grupo', acao: () => S.denunciar({ tipo: 'grupo', alvoId: grupo.id, titulo: 'Denunciar grupo' }) }], 'Mais opções do grupo'));
    const papel = grupo.papel ? el('span', { class: 'etiqueta etiqueta--marrom' }, grupo.papel === 'criador' ? 'Você criou este grupo' : grupo.papel === 'admin' ? 'Você administra este grupo' : 'Você participa') : null;
    const cabeca = el('section', { class: 'grupo-cabeca', 'aria-labelledby': 'grupo-nome' }, S.capa(grupo, 'capa--grande'),
      el('div', { class: 'grupo-cabeca__texto' },
        el('div', { class: 'grupo-cabeca__etiquetas' }, el('span', { class: 'etiqueta' }, icone(t.icone), t.nome), papel),
        el('h1', { id: 'grupo-nome', text: grupo.nome }),
        el('p', { text: grupo.descricao || 'Este grupo ainda não tem descrição.' }),
        el('p', { class: 'campo__ajuda' }, `${S.membros(grupo.membros)} · ${grupo.publicacoes} ${grupo.publicacoes === 1 ? 'publicação' : 'publicações'} · criado por `, el('a', { href: S.linkPessoa(grupo.criador), text: grupo.criador.nome })),
        acoes));
    const aviso = el('p', { class: 'campo__ajuda social-ajuda' }, icone('olho'), S.VISIBILIDADE.grupo);
    const abas = el('div', { class: 'abas social-abas', role: 'tablist', 'aria-label': 'Seções do grupo' },
      ...[['publicacoes', 'Publicações'], ['membros', `Membros (${grupo.membros})`], ['sobre', 'Sobre']].map(([k, tt]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(aba === k), 'aria-controls': 'grupo-painel',
        on: { click: () => { aba = k; const u = new URL(location.href); u.searchParams.set('aba', k); history.replaceState(null, '', u); desenhar(); } } }, tt)));
    const painel = el('div', { role: 'tabpanel', id: 'grupo-painel' });
    limpar(raiz).append(voltar, cabeca, aviso, abas, painel);
    if (aba === 'publicacoes') painelPublicacoes(painel);
    else if (aba === 'membros') painelMembros(painel);
    else painelSobre(painel);
  }

  function painelPublicacoes(painel) {
    if (EB.user && !grupo.participa) painel.append(el('div', { class: 'aviso aviso--atencao' }, icone('info'), el('p', {}, 'Você ainda não participa deste grupo. Entre para publicar e comentar. ', S.botao('Entrar no grupo', entrar, 'botao botao--pequeno'))));
    const area = el('div'); painel.append(area);
    EB.criarFeed({
      raiz: area, grupo, podePublicar: grupo.participa,
      aoPublicar: () => { grupo.publicacoes += 1; },
      vazio: { titulo: 'Este grupo ainda não tem publicações', texto: grupo.participa ? 'Faça a primeira publicação e puxe a conversa.' : 'Entre no grupo e faça a primeira publicação.' },
    });
  }

  async function painelMembros(painel) {
    if (!EB.user) { painel.append(EB.estadoVazio({ titulo: 'Entre para ver os membros', texto: 'A lista de membros só aparece para quem tem conta.', mascote: 'arvore', acaoHref: { href: `${EB.pagina('login')}?voltar=${encodeURIComponent(`grupo.html?id=${grupo.id}&aba=membros`)}`, rotulo: 'Entrar' } })); return; }
    const lista = el('ul', { class: 'membros-lista' }, EB.carregando()); painel.append(lista);
    const r = await EB.get(`/api/grupos/${grupo.id}/membros?limite=50`);
    limpar(lista);
    if (!r.ok) { lista.append(el('li', {}, EB.estadoVazio({ titulo: 'Não foi possível carregar', texto: r.data.mensagem, acao: { rotulo: 'Tentar novamente', aoClicar: () => { limpar(painel); painelMembros(painel); } } }))); return; }
    r.data.membros.forEach((m) => lista.append(linhaMembro(m)));
    if (r.data.proximo) painel.append(el('p', { class: 'campo__ajuda', text: 'Mostrando os primeiros 50 membros.' }));
  }

  function linhaMembro(m) {
    const meuPapel = grupo.papel;
    const acoes = el('div', { class: 'social-acoes' });
    const podeRemover = !m.eu && m.papel !== 'criador' && (meuPapel === 'criador' || (meuPapel === 'admin' && m.papel === 'membro'));
    const li = el('li', { class: 'membro' },
      el('a', { class: 'membro__id', href: S.linkPessoa(m) }, EB.avatar(m), el('span', {}, el('strong', { text: m.eu ? `${m.nome} (você)` : m.nome }), el('small', { text: `${S.ROTULO_PAPEL[m.papel]} · entrou em ${data(m.entrouEm)}` }))),
      m.papel !== 'membro' ? el('span', { class: `etiqueta ${m.papel === 'criador' ? 'etiqueta--marrom' : ''}`, text: m.papel === 'criador' ? 'Criação' : 'Administrador' }) : null, acoes);
    if (meuPapel === 'criador' && !m.eu && m.papel !== 'criador') {
      acoes.append(S.botao(m.papel === 'admin' ? 'Remover administração' : 'Tornar administrador', async () => {
        const papel = m.papel === 'admin' ? 'membro' : 'admin';
        const r = await EB.put(`/api/grupos/${grupo.id}/membros/${m.id}/papel`, { papel });
        if (!r.ok) { S.erro(r); return; }
        EB.toast(papel === 'admin' ? `${m.nome} agora administra o grupo.` : `${m.nome} deixou de administrar o grupo.`, 'ok'); desenhar();
      }));
    }
    if (podeRemover) {
      acoes.append(S.botao('Remover do grupo', async () => {
        if (!(await EB.confirmar({ titulo: 'Remover do grupo', texto: `${m.nome} deixará o grupo e será avisado(a). As publicações dela continuam no grupo.`, rotuloOk: 'Remover', perigo: true }))) return;
        const r = await EB.del(`/api/grupos/${grupo.id}/membros/${m.id}`);
        if (!r.ok) { S.erro(r); return; }
        li.remove(); grupo.membros -= 1; EB.toast('Membro removido.');
      }, 'botao botao--perigo botao--pequeno'));
    }
    return li;
  }

  function painelSobre(painel) {
    painel.append(
      el('section', { class: 'secao' }, el('div', { class: 'secao__titulo' }, el('h2', { text: 'Sobre o grupo' })),
        el('p', { text: grupo.descricao || 'Este grupo ainda não tem descrição.' }),
        el('dl', { class: 'dados dados--triplos' },
          el('div', { class: 'dado' }, el('dt', { text: 'Tema' }), el('dd', { text: S.TEMAS[grupo.tema].nome })),
          el('div', { class: 'dado' }, el('dt', { text: 'Criado em' }), el('dd', { text: data(grupo.criadoEm) })),
          el('div', { class: 'dado' }, el('dt', { text: 'Quem vê' }), el('dd', { text: 'Todas as pessoas' })))),
      el('section', { class: 'secao' }, el('div', { class: 'secao__titulo' }, el('h2', { text: 'Quem pode fazer o quê' })),
        el('div', { class: 'tabela-rolavel' }, el('table', { class: 'tabela-permissoes' },
          el('thead', {}, el('tr', {}, ['Ação', 'Membro', 'Administrador', 'Criação'].map((t) => el('th', { scope: 'col', text: t })))),
          el('tbody', {}, [
            ['Ler publicações e ver o grupo', 'Todos', 'Todos', 'Todos'],
            ['Publicar e comentar', 'Sim', 'Sim', 'Sim'],
            ['Excluir as próprias publicações', 'Sim', 'Sim', 'Sim'],
            ['Excluir publicações e comentários de outras pessoas', 'Não', 'Sim', 'Sim'],
            ['Remover membros comuns', 'Não', 'Sim', 'Sim'],
            ['Editar nome, descrição, tema e imagem', 'Não', 'Sim', 'Sim'],
            ['Remover administradores e nomear novos', 'Não', 'Não', 'Sim'],
            ['Transferir a criação ou excluir o grupo', 'Não', 'Não', 'Sim'],
          ].map((l) => el('tr', {}, el('th', { scope: 'row', text: l[0] }), l.slice(1).map((c) => el('td', { text: c })))))))));
    if (grupo.podeModerar) painel.append(formEditar());
    if (grupo.papel === 'criador') painel.append(zonaCriador());
  }

  function formEditar() {
    const nome = el('input', { id: 'e-nome', minlength: 3, maxlength: 80, required: true, value: grupo.nome });
    const tema = el('select', { id: 'e-tema' }, Object.entries(S.TEMAS).map(([k, t]) => el('option', { value: k, text: t.nome, selected: k === grupo.tema })));
    const desc = el('textarea', { id: 'e-desc', maxlength: 500, rows: 4 }); desc.value = grupo.descricao;
    const img = el('input', { id: 'e-img', type: 'url', maxlength: 2048, placeholder: 'https://exemplo.com/capa.jpg', value: grupo.imagemUrl || '' });
    const erro = el('p', { class: 'campo__erro', role: 'alert' });
    const salvar = el('button', { class: 'botao', type: 'submit' }, 'Salvar alterações');
    const form = el('form', { class: 'formulario', novalidate: true },
      el('div', { class: 'campo' }, el('label', { for: 'e-nome', text: 'Nome do grupo' }), el('div', { class: 'entrada' }, nome)),
      el('div', { class: 'campo' }, el('label', { for: 'e-tema', text: 'Tema' }), el('div', { class: 'entrada' }, tema)),
      el('div', { class: 'campo' }, el('label', { for: 'e-desc', text: 'Descrição' }), el('div', { class: 'entrada' }, desc)),
      el('div', { class: 'campo' }, el('label', { for: 'e-img', text: 'Imagem de capa (link HTTPS, opcional)' }), el('div', { class: 'entrada' }, img)), erro, salvar);
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); erro.textContent = '';
      EB.setBusy(salvar, true, 'Salvando...');
      const r = await EB.put(`/api/grupos/${grupo.id}`, { nome: nome.value, tema: tema.value, descricao: desc.value, imagemUrl: img.value.trim() });
      EB.setBusy(salvar, false);
      if (!r.ok) { erro.textContent = r.data.mensagem || 'Não foi possível salvar.'; return; }
      grupo = r.data.grupo; EB.toast('Informações do grupo atualizadas.', 'ok'); desenhar();
    });
    return el('section', { class: 'secao' }, el('div', { class: 'secao__titulo' }, el('h2', { text: 'Editar informações' })), form);
  }

  function zonaCriador() {
    const seletor = el('select', { id: 'transf-pessoa', 'aria-label': 'Nova pessoa responsável' }, el('option', { value: '', text: 'Carregando membros...' }));
    EB.get(`/api/grupos/${grupo.id}/membros?limite=50`).then((r) => {
      limpar(seletor).append(el('option', { value: '', text: 'Escolha uma pessoa do grupo' }));
      if (r.ok) r.data.membros.filter((m) => !m.eu).forEach((m) => seletor.append(el('option', { value: m.id, text: `${m.nome} (${S.ROTULO_PAPEL[m.papel].toLowerCase()})` })));
    });
    const transferir = S.botao('Transferir criação', async () => {
      if (!seletor.value) { EB.toast('Escolha uma pessoa do grupo.', 'erro'); return; }
      if (!(await EB.confirmar({ titulo: 'Transferir criação', texto: 'A pessoa escolhida passa a ser a criação do grupo e você vira administrador(a). Deseja continuar?', rotuloOk: 'Transferir', perigo: true }))) return;
      const r = await EB.put(`/api/grupos/${grupo.id}/criador`, { usuarioId: seletor.value });
      if (!r.ok) { S.erro(r); return; }
      EB.toast('Criação transferida.', 'ok'); await carregar();
    }, 'botao botao--claro');
    const excluir = S.botao('Excluir grupo', async () => {
      if (!(await EB.confirmar({ titulo: 'Excluir grupo', texto: 'O grupo, as publicações e os comentários dele serão apagados para todas as pessoas. Não dá para desfazer.', rotuloOk: 'Excluir grupo', perigo: true }))) return;
      const r = await EB.del(`/api/grupos/${grupo.id}`);
      if (!r.ok) { S.erro(r); return; }
      EB.toast('Grupo excluído.'); S.atualizarContadores(); location.href = EB.pagina('grupos');
    }, 'botao botao--perigo');
    return el('section', { class: 'secao zona-criador' }, el('div', { class: 'secao__titulo' }, el('h2', { text: 'Responsabilidade pelo grupo' })),
      el('p', { text: 'Quem cria o grupo não pode sair dele. Para deixar o grupo, transfira a criação para outra pessoa que participa.' }),
      el('div', { class: 'campo' }, el('label', { for: 'transf-pessoa', text: 'Nova pessoa responsável' }), el('div', { class: 'entrada' }, seletor)), transferir,
      el('hr'), el('p', { text: 'Excluir apaga o grupo e tudo o que foi publicado nele.' }), excluir);
  }

  carregar();
});
