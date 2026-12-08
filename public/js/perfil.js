/* Perfil: progresso, conquistas, histórico e configurações. */
EB.ready(function (usuario) {
  'use strict';
  const { el, qs, limpar, icone } = EB;
  const raiz = qs('#perfil-raiz');
  const S = EB.social;
  S.montarNav('perfil');
  const ABAS = [['publicacoes', 'Publicações'], ['conexoes', 'Conexões'], ['grupos', 'Meus grupos'], ['progresso', 'Progresso'], ['conta', 'Conta e privacidade']];
  let aba = ABAS.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : 'progresso';
  const mesAno = (iso) => new Date(iso).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  let conquistas = [];
  let leituras = [];

  function notaDe(score) { return score >= 80 ? 'A' : score >= 65 ? 'B' : score >= 50 ? 'C' : score >= 35 ? 'D' : 'E'; }

  function blocoConta() {
    const u = EB.user;
    const n = u.nivel;
    return el('section', { class: 'secao', 'aria-labelledby': 't-conta' },
      el('div', { class: 'conta' },
        el('button', { class: 'conta__foto', type: 'button', 'aria-label': 'Alterar foto de perfil', on: { click: editarFoto } }, EB.avatar(u, true), el('span', { text: 'Alterar foto' })),
        el('div', {}, el('h2', { id: 't-conta', text: u.nome }), el('p', { class: 'perfil-publico__bio', text: u.bio || 'Escreva uma apresentação curta para as pessoas saberem quem você é.' }), el('p', { class: 'campo__ajuda', text: `Membro desde ${mesAno(u.criadoEm)}` })),
        el('div', { class: 'social-acoes' },
          el('button', { class: 'botao botao--claro botao--pequeno', type: 'button', on: { click: editarNome } }, icone('editar'), 'Editar nome'),
          el('button', { class: 'botao botao--claro botao--pequeno', type: 'button', on: { click: editarApresentacao } }, icone('editar'), 'Editar apresentação'))),
      el('div', { class: 'faixa-nivel' },
        el('img', { src: EB.mascote('medalha'), alt: '', width: 104, height: 104 }),
        el('div', {}, el('h3', { text: `Nível ${n.numero}: ${n.titulo}` }),
          el('div', { class: 'progresso', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': n.xpParaProximo, 'aria-valuenow': n.xpNoNivel, 'aria-label': 'Progresso no nível', estilo: { '--p': n.progresso } }, el('span')),
          el('small', { text: `${n.xpNoNivel} / ${n.xpParaProximo} XP para o nível ${n.numero + 1}` }))),
      el('dl', { class: 'dados dados--triplos' },
        el('div', { class: 'dado' }, el('dt', { text: 'XP total' }), el('dd', { text: EB.numero(u.xp) })),
        el('div', { class: 'dado' }, el('dt', { text: 'Ecopontos' }), el('dd', { text: EB.numero(u.ecopontos) })),
        el('div', { class: 'dado' }, el('dt', { text: 'Conquistas' }), el('dd', { text: `${conquistas.filter((c) => c.desbloqueada).length} de ${conquistas.length || 8}` }))));
  }

  function blocoConquistas() {
    return el('section', { class: 'secao', 'aria-labelledby': 't-conq' },
      el('div', { class: 'secao__titulo' }, el('h2', { id: 't-conq', text: 'Conquistas' })),
      el('ul', { class: 'conquistas' }, conquistas.map((c) => el('li', { class: `conquista${c.desbloqueada ? ' conquista--ativa' : ''}` },
        el('span', { class: 'conquista__icone' }, icone(c.desbloqueada ? c.icone : 'cadeado')),
        el('div', {}, el('h3', { text: c.titulo }), el('p', { text: c.descricao }),
          el('small', { text: c.desbloqueada ? `Desbloqueada ${EB.tempoRelativo(c.desbloqueadaEm)}` : 'Bloqueada' }))))));
  }

  function blocoHistorico() {
    return el('section', { class: 'secao', 'aria-labelledby': 't-hist' },
      el('div', { class: 'secao__titulo' }, el('h2', { id: 't-hist', text: 'Últimos produtos escaneados' })),
      leituras.length
        ? el('ul', { class: 'historico' }, leituras.map((l) => el('li', { class: 'leitura-item' },
          el('span', { class: `nota nota--${notaDe(l.ecoScore).toLowerCase()}`, text: notaDe(l.ecoScore), 'aria-label': `Nota ${notaDe(l.ecoScore)}` }),
          el('div', {}, el('a', { href: `${EB.pagina('scanner')}?codigo=${encodeURIComponent(l.codigo)}`, text: l.nome }), el('small', { text: `${l.marca ? `${l.marca} · ` : ''}${EB.tempoRelativo(l.criadoEm)}` })),
          el('span', { class: 'leitura-item__xp', text: l.xp > 0 ? `+${l.xp} XP` : '' }))))
        : EB.estadoVazio({ titulo: 'Nenhum produto ainda', texto: 'Escaneie o primeiro produto para ver seu histórico aqui.', acaoHref: { href: EB.pagina('scanner'), rotulo: 'Abrir o scanner' } }));
  }

  function blocoConfig() {
    const u = EB.user;
    const chave = el('button', { class: 'chave', type: 'button', role: 'switch', 'aria-checked': String(u.notificacoes), 'aria-labelledby': 'rot-notif' }, el('span', { class: 'chave__bola' }));
    chave.addEventListener('click', async () => {
      const novo = chave.getAttribute('aria-checked') !== 'true';
      chave.setAttribute('aria-checked', String(novo));
      const r = await EB.put('/api/me/perfil', { notificacoes: novo });
      if (!r.ok) { chave.setAttribute('aria-checked', String(!novo)); EB.toast(r.data.mensagem || 'Não foi possível salvar.', 'erro'); return; }
      EB.atualizarUsuario(r.data.usuario);
      EB.toast(novo ? 'Avisos de pontos ativados.' : 'Avisos de pontos desativados.');
    });
    return el('section', { class: 'secao', 'aria-labelledby': 't-conf' },
      el('div', { class: 'secao__titulo' }, el('h2', { id: 't-conf', text: 'Configurações' })),
      el('ul', { class: 'config' },
        el('li', {}, icone('sino'), el('div', {}, el('strong', { id: 'rot-notif', text: 'Avisos na tela' }), el('p', { text: 'Mostrar alertas ao ganhar pontos, subir de nível e desbloquear conquistas.' })), chave),
        el('li', {}, icone('escudo'), el('div', {}, el('strong', { text: 'Política de privacidade' }), el('p', { text: 'Veja quais dados guardamos e para quê.' })), el('a', { class: 'botao botao--claro botao--pequeno', href: EB.pagina('privacidade'), text: 'Abrir' })),
        el('li', {}, icone('info'), el('div', {}, el('strong', { text: 'Sobre o EcoBadge' }), el('p', { text: 'Versão web 6.0. Projeto das olimpíadas ONDA e OBT.' })), el('a', { class: 'botao botao--claro botao--pequeno', href: EB.pagina('sobre'), text: 'Abrir' })),
        el('li', {}, icone('sair'), el('div', {}, el('strong', { text: 'Sair da conta' }), el('p', { text: 'Seus pontos continuam salvos.' })),
          el('button', { class: 'botao botao--contorno botao--pequeno', type: 'button', on: { click: () => EB.confirmar({ titulo: 'Sair da conta', texto: 'Deseja realmente sair?', rotuloOk: 'Sair', perigo: true }).then((ok) => ok && EB.logout()) } }, 'Sair')),
        el('li', { class: 'config__perigo' }, icone('lixeira'), el('div', {}, el('strong', { text: 'Excluir conta' }), el('p', { text: 'Apaga seus dados, pontos, publicações e histórico. Não dá para desfazer.' })),
          el('button', { class: 'botao botao--perigo botao--pequeno', type: 'button', on: { click: excluirConta } }, 'Excluir'))));
  }

  function editarFoto() {
    let selecionado = EB.user.avatarUrl || null;
    let versao = 0;
    let carregou = true;
    let carregando = false;
    let salvando = false;
    const previa = el('div', { class: 'foto-previa', 'aria-label': 'Prévia da foto de perfil' }, EB.avatar(EB.user, true));
    const erro = el('p', { class: 'campo__erro', role: 'alert', id: 'foto-erro' });
    const status = el('p', { class: 'campo__ajuda', role: 'status' });
    const campo = el('input', { id: 'foto-url', name: 'avatarUrl', type: 'url', maxlength: 2048, placeholder: 'https://exemplo.com/minha-foto.png', 'aria-describedby': 'foto-ajuda foto-erro', value: selecionado && !selecionado.startsWith('/assets/') ? selecionado : '' });
    const salvar = el('button', { class: 'botao', type: 'submit', text: 'Salvar foto' });
    const opcoes = [];
    function selecionar(valor) {
      selecionado = valor;
      const atual = ++versao;
      erro.textContent = '';
      campo.removeAttribute('aria-invalid');
      opcoes.forEach(({ botao, url }) => botao.setAttribute('aria-pressed', String(url === valor)));
      limpar(previa).append(EB.avatar({ ...EB.user, avatarUrl: null }, true));
      carregou = !valor;
      carregando = Boolean(valor);
      salvar.disabled = carregando || salvando;
      status.textContent = valor ? 'Carregando prévia...' : 'Sua inicial será usada como foto.';
      if (!valor) return;
      const imagem = el('img', { alt: '', referrerpolicy: 'no-referrer' });
      const tempo = setTimeout(() => finalizar(false), 12000);
      function finalizar(ok) {
        clearTimeout(tempo);
        if (atual !== versao || !dialogo.isConnected || !carregando) return;
        carregando = false;
        carregou = ok;
        salvar.disabled = !ok || salvando;
        status.textContent = ok ? 'Prévia pronta. Salve para aplicar.' : '';
        if (ok) qs('.avatar', previa).append(imagem);
        else erro.textContent = 'Não foi possível carregar a imagem. Confira o link ou escolha outro avatar.';
      }
      imagem.addEventListener('load', () => finalizar(true), { once: true });
      imagem.addEventListener('error', () => finalizar(false), { once: true });
      imagem.src = valor;
    }
    const grupos = [
      { titulo: 'Avatares femininos', nomes: ['Exploradora', 'Botânica', 'Jardineira', 'Ciclista', 'Ambientalista', 'Pesquisadora'], inicio: 1 },
      { titulo: 'Avatares masculinos', nomes: ['Jardineiro', 'Botânico', 'Explorador', 'Ciclista', 'Voluntário', 'Pesquisador'], inicio: 7 },
    ];
    const galerias = grupos.map((grupo) => el('fieldset', { class: 'foto-grupo' },
      el('legend', { text: grupo.titulo }),
      el('div', { class: 'foto-galeria' }, grupo.nomes.map((nome, i) => {
        const url = `/assets/imagens/avatares/eco-${String(grupo.inicio + i).padStart(2, '0')}.png`;
        const botao = el('button', { type: 'button', class: 'foto-opcao', 'aria-label': `${grupo.titulo}: ${nome}`, 'aria-pressed': String(selecionado === url), on: { click: () => { campo.value = ''; selecionar(url); } } },
          el('img', { src: url, alt: '', width: 80, height: 80 }), el('span', { text: nome }));
        opcoes.push({ botao, url });
        return botao;
      }))));
    campo.addEventListener('input', () => {
      const valor = campo.value.trim();
      if (!valor) { selecionar(null); return; }
      try {
        const url = new URL(valor);
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
        selecionar(url.href);
      } catch (_) {
        selecionar(null);
        carregou = false;
        salvar.disabled = true;
        campo.setAttribute('aria-invalid', 'true');
        status.textContent = '';
        erro.textContent = 'Informe um link HTTPS válido para uma imagem.';
      }
    });
    const form = el('form', { class: 'formulario', novalidate: true },
      el('p', { text: 'Escolha seu mascote favorito ou use o link de uma imagem.' }), previa, ...galerias,
      el('div', { class: 'campo' }, el('label', { for: 'foto-url', text: 'Ou use um link de imagem' }), el('div', { class: 'entrada' }, campo),
        el('p', { id: 'foto-ajuda', class: 'campo__ajuda', text: 'Use um link HTTPS direto e público para a imagem.' }), erro), status,
      el('button', { class: 'botao botao--contorno botao--pequeno', type: 'button', on: { click: () => { campo.value = ''; selecionar(null); } } }, 'Usar minha inicial'),
      el('div', { class: 'dialogo__acoes' }, el('button', { class: 'botao botao--claro', type: 'button', on: { click: () => dialogo.close() } }, 'Cancelar'), salvar));
    const dialogo = el('dialog', { class: 'dialogo-foto', 'aria-labelledby': 'foto-titulo' },
      el('div', { class: 'dialogo__cabeca' }, el('h3', { id: 'foto-titulo', text: 'Alterar foto de perfil' })), el('div', { class: 'dialogo__corpo' }, form));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!carregou || carregando || salvando) return;
      salvando = true;
      const valor = selecionado;
      const controles = Array.from(form.querySelectorAll('button, input'));
      controles.forEach((no) => { no.disabled = true; });
      EB.setBusy(salvar, true, 'Salvando...');
      const r = await EB.put('/api/me/perfil', { avatarUrl: valor });
      salvando = false;
      if (!r.ok) {
        controles.forEach((no) => { no.disabled = false; });
        EB.setBusy(salvar, false);
        erro.textContent = r.data.mensagem || 'Não foi possível salvar a foto.';
        return;
      }
      dialogo.close();
      EB.atualizarUsuario(r.data.usuario);
      desenhar();
      EB.toast('Foto de perfil atualizada.', 'ok');
    });
    dialogo.addEventListener('close', () => { versao++; dialogo.remove(); });
    document.body.append(dialogo);
    dialogo.showModal();
    selecionar(selecionado);
  }

  function editarNome() {
    const campo = el('input', { id: 'novo-nome', name: 'nome', type: 'text', maxlength: 80, autocomplete: 'name', value: EB.user.nome });
    const form = el('form', { class: 'formulario', novalidate: true },
      el('div', { class: 'campo' }, el('label', { for: 'novo-nome', text: 'Nome completo' }), el('div', { class: 'entrada' }, campo), el('span', { class: 'campo__erro', role: 'alert' })),
      el('div', { class: 'dialogo__acoes', 'data-acoes': '' },
        el('button', { class: 'botao botao--claro', type: 'button', on: { click: () => dialogo.close() } }, 'Cancelar'),
        el('button', { class: 'botao', type: 'submit' }, 'Salvar')));
    const dialogo = el('dialog', { aria: { labelledby: 'nome-titulo' } }, el('div', { class: 'dialogo__cabeca' }, el('h3', { id: 'nome-titulo', text: 'Editar nome' })), el('div', { class: 'dialogo__corpo' }, form));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nome = campo.value.trim();
      if (nome.length < 2) { EB.erroDoCampo(campo, 'Informe um nome com ao menos 2 letras.'); return; }
      const botao = qs('button[type="submit"]', form);
      EB.setBusy(botao, true, 'Salvando...');
      const r = await EB.put('/api/me/perfil', { nome });
      EB.setBusy(botao, false);
      if (!r.ok) { EB.erroDoCampo(campo, r.data.mensagem || 'Não foi possível salvar.'); return; }
      dialogo.close();
      EB.atualizarUsuario(r.data.usuario);
      desenhar();
      EB.toast('Nome atualizado.', 'ok');
    });
    dialogo.addEventListener('close', () => dialogo.remove());
    document.body.append(dialogo);
    dialogo.showModal();
    campo.select();
  }

  function excluirConta() {
    const campo = el('input', { id: 'senha-exclusao', name: 'senha', type: 'password', autocomplete: 'current-password', placeholder: 'Sua senha' });
    const form = el('form', { class: 'formulario', novalidate: true },
      el('p', { text: 'Esta ação apaga tudo e não pode ser desfeita. Digite sua senha para confirmar.' }),
      el('div', { class: 'campo' }, el('label', { for: 'senha-exclusao', text: 'Senha' }), el('div', { class: 'entrada' }, campo), el('span', { class: 'campo__erro', role: 'alert' })),
      el('div', { class: 'dialogo__acoes', 'data-acoes': '' },
        el('button', { class: 'botao botao--claro', type: 'button', on: { click: () => dialogo.close() } }, 'Cancelar'),
        el('button', { class: 'botao botao--perigo', type: 'submit' }, 'Excluir minha conta')));
    const dialogo = el('dialog', { aria: { labelledby: 'exc-titulo' } }, el('div', { class: 'dialogo__cabeca' }, el('h3', { id: 'exc-titulo', text: 'Excluir conta' })), el('div', { class: 'dialogo__corpo' }, form));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!campo.value) { EB.erroDoCampo(campo, 'Informe sua senha.'); return; }
      const botao = qs('button[type="submit"]', form);
      EB.setBusy(botao, true, 'Excluindo...');
      const r = await EB.post('/api/me/excluir', { senha: campo.value });
      if (!r.ok) { EB.setBusy(botao, false); EB.erroDoCampo(campo, r.data.mensagem || 'Não foi possível excluir.'); return; }
      window.location.href = `${EB.root()}index.html`;
    });
    dialogo.addEventListener('close', () => dialogo.remove());
    document.body.append(dialogo);
    dialogo.showModal();
    campo.focus();
  }

  /* ---------- Apresentação (bio) ---------- */
  function editarApresentacao() {
    const campo = el('textarea', { id: 'nova-bio', name: 'bio', maxlength: 160, rows: 3, placeholder: 'Ex.: Estudante, começando uma horta em casa.' });
    campo.value = EB.user.bio || '';
    const contagem = el('span', { class: 'contagem', text: `${campo.value.length} / 160` });
    const form = el('form', { class: 'formulario', novalidate: true },
      el('p', { text: 'Sua apresentação é pública: qualquer pessoa com conta pode ler no seu perfil. Não coloque telefone, endereço ou e-mail.' }),
      el('div', { class: 'campo' }, el('label', { for: 'nova-bio', text: 'Apresentação' }), el('div', { class: 'entrada' }, campo), contagem, el('span', { class: 'campo__erro', role: 'alert' })),
      el('div', { class: 'dialogo__acoes', 'data-acoes': '' },
        el('button', { class: 'botao botao--claro', type: 'button', on: { click: () => dialogo.close() } }, 'Cancelar'),
        el('button', { class: 'botao', type: 'submit' }, 'Salvar')));
    const dialogo = el('dialog', { aria: { labelledby: 'bio-titulo' } }, el('div', { class: 'dialogo__cabeca' }, el('h3', { id: 'bio-titulo', text: 'Editar apresentação' })), el('div', { class: 'dialogo__corpo' }, form));
    campo.addEventListener('input', () => { contagem.textContent = `${campo.value.length} / 160`; });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const botao = qs('button[type="submit"]', form);
      EB.setBusy(botao, true, 'Salvando...');
      const r = await EB.put('/api/me/perfil', { bio: campo.value });
      EB.setBusy(botao, false);
      if (!r.ok) { EB.erroDoCampo(campo, r.data.mensagem || 'Não foi possível salvar.'); return; }
      dialogo.close(); EB.atualizarUsuario(r.data.usuario); desenhar(); EB.toast('Apresentação atualizada.', 'ok');
    });
    dialogo.addEventListener('close', () => dialogo.remove());
    document.body.append(dialogo); dialogo.showModal(); campo.focus();
  }

  /* ---------- Seções sociais do meu perfil ---------- */
  function secaoPublicacoes() {
    const area = el('div');
    EB.criarFeed({ raiz: area, autorId: EB.user.id, podePublicar: false, filtros: false,
      vazio: { titulo: 'Você ainda não publicou', texto: 'Suas publicações na comunidade geral e nos grupos aparecem aqui.', acaoHref: { href: EB.pagina('comunidade'), rotulo: 'Publicar na comunidade' } } });
    return el('section', { class: 'secao' }, el('p', { class: 'campo__ajuda social-ajuda' }, icone('olho'), 'Publicações na comunidade geral são públicas. As de grupos ficam visíveis a quem puder ler o grupo.'), area);
  }

  function secaoConexoes() {
    const cab = () => el('div', { class: 'secao__titulo' }, el('h2', { text: 'Minhas conexões' }));
    const caixa = el('section', { class: 'secao' }, cab(), EB.carregando());
    S.atualizarContadores().then((r) => {
      const d = r || EB.resumoSocial || {};
      const itens = [['amigos', 'Amigos', d.amigos], ['recebidos', 'Pedidos recebidos', d.recebidos], ['enviados', 'Pedidos enviados', d.enviados], ['seguindo', 'Seguindo', d.seguindo], ['bloqueados', 'Pessoas bloqueadas', null]];
      limpar(caixa).append(cab(),
        el('p', { class: 'campo__ajuda', text: 'Sua lista de amigos e de pedidos é privada: só você vê.' }),
        el('ul', { class: 'conexoes' }, itens.map(([k, rotulo, n]) => el('li', {}, el('a', { href: S.url('pessoas', { aba: k }) }, el('span', { text: rotulo }), n != null ? el('b', { text: String(n || 0) }) : icone('voltar', 'ico--seta'))))),
        el('a', { class: 'botao', href: EB.pagina('pessoas') }, icone('usuarios'), 'Abrir Pessoas e amizades'));
    });
    return caixa;
  }

  function secaoGrupos() {
    const cab = () => el('div', { class: 'secao__titulo' }, el('h2', { text: 'Meus grupos' }), el('a', { href: EB.pagina('grupo-novo'), text: 'Criar grupo' }));
    const caixa = el('section', { class: 'secao' }, cab(), EB.carregando());
    EB.get('/api/grupos?escopo=meus&limite=50').then((r) => {
      limpar(caixa).append(cab());
      if (!r.ok) { caixa.append(el('p', { text: r.data.mensagem || 'Não foi possível carregar seus grupos.' })); return; }
      if (!r.data.grupos.length) { caixa.append(EB.estadoVazio({ titulo: 'Você ainda não participa de grupos', texto: 'Entre em um grupo de sustentabilidade ou crie o seu.', mascote: 'arvore', acaoHref: { href: S.url('grupos', { aba: 'descobrir' }), rotulo: 'Descobrir grupos' } })); return; }
      caixa.append(el('div', { class: 'social-lista' }, r.data.grupos.map((g) => el('a', { class: 'grupo-mini', href: S.linkGrupo(g.id) }, S.capa(g, 'capa--mini'),
        el('span', {}, el('strong', { text: g.nome }), el('small', { text: `${S.TEMAS[g.tema].nome} · ${S.membros(g.membros)}${g.papel === 'criador' ? ' · você criou' : g.papel === 'admin' ? ' · você administra' : ''}` }))))));
    });
    return caixa;
  }

  function secaoPrivacidade() {
    return el('section', { class: 'secao' }, el('div', { class: 'secao__titulo' }, el('h2', { text: 'Quem vê o quê' })),
      el('ul', { class: 'privacidade-lista' },
        el('li', {}, el('strong', { text: 'Público para quem tem conta: ' }), 'nome abreviado (ex.: "Ana S."), foto, apresentação, nível e grupos.'),
        el('li', {}, el('strong', { text: 'Público, mesmo sem conta: ' }), 'publicações na comunidade geral e em grupos.'),
        el('li', {}, el('strong', { text: 'Só você vê: ' }), 'e-mail, lista de amigos, pedidos enviados e recebidos, quem você segue e quem você bloqueou.'),
        el('li', {}, el('strong', { text: 'Nunca coletamos: ' }), 'localização precisa. Os pontos de coleta usam sua posição só no navegador, quando você pede.')),
      el('p', { class: 'campo__ajuda', text: `E-mail da conta: ${EB.user.email}. Ele nunca aparece para outras pessoas.` }));
  }

  function desenhar() {
    const abas = el('div', { class: 'abas social-abas', role: 'tablist', 'aria-label': 'Seções do meu perfil' },
      ABAS.map(([k, t]) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(k === aba), 'aria-controls': 'perfil-painel',
        on: { click: () => { aba = k; history.replaceState(null, '', `#${k}`); desenhar(); } } }, t)));
    const painel = el('div', { role: 'tabpanel', id: 'perfil-painel' });
    if (aba === 'publicacoes') painel.append(secaoPublicacoes());
    else if (aba === 'conexoes') painel.append(secaoConexoes());
    else if (aba === 'grupos') painel.append(secaoGrupos());
    else if (aba === 'progresso') painel.append(blocoConquistas(), blocoHistorico());
    else painel.append(secaoPrivacidade(), blocoConfig());
    limpar(raiz).append(blocoConta(), abas, painel);
  }

  (async function iniciar() {
    raiz.append(EB.carregando());
    const [c, h] = await Promise.all([EB.get('/api/conquistas'), EB.get('/api/me/leituras?limite=10')]);
    conquistas = c.ok ? c.data.conquistas : [];
    leituras = h.ok ? h.data.leituras : [];
    desenhar();
  })();
  void usuario;
});
