/* Montagem da navegação lateral, da barra inferior (celular), do topo e do rodapé. */
(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;

  const ITENS = [
    { id: 'scanner', rotulo: 'Scanner', icone: 'scanner' },
    { id: 'comunidade', rotulo: 'Comunidade', icone: 'usuarios' },
    { id: 'jogos', rotulo: 'Jogos', icone: 'jogos' },
    { id: 'cupons', rotulo: 'Cupons', icone: 'ingresso' },
    { id: 'ranking', rotulo: 'Ranking', icone: 'ranking' },
    { id: 'pontos-de-coleta', rotulo: 'Pontos de coleta', icone: 'mapa' },
    { id: 'dicas', rotulo: 'Dicas', icone: 'dica' },
    { id: 'perfil', rotulo: 'Perfil', icone: 'perfil' },
  ];
  const NA_BARRA = ['scanner', 'comunidade', 'jogos', 'cupons'];

  function link(item, classe) {
    const atual = (document.body.dataset.nav || EB.paginaAtual()) === item.id;
    return el('a', { class: classe, href: EB.pagina(item.id), 'aria-current': atual ? 'page' : false },
      icone(item.icone), el('span', { text: item.rotulo }));
  }

  function voltarParam() {
    const atual = window.location.pathname.split('/').pop() + window.location.search;
    return `?voltar=${encodeURIComponent(atual)}`;
  }

  function sair() {
    EB.confirmar({ titulo: 'Sair da conta', texto: 'Deseja realmente sair? Seus pontos e conquistas continuam salvos na sua conta.', rotuloOk: 'Sair', perigo: true })
      .then((ok) => { if (ok) EB.logout(); });
  }

  function blocoUsuario() {
    const u = EB.user;
    if (!u) {
      return el('div', { class: 'nav__rodape' },
        el('a', { class: 'botao botao--cheio', href: EB.pagina('login') + voltarParam() }, 'Entrar'),
        el('a', { class: 'botao botao--contorno botao--cheio', href: EB.pagina('criar-conta') + voltarParam() }, 'Criar conta'));
    }
    return el('div', { class: 'nav__rodape' },
      el('a', { class: 'nav__notificacoes', href: EB.pagina('notificacoes') }, icone('sino'), el('span', { text: 'Notificações' }),
        el('b', { class: 'contador', hidden: true, dataset: { contador: 'naoLidas' }, 'aria-hidden': 'true' })),
      el('a', { class: 'nav__usuario', href: EB.pagina('perfil') },
        EB.avatar(u),
        el('span', {}, el('strong', { text: u.nome }), el('span', { text: `Nível ${u.nivel.numero} · ${EB.numero(u.xp)} XP` }))),
      el('button', { class: 'botao botao--contorno botao--cheio botao--pequeno', type: 'button', on: { click: sair } }, icone('sair'), 'Sair'));
  }

  function abrirMais() {
    const lista = el('ul', { class: 'nav__lista' }, ITENS.filter((i) => !NA_BARRA.includes(i.id)).map((i) => el('li', {}, link(i, 'nav__item'))));
    const acoes = EB.user
      ? el('button', { class: 'botao botao--perigo botao--cheio', type: 'button', on: { click: () => { dialogo.close(); sair(); } } }, icone('sair'), 'Sair da conta')
      : el('div', { class: 'formulario' },
        el('a', { class: 'botao botao--cheio', href: EB.pagina('login') + voltarParam() }, 'Entrar'),
        el('a', { class: 'botao botao--contorno botao--cheio', href: EB.pagina('criar-conta') + voltarParam() }, 'Criar conta'));
    const dialogo = el('dialog', { aria: { labelledby: 'mais-titulo' } },
      el('div', { class: 'dialogo__cabeca' },
        el('h3', { id: 'mais-titulo', text: 'Mais opções' }),
        el('button', { class: 'botao-icone', type: 'button', 'aria-label': 'Fechar', on: { click: () => dialogo.close() } }, icone('x'))),
      el('div', { class: 'dialogo__corpo' }, lista, acoes));
    dialogo.addEventListener('close', () => dialogo.remove());
    dialogo.addEventListener('click', (e) => { if (e.target === dialogo) dialogo.close(); });
    document.body.append(dialogo);
    dialogo.showModal();
  }

  function montarNav(host) {
    limpar(host);
    host.append(
      el('div', { class: 'nav__lateral' },
        el('a', { class: 'nav__marca', href: EB.pagina('scanner'), 'aria-label': 'EcoBadge, ir para o scanner' },
          el('img', { class: 'marca__logo', src: EB.imagem('logo-ecobadge-horizontal.svg'), alt: 'EcoBadge', width: 204, height: 44 })),
        el('ul', { class: 'nav__lista' }, ITENS.map((i) => el('li', {}, link(i, 'nav__item')))),
        blocoUsuario()),
      el('div', { class: 'nav__inferior' },
        ITENS.filter((i) => NA_BARRA.includes(i.id)).map((i) => link(i, '')),
        el('button', { type: 'button', 'aria-label': 'Mais opções', on: { click: abrirMais } }, icone('mais'), el('span', { text: 'Mais' }))));
  }

  function montarTopo(host) {
    limpar(host);
    host.append(el('a', { class: 'topo__marca', href: EB.pagina('scanner') },
      el('img', { class: 'marca__logo', src: EB.imagem('logo-ecobadge-horizontal.svg'), alt: 'EcoBadge', width: 204, height: 44 })));
    const acoes = el('div', { class: 'topo__acoes' });
    if (EB.user) {
      acoes.append(el('a', { class: 'sino-link', href: EB.pagina('notificacoes'), 'aria-label': 'Notificações' },
        icone('sino'), el('b', { class: 'contador', hidden: true, dataset: { contador: 'naoLidas' }, 'aria-hidden': 'true' })));
      acoes.append(el('a', { class: 'pontos-pilula', href: EB.pagina('perfil'), 'aria-label': `${EB.user.xp} XP. Abrir perfil`, dataset: { xp: '1' } },
        icone('raio'), el('span', { text: `${EB.numero(EB.user.xp)} XP` })));
    } else {
      acoes.append(el('a', { class: 'botao botao--pequeno topo__entrar', href: EB.pagina('login') + voltarParam() }, 'Entrar'));
    }
    host.append(acoes);
  }

  function montarRodape(host) {
    limpar(host);
    host.append(
      el('span', { text: 'EcoBadge · versão web 6.0 · feito com consciência' }),
      el('span', {}, el('a', { href: EB.pagina('privacidade'), text: 'Política de privacidade' }), ' · ', el('a', { href: EB.pagina('sobre'), text: 'Sobre o EcoBadge' })));
  }

  // Números do sino e dos espaços sociais (pedidos recebidos, avisos não lidos).
  EB.atualizarContadores = async function atualizarContadores() {
    if (!EB.user) return null;
    const r = await EB.get('/api/social/resumo');
    if (!r.ok) return null;
    EB.resumoSocial = r.data;
    EB.qsa('[data-contador]').forEach((no) => {
      const n = Number(r.data[no.dataset.contador] || 0);
      no.textContent = n > 99 ? '99+' : String(n);
      no.hidden = n === 0;
      if (no.dataset.contador === 'naoLidas') {
        const pai = no.closest('a');
        if (pai) pai.setAttribute('aria-label', n ? `Notificações: ${n} não lidas` : 'Notificações');
      }
    });
    document.dispatchEvent(new CustomEvent('eb:resumo', { detail: r.data }));
    return r.data;
  };

  EB.montarShell = function montarShell() {
    const nav = qs('[data-component="nav"]');
    const topo = qs('[data-component="topo"]');
    const rodape = qs('[data-component="footer"]');
    if (nav) montarNav(nav);
    if (topo) montarTopo(topo);
    if (rodape) montarRodape(rodape);
    if (EB.user) EB.atualizarContadores();
  };

  // Mantém o XP do topo e o nome do menu sincronizados quando a pontuação muda.
  document.addEventListener('eb:usuario', () => {
    const nav = qs('[data-component="nav"]');
    const topo = qs('[data-component="topo"]');
    if (nav) montarNav(nav);
    if (topo) montarTopo(topo);
  });
})();
