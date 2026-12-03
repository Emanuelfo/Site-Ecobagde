/* Perfil: progresso, conquistas, histórico e configurações. */
EB.ready(function (usuario) {
  'use strict';
  const { el, qs, limpar, icone } = EB;
  const raiz = qs('#perfil-raiz');
  const mesAno = (iso) => new Date(iso).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  let conquistas = [];
  let leituras = [];

  function notaDe(score) { return score >= 80 ? 'A' : score >= 65 ? 'B' : score >= 50 ? 'C' : score >= 35 ? 'D' : 'E'; }

  function blocoConta() {
    const u = EB.user;
    const n = u.nivel;
    return el('section', { class: 'secao', 'aria-labelledby': 't-conta' },
      el('div', { class: 'conta' },
        el('span', { class: 'avatar avatar--grande' }, (u.nome[0] || '?').toUpperCase()),
        el('div', {}, el('h2', { id: 't-conta', text: u.nome }), el('p', { class: 'campo__ajuda', text: u.email }), el('p', { class: 'campo__ajuda', text: `Membro desde ${mesAno(u.criadoEm)}` })),
        el('button', { class: 'botao botao--claro botao--pequeno', type: 'button', on: { click: editarNome } }, icone('editar'), 'Editar nome')),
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
        el('li', {}, icone('info'), el('div', {}, el('strong', { text: 'Sobre o EcoBadge' }), el('p', { text: 'Versão web 6.0. Projeto das olimpíadas ONDA e OBT.' })), el('a', { class: 'botao botao--claro botao--pequeno', href: `${EB.root()}index.html#sobre`, text: 'Abrir' })),
        el('li', {}, icone('sair'), el('div', {}, el('strong', { text: 'Sair da conta' }), el('p', { text: 'Seus pontos continuam salvos.' })),
          el('button', { class: 'botao botao--contorno botao--pequeno', type: 'button', on: { click: () => EB.confirmar({ titulo: 'Sair da conta', texto: 'Deseja realmente sair?', rotuloOk: 'Sair', perigo: true }).then((ok) => ok && EB.logout()) } }, 'Sair')),
        el('li', { class: 'config__perigo' }, icone('lixeira'), el('div', {}, el('strong', { text: 'Excluir conta' }), el('p', { text: 'Apaga seus dados, pontos, publicações e histórico. Não dá para desfazer.' })),
          el('button', { class: 'botao botao--perigo botao--pequeno', type: 'button', on: { click: excluirConta } }, 'Excluir'))));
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

  function desenhar() {
    limpar(raiz).append(blocoConta(), blocoConquistas(), blocoHistorico(), blocoConfig());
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
