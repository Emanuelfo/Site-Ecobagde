/* Núcleo da parte social: navegação entre os espaços, ações de pessoa, denúncia e notificações.
   Um único lugar define o que cada botão faz, para que todas as páginas se comportem igual. */
(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;
  const S = (EB.social = {});

  /* ---------- Temas de grupos ---------- */
  S.TEMAS = {
    reciclagem: { nome: 'Reciclagem', icone: 'reciclar' },
    compostagem: { nome: 'Compostagem', icone: 'folha' },
    hortas: { nome: 'Hortas', icone: 'broto' },
    'consumo-consciente': { nome: 'Consumo consciente', icone: 'sacola' },
    preservacao: { nome: 'Preservação ambiental', icone: 'arvore' },
    outros: { nome: 'Outros temas', icone: 'gota' },
  };
  S.ROTULO_PAPEL = { criador: 'Criação', admin: 'Administração', membro: 'Membro' };

  /* ---------- Textos de visibilidade: quem pode ver cada conteúdo ---------- */
  S.VISIBILIDADE = {
    geral: 'Visível para qualquer pessoa, mesmo sem conta.',
    grupo: 'Grupo público: qualquer pessoa pode ler. Só quem participa publica e comenta.',
    perfil: 'Nome abreviado, foto, apresentação e publicações são públicos. E-mail e lista de amigos nunca aparecem.',
  };

  const url = (pagina, params) => {
    const q = new URLSearchParams(params || {}).toString();
    return `${EB.pagina(pagina)}${q ? `?${q}` : ''}`;
  };
  S.url = url;
  S.linkPessoa = (p) => (EB.user && String(p.id) === String(EB.user.id) ? EB.pagina('perfil') : url('pessoa', { id: p.id }));
  S.linkGrupo = (id) => url('grupo', { id });

  /* ---------- Navegação entre os quatro espaços ---------- */
  const ESPACOS = [
    { id: 'comunidade', rotulo: 'Comunidade geral', icone: 'balao', pagina: 'comunidade' },
    { id: 'pessoas', rotulo: 'Pessoas e amizades', icone: 'usuarios', pagina: 'pessoas', contador: 'recebidos' },
    { id: 'grupos', rotulo: 'Grupos', icone: 'folha', pagina: 'grupos' },
    { id: 'perfil', rotulo: 'Meu perfil', icone: 'perfil', pagina: 'perfil' },
  ];
  S.montarNav = function montarNav(espaco) {
    const host = qs('#social-nav');
    if (!host) return;
    limpar(host).append(...ESPACOS.map((e) => el('a', { href: EB.pagina(e.pagina), class: 'social-nav__item', 'aria-current': e.id === espaco ? 'page' : false },
      icone(e.icone), el('span', { text: e.rotulo }),
      e.contador ? el('b', { class: 'contador', hidden: true, dataset: { contador: e.contador }, 'aria-hidden': 'true' }) : null)));
    host.setAttribute('aria-label', 'Espaços da comunidade');
    if (EB.user) EB.atualizarContadores();
  };

  S.atualizarContadores = () => EB.atualizarContadores();

  S.erro = (r) => EB.toast((r && r.data && r.data.mensagem) || 'Não foi possível concluir. Tente novamente.', 'erro');

  /* ---------- Cabeçalho de página social ---------- */
  S.cabecalho = function cabecalho({ titulo, texto, acao }) {
    return el('header', { class: 'pagina-cabeca social-cabeca' }, el('div', {}, el('h1', { text: titulo }), texto ? el('p', { text: texto }) : null), acao || null);
  };

  /* ---------- Elementos reutilizáveis ---------- */
  S.botao = function botao(texto, acao, classe = 'botao botao--claro botao--pequeno', extra = {}) {
    const b = el('button', { type: 'button', class: classe, ...extra }, texto);
    b.addEventListener('click', async () => {
      if (b.disabled) return;
      b.disabled = true;
      try { await acao(b); } finally { if (b.isConnected) b.disabled = false; }
    });
    return b;
  };

  S.capa = function capa(grupo, classe = '') {
    const tema = S.TEMAS[grupo.tema] || S.TEMAS.outros;
    const no = el('div', { class: `capa capa--${S.TEMAS[grupo.tema] ? grupo.tema : 'outros'} ${classe}`.trim(), 'aria-hidden': 'true' }, icone(tema.icone));
    if (grupo.imagemUrl) {
      const img = el('img', { src: grupo.imagemUrl, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
      img.addEventListener('error', () => img.remove());
      no.append(img);
    }
    return no;
  };

  S.membros = (n) => `${n} ${n === 1 ? 'membro' : 'membros'}`;

  /* ---------- Menu "Mais" (bloquear e denunciar) ---------- */
  document.addEventListener('click', (e) => { EB.qsa('.mais-menu[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; }); });
  S.menuMais = function menuMais(itens, rotulo = 'Mais opções') {
    const lista = itens.filter(Boolean);
    if (!lista.length) return null;
    const detalhes = el('details', { class: 'mais-menu' },
      el('summary', { 'aria-label': rotulo, class: 'botao-icone' }, icone('mais')),
      el('div', { class: 'mais-menu__lista' }, lista.map((i) => el('button', {
        type: 'button', class: i.perigo ? 'mais-menu__perigo' : '', on: { click: () => { detalhes.open = false; i.acao(); } },
      }, i.rotulo))));
    detalhes.addEventListener('keydown', (e) => { if (e.key === 'Escape') { detalhes.open = false; qs('summary', detalhes).focus(); } });
    return detalhes;
  };

  /* ---------- Denúncia: um único diálogo, curto ---------- */
  const MOTIVOS = [
    ['spam', 'Spam ou propaganda'], ['assedio', 'Assédio ou ofensa'], ['odio', 'Discurso de ódio'],
    ['falso', 'Informação falsa'], ['improprio', 'Conteúdo impróprio'], ['outro', 'Outro motivo'],
  ];
  S.denunciar = function denunciar({ tipo, alvoId, titulo, aoEnviar }) {
    const motivo = el('select', { id: 'den-motivo', required: true }, el('option', { value: '', text: 'Escolha um motivo' }), MOTIVOS.map(([v, t]) => el('option', { value: v, text: t })));
    const detalhes = el('textarea', { id: 'den-detalhes', maxlength: 300, rows: 3, placeholder: 'Opcional: conte o que aconteceu.' });
    const erro = el('p', { class: 'campo__erro', role: 'alert' });
    const enviar = el('button', { class: 'botao botao--perigo', type: 'submit' }, 'Enviar denúncia');
    const form = el('form', { class: 'formulario', novalidate: true },
      el('p', { text: 'A denúncia é confidencial: a outra pessoa não sabe quem denunciou. O conteúdo deixa de aparecer para você.' }),
      el('div', { class: 'campo' }, el('label', { for: 'den-motivo', text: 'Motivo' }), el('div', { class: 'entrada' }, motivo)),
      el('div', { class: 'campo' }, el('label', { for: 'den-detalhes', text: 'Detalhes' }), el('div', { class: 'entrada' }, detalhes)), erro,
      el('div', { class: 'dialogo__acoes', 'data-acoes': '' }, el('button', { class: 'botao botao--claro', type: 'button', on: { click: () => dialogo.close() } }, 'Cancelar'), enviar));
    const dialogo = el('dialog', { aria: { labelledby: 'den-titulo' } },
      el('div', { class: 'dialogo__cabeca' }, el('h3', { id: 'den-titulo', text: titulo || 'Denunciar' })), el('div', { class: 'dialogo__corpo' }, form));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!motivo.value) { erro.textContent = 'Escolha um motivo.'; motivo.focus(); return; }
      EB.setBusy(enviar, true, 'Enviando...');
      const r = await EB.post('/api/denuncias', { tipo, alvoId: String(alvoId), motivo: motivo.value, detalhes: detalhes.value });
      EB.setBusy(enviar, false);
      if (!r.ok) { erro.textContent = r.data.mensagem || 'Não foi possível enviar.'; return; }
      dialogo.close();
      EB.toast('Denúncia enviada. Obrigado por cuidar da comunidade.', 'ok');
      if (aoEnviar) aoEnviar();
    });
    dialogo.addEventListener('close', () => dialogo.remove());
    document.body.append(dialogo);
    dialogo.showModal();
    motivo.focus();
  };

  S.bloquear = async function bloquear(pessoa, aoBloquear) {
    const ok = await EB.confirmar({
      titulo: `Bloquear ${pessoa.nome}?`,
      texto: 'Vocês deixam de se ver na comunidade, a amizade e o seguir são desfeitos e nenhuma das duas pessoas pode enviar pedidos. Você pode desbloquear em Pessoas e amizades.',
      rotuloOk: 'Bloquear', perigo: true,
    });
    if (!ok) return;
    const r = await EB.put(`/api/pessoas/${pessoa.id}/bloqueio`);
    if (!r.ok) { S.erro(r); return; }
    EB.toast(`${pessoa.nome} foi bloqueado.`, 'ok');
    S.atualizarContadores();
    if (aoBloquear) aoBloquear();
  };

  /* ---------- Ações de relacionamento com uma pessoa ---------- */
  const TEXTO_AMIZADE = { nenhuma: '', enviado: 'Pedido de amizade enviado', recebido: 'Quer ser seu amigo', amigos: 'Vocês são amigos' };
  S.estadoAmizade = (p) => TEXTO_AMIZADE[p.amizade] || '';

  // Retorna { estado, acoes }: o estado é um texto visível; acoes são os botões do próximo passo.
  S.acoesPessoa = function acoesPessoa(p, { aoMudar, completo = true } = {}) {
    const estado = el('span', { class: `estado estado--${p.amizade}`, role: 'status' });
    const acoes = el('div', { class: 'social-acoes' });
    const mudou = (acao) => { desenhar(); S.atualizarContadores(); if (aoMudar) aoMudar(acao, p); };
    async function chamar(metodo, caminho, depois) {
      const r = await EB[metodo](`/api/pessoas/${p.id}/${caminho}`, metodo === 'post' ? {} : undefined);
      if (!r.ok) { S.erro(r); return; }
      depois(r.data);
    }
    function desenhar() {
      limpar(acoes);
      estado.className = `estado estado--${p.amizade}`;
      estado.textContent = S.estadoAmizade(p);
      estado.hidden = !estado.textContent;
      if (p.amizade === 'nenhuma') acoes.append(S.botao('Adicionar amizade', () => chamar('post', 'amizade', (d) => { p.amizade = d.amizade || 'enviado'; mudou('pediu'); }), 'botao botao--pequeno'));
      if (p.amizade === 'recebido') acoes.append(
        S.botao('Aceitar', () => chamar('put', 'amizade', () => { p.amizade = 'amigos'; mudou('aceitou'); }), 'botao botao--pequeno'),
        S.botao('Recusar', () => chamar('del', 'amizade', () => { p.amizade = 'nenhuma'; mudou('recusou'); })));
      if (p.amizade === 'enviado') acoes.append(S.botao('Cancelar pedido', () => chamar('del', 'amizade', () => { p.amizade = 'nenhuma'; mudou('cancelou'); })));
      if (p.amizade === 'amigos') acoes.append(S.botao('Desfazer amizade', async () => {
        if (!(await EB.confirmar({ titulo: 'Desfazer amizade', texto: `Deseja desfazer a amizade com ${p.nome}?`, rotuloOk: 'Desfazer', perigo: true }))) return;
        await chamar('del', 'amizade', () => { p.amizade = 'nenhuma'; mudou('desfez'); });
      }));
      if (completo) {
        acoes.append(S.botao(p.seguindo ? 'Deixar de seguir' : 'Seguir', () => chamar(p.seguindo ? 'del' : 'put', 'seguir', () => { p.seguindo = !p.seguindo; mudou('seguiu'); }),
          `botao botao--pequeno ${p.seguindo ? 'botao--contorno' : 'botao--claro'}`, { 'aria-pressed': String(p.seguindo) }));
        acoes.append(S.menuMais([
          { rotulo: 'Denunciar pessoa', acao: () => S.denunciar({ tipo: 'pessoa', alvoId: p.id, titulo: `Denunciar ${p.nome}` }) },
          { rotulo: 'Bloquear pessoa', perigo: true, acao: () => S.bloquear(p, () => { if (aoMudar) aoMudar('bloqueou', p); }) },
        ], `Mais opções para ${p.nome}`));
      }
    }
    desenhar();
    return { estado, acoes };
  };

  // Cartão de pessoa usado em listas (Descobrir, Amigos, Pedidos, Seguindo).
  S.cartaoPessoa = function cartaoPessoa(p, { aoMudar, mostrarEm } = {}) {
    const { estado, acoes } = S.acoesPessoa(p, { aoMudar: (acao) => { if (aoMudar) aoMudar(acao, p, cartao); } });
    const cartao = el('article', { class: 'social-cartao pessoa-cartao' },
      el('a', { class: 'pessoa-cartao__id', href: S.linkPessoa(p), 'aria-label': `Ver perfil de ${p.nome}` }, EB.avatar(p, true), el('span', {}, el('strong', { text: p.nome }), p.gruposEmComum ? el('small', { text: `${p.gruposEmComum} ${p.gruposEmComum === 1 ? 'grupo' : 'grupos'} em comum` }) : null)),
      p.bio ? el('p', { class: 'pessoa-cartao__bio', text: p.bio }) : null, estado, acoes);
    void mostrarEm;
    return cartao;
  };

  /* ---------- Notificações: texto e destino ---------- */
  S.descreverNotificacao = function descreverNotificacao(n) {
    const quem = n.ator ? n.ator.nome : 'Alguém';
    const grupo = n.grupo ? n.grupo.nome : 'um grupo';
    const g = n.grupo ? S.linkGrupo(n.grupo.id) : EB.pagina('grupos');
    switch (n.tipo) {
      case 'amizade_pedido': return { quem, texto: 'enviou um pedido de amizade.', href: n.ator ? url('pessoa', { id: n.ator.id }) : EB.pagina('pessoas') };
      case 'amizade_aceita': return { quem, texto: 'aceitou o seu pedido de amizade.', href: n.ator ? url('pessoa', { id: n.ator.id }) : EB.pagina('pessoas') };
      case 'comentario': return { quem, texto: 'comentou na sua publicação.', href: n.publicacaoId ? url('comunidade', { publicacao: n.publicacaoId }) : EB.pagina('comunidade') };
      case 'grupo_entrada': return { quem, texto: `entrou no grupo ${grupo}.`, href: g };
      case 'grupo_papel': return {
        quem, href: g,
        texto: n.detalhe === 'admin' ? `tornou você administrador do grupo ${grupo}.` : n.detalhe === 'criador' ? `passou a criação do grupo ${grupo} para você.` : `retirou a sua administração no grupo ${grupo}.`,
      };
      case 'grupo_removido': return { quem: 'Você', texto: `foi removido do grupo ${grupo} por quem modera.`, href: EB.pagina('grupos') };
      case 'conteudo_removido': return { quem: 'Um conteúdo seu', texto: `foi removido do grupo ${grupo} por quem modera.`, href: g };
      default: return { quem, texto: 'tem uma novidade para você.', href: EB.pagina('comunidade') };
    }
  };

  document.addEventListener('eb:atualizar-social', () => S.atualizarContadores());
})();
