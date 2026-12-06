/* Infraestrutura compartilhada: API, sessão, DOM, ícones, avisos e diálogos.
   Define o objeto global EB (equivalente ao NP do Nexa Quest). Scripts clássicos, sem módulos. */
(function () {
  'use strict';

  const EB = (window.EB = { user: null, sessaoErro: false });

  /* ---------- Caminhos ---------- */
  EB.root = () => document.body.dataset.root || '';
  EB.pagina = (nome) => `${EB.root()}paginas/${nome}.html`;
  EB.asset = (caminho) => `${EB.root()}assets/${caminho}`;
  EB.imagem = (nome) => EB.asset(`imagens/${nome}`);
  EB.mascote = (tipo) => EB.imagem({ medalha: 'eco-medalha.png', arvore: 'eco-arvore.png' }[tipo] || 'eco-mascote.png');
  EB.paginaAtual = () => document.body.dataset.page || '';

  /* ---------- DOM ---------- */
  EB.qs = (seletor, base) => (base || document).querySelector(seletor);
  EB.qsa = (seletor, base) => Array.from((base || document).querySelectorAll(seletor));

  // el('div', { class: 'x', dataset: {a: 1}, on: { click: fn }, aria: { label: 'y' } }, 'texto', outroNo)
  EB.el = function el(tag, atributos, ...filhos) {
    const no = document.createElement(tag);
    Object.entries(atributos || {}).forEach(([chave, valor]) => {
      if (valor === false || valor == null) return;
      if (chave === 'class') no.className = valor;
      else if (chave === 'text') no.textContent = valor;
      else if (chave === 'dataset') Object.assign(no.dataset, valor);
      else if (chave === 'on') Object.entries(valor).forEach(([ev, fn]) => no.addEventListener(ev, fn));
      else if (chave === 'aria') Object.entries(valor).forEach(([k, v]) => no.setAttribute(`aria-${k}`, v));
      else if (chave === 'estilo') Object.entries(valor).forEach(([k, v]) => no.style.setProperty(k, v));
      else no.setAttribute(chave, valor === true ? '' : valor);
    });
    filhos.flat().forEach((f) => {
      if (f == null || f === false) return;
      no.append(f instanceof Node ? f : document.createTextNode(String(f)));
    });
    return no;
  };

  EB.limpar = (no) => { while (no.firstChild) no.removeChild(no.firstChild); return no; };

  /* ---------- Ícones (SVG em linha, traço de 24 px) ---------- */
  const ICONES = {
    scanner: 'M4 8V5a1 1 0 0 1 1-1h3 M16 4h3a1 1 0 0 1 1 1v3 M20 16v3a1 1 0 0 1-1 1h-3 M8 20H5a1 1 0 0 1-1-1v-3 M7 12h10',
    usuarios: 'M16 19v-1a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v1 M10 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M20 19v-1a3 3 0 0 0-2.2-2.9 M15.5 5.2a3 3 0 0 1 0 5.6',
    jogos: 'M7 8h10a4 4 0 0 1 4 4v2a3 3 0 0 1-5.2 2L14.5 15h-5l-1.3 1A3 3 0 0 1 3 14v-2a4 4 0 0 1 4-4z M8 10.5v3 M6.5 12h3 M16 11h.01 M18 13h.01',
    ingresso: 'M3 9V7a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v2a2.5 2.5 0 0 0 0 6v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-2a2.5 2.5 0 0 0 0-6z M14 6v12',
    perfil: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4.5 20a7.5 7.5 0 0 1 15 0',
    ranking: 'M3 20h18 M4 20v-6h5v6 M9.5 20V6h5v14 M15 20v-9h5v9',
    mapa: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
    dica: 'M9 18h6 M10 21h4 M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z',
    folha: 'M5 19c0-8 5-14 15-14 0 10-6 15-14 15 M5 19c2-5 5-8 9-10',
    broto: 'M12 21v-9 M12 12c0-4-3-6-7-6 0 4 3 6 7 6 M12 14c0-3 2.5-5 6-5 0 3-2.5 5-6 5',
    coracao: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
    balao: 'M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4A8 8 0 1 1 20 12z',
    compartilhar: 'M12 15V4 M8 8l4-4 4 4 M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7',
    enviar: 'M4 12l16-8-6 16-2.5-6.5z M11.5 13.5L20 4',
    check: 'M5 12.5l4.5 4.5L19 7',
    x: 'M6 6l12 12 M18 6L6 18',
    olho: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
    'olho-off': 'M3 3l18 18 M10.6 6a9 9 0 0 1 1.4-.1c6.4 0 10 6.1 10 6.1a17 17 0 0 1-3 3.7 M6.4 7.4A16 16 0 0 0 2 12s3.6 6.5 10 6.5a9.6 9.6 0 0 0 4-.9 M9.9 9.9a3 3 0 0 0 4.2 4.2',
    email: 'M4 6h16v12H4z M4 7l8 6 8-6',
    cadeado: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    raio: 'M13 3L5 14h6l-1 7 8-11h-6z',
    reciclar: 'M20 12a8 8 0 0 0-13.7-5.6L4 8.5 M4 4v4.5h4.5 M4 12a8 8 0 0 0 13.7 5.6L20 15.5 M20 20v-4.5h-4.5',
    alerta: 'M12 4l9 16H3z M12 10v4 M12 17h.01',
    info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 11v5 M12 8h.01',
    fabrica: 'M3 21V11l6 4v-4l6 4V5h4v16z',
    gota: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
    verificado: 'M12 3l2.4 1.7 2.9-.1 1 2.7 2.3 1.8-.9 2.8.9 2.8-2.3 1.8-1 2.7-2.9-.1L12 21l-2.4-1.7-2.9.1-1-2.7L3.4 15l.9-2.8-.9-2.8 2.3-1.8 1-2.7 2.9.1z M9 12l2 2 4-4',
    lixeira: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',
    caixa: 'M3 8l9-5 9 5v8l-9 5-9-5z M3 8l9 5 9-5 M12 13v8',
    lista: 'M8 6h12 M8 12h12 M8 18h12 M4 6h.01 M4 12h.01 M4 18h.01',
    bandeira: 'M5 21V4 M5 4h11l-2 4 2 4H5',
    medalha: 'M12 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10z M8.5 14L7 21l5-3 5 3-1.5-7',
    busca: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4',
    camera: 'M4 8h3l1.5-2h7L17 8h3v11H4z M12 16a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4',
    girar: 'M4 12a8 8 0 0 1 14-5 M18 3v4h-4 M20 12a8 8 0 0 1-14 5 M6 21v-4h4',
    sair: 'M10 4H5v16h5 M15 8l4 4-4 4 M19 12H9',
    editar: 'M4 20l1-4L16 5l3 3L8 19z M14 7l3 3',
    mais: 'M5 12h.01 M12 12h.01 M19 12h.01',
    voltar: 'M15 5l-7 7 7 7',
    plus: 'M12 5v14 M5 12h14',
    trofeu: 'M8 4h8v5a4 4 0 0 1-8 0z M8 6H4v1a4 4 0 0 0 4 4 M16 6h4v1a4 4 0 0 1-4 4 M12 13v4 M8 20h8 M9.5 17h5',
    quiz: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7 M12 16.5h.01',
    codigo: 'M4 5v14 M7 5v14 M11 5v14 M14 5v14 M17 5v14 M20 5v14',
    frasco: 'M9 3h6 M10 3v6L5 19a1 1 0 0 0 .9 1.5h12.2A1 1 0 0 0 19 19l-5-10V3 M7.5 14h9',
    joinha: 'M7 11v9H4v-9z M7 11l4-7a2 2 0 0 1 2.4 2.5L12.5 10H19a2 2 0 0 1 2 2.4l-1.3 6A2 2 0 0 1 17.8 20H7',
    cancelar: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M6 6l12 12',
    cafe: 'M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z M16 10h2a2 2 0 0 1 0 4h-2 M8 4v2 M12 4v2',
    sacola: 'M5 8h14l-1 12H6z M9 8V6a3 3 0 0 1 6 0v2',
    sol: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M5 19l1.5-1.5 M17.5 6.5L19 5',
    arvore: 'M12 21v-6 M12 15a6 6 0 0 1-4-10.5A4.5 4.5 0 0 1 16 5a5 5 0 0 1 1 9.5A6 6 0 0 1 12 15z',
    relogio: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3 2',
    copiar: 'M9 9h10v11H9z M5 15V4h10',
    sino: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z M10 21h4',
    escudo: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
    numero: 'M9 4L7 20 M17 4l-2 16 M4 9h16 M3 15h16',
    externo: 'M14 4h6v6 M20 4l-9 9 M18 14v5H5V6h5',
    local: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 2v4 M12 18v4 M2 12h4 M18 12h4 M12 12h.01',
  };
  EB.icone = function icone(nome, classe) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', `ico${classe ? ` ${classe}` : ''}`);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    (ICONES[nome] || ICONES.info).split(' M').forEach((trecho, i) => {
      const caminho = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      caminho.setAttribute('d', i === 0 ? trecho : `M${trecho}`);
      svg.append(caminho);
    });
    return svg;
  };

  // Troca <span data-icone="nome"> por o ícone SVG correspondente.
  EB.hidratarIcones = function hidratarIcones(base) {
    EB.qsa('[data-icone]', base).forEach((no) => {
      no.replaceWith(EB.icone(no.dataset.icone, no.dataset.classe));
    });
  };

  /* ---------- Formatação ---------- */
  EB.numero = (n) => Number(n || 0).toLocaleString('pt-BR');

  EB.tempoRelativo = function tempoRelativo(iso) {
    const segundos = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (!Number.isFinite(segundos) || segundos < 45) return 'agora';
    const minutos = Math.round(segundos / 60);
    if (minutos < 60) return `há ${minutos} min`;
    const horas = Math.round(minutos / 60);
    if (horas < 24) return `há ${horas} h`;
    const dias = Math.round(horas / 24);
    if (dias < 7) return `há ${dias} d`;
    return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  };

  EB.dataCurta = (iso) => {
    const [a, m, d] = String(iso).slice(0, 10).split('-');
    return `${d}/${m}/${a}`;
  };

  EB.avatar = function avatar(autor, grande) {
    const no = EB.el('span', { class: `avatar avatar--${autor.cor || 'verde'}${grande ? ' avatar--grande' : ''}`, aria: { hidden: 'true' } }, autor.iniciais || (autor.nome || '?')[0].toUpperCase());
    if (autor.avatarUrl) {
      const imagem = EB.el('img', { src: autor.avatarUrl, alt: '', width: grande ? 64 : 40, height: grande ? 64 : 40, referrerpolicy: 'no-referrer' });
      imagem.addEventListener('error', () => imagem.remove());
      no.append(imagem);
    }
    return no;
  };

  /* ---------- API ---------- */
  EB.api = async function api(metodo, caminho, corpo) {
    const controle = new AbortController();
    const limite = setTimeout(() => controle.abort(), 30000);
    const opcoes = { method: metodo, credentials: 'same-origin', headers: { Accept: 'application/json' }, signal: controle.signal };
    if (metodo !== 'GET') {
      opcoes.headers['Content-Type'] = 'application/json';
      opcoes.headers['X-EcoBadge-Request'] = '1';
      opcoes.body = JSON.stringify(corpo || {});
    }
    try {
      const resposta = await fetch(caminho, opcoes);
      let dados = null;
      try { dados = await resposta.json(); } catch (_) { dados = null; }
      return { ok: resposta.ok, status: resposta.status, data: dados || {}, rede: false };
    } catch (_) {
      return { ok: false, status: 0, data: { mensagem: 'Sem conexão com o servidor. Verifique sua internet e tente novamente.', codigo: 'sem_rede' }, rede: true };
    } finally {
      clearTimeout(limite);
    }
  };
  EB.get = (c) => EB.api('GET', c);
  EB.post = (c, b) => EB.api('POST', c, b);
  EB.put = (c, b) => EB.api('PUT', c, b);
  EB.del = (c) => EB.api('DELETE', c);

  /* ---------- Sessão ---------- */
  const canal = 'BroadcastChannel' in window ? new BroadcastChannel('ecobadge') : null;

  EB.loadUser = async function loadUser() {
    const r = await EB.get('/api/me');
    if (r.ok) { EB.user = r.data.usuario; EB.sessaoErro = false; }
    else if (r.status === 401) { EB.user = null; EB.sessaoErro = false; }
    else { EB.user = null; EB.sessaoErro = true; }
    return EB.user;
  };

  EB.boot = EB.loadUser();

  EB.logout = async function logout() {
    const r = await EB.post('/api/logout');
    if (!r.ok) { EB.toast('Não foi possível encerrar a sessão. Tente novamente.', 'erro'); return; }
    EB.user = null;
    if (canal) canal.postMessage('logout');
    window.location.href = EB.pagina('login');
  };

  if (canal) {
    canal.addEventListener('message', (e) => {
      if (e.data === 'logout' && EB.user) window.location.reload();
    });
  }

  // Páginas internas aceitas como destino após o login (evita redirecionamento para outros sites).
  EB.destinoAposLogin = function destinoAposLogin() {
    const voltar = new URLSearchParams(window.location.search).get('voltar') || '';
    return /^[a-z-]+\.html(\?[\w=&%-]*)?$/.test(voltar) ? voltar : 'scanner.html';
  };

  EB.pedirLogin = function pedirLogin() {
    const atual = window.location.pathname.split('/').pop() + window.location.search;
    window.location.href = `${EB.pagina('login')}?voltar=${encodeURIComponent(atual)}`;
  };

  // Executa a função depois do DOM e da verificação de sessão. Páginas protegidas exigem usuário.
  EB.ready = function ready(inicializador) {
    const executar = async () => {
      await EB.boot;
      if (document.body.dataset.protected === '1' && !EB.user) {
        if (EB.sessaoErro) { EB.erroDeSessao(); return; }
        EB.pedirLogin();
        return;
      }
      if (EB.montarShell) EB.montarShell();
      EB.hidratarIcones();
      await inicializador(EB.user);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', executar);
    else executar();
  };

  EB.erroDeSessao = function erroDeSessao() {
    const area = EB.qs('#conteudo') || document.body;
    if (EB.montarShell) EB.montarShell();
    EB.limpar(area).append(EB.estadoVazio({
      titulo: 'Não foi possível conectar',
      texto: 'Não conseguimos verificar sua sessão agora. Verifique sua internet e tente de novo.',
      acao: { rotulo: 'Tentar novamente', aoClicar: () => window.location.reload() },
    }));
  };

  /* ---------- Componentes comuns ---------- */
  EB.estadoVazio = function estadoVazio({ titulo, texto, mascote, acao, acaoHref }) {
    const lista = [
      EB.el('img', { src: EB.mascote(mascote), alt: '', width: 112, height: 112 }),
      EB.el('h3', { text: titulo }),
      texto ? EB.el('p', { text: texto }) : null,
    ];
    if (acao) lista.push(EB.el('button', { class: 'botao', type: 'button', on: { click: acao.aoClicar } }, acao.rotulo));
    if (acaoHref) lista.push(EB.el('a', { class: 'botao', href: acaoHref.href }, acaoHref.rotulo));
    return EB.el('div', { class: 'vazio' }, lista);
  };

  EB.carregando = (texto) => EB.el('div', { class: 'carregando', role: 'status' }, EB.el('span', { class: 'girando' }), texto || 'Carregando...');

  EB.setBusy = function setBusy(botao, ocupado, textoOcupado) {
    if (!botao) return;
    if (ocupado) {
      botao.dataset.rotulo = botao.textContent;
      botao.setAttribute('aria-busy', 'true');
      botao.disabled = true;
      if (textoOcupado) botao.textContent = textoOcupado;
    } else {
      botao.removeAttribute('aria-busy');
      botao.disabled = false;
      if (botao.dataset.rotulo) botao.textContent = botao.dataset.rotulo;
    }
  };

  EB.toast = function toast(mensagem, tipo, mascote) {
    let area = EB.qs('#toasts');
    if (!area) {
      area = EB.el('div', { id: 'toasts', class: 'toasts', role: 'status', aria: { live: 'polite' } });
      document.body.append(area);
    }
    const aviso = EB.el('div', { class: `toast${tipo ? ` toast--${tipo}` : ''}` },
      mascote ? EB.el('img', { src: EB.mascote(mascote), alt: '', width: 36, height: 36 }) : null,
      EB.el('span', { text: mensagem }));
    area.append(aviso);
    setTimeout(() => aviso.remove(), 4500);
  };

  // Mostra erro de formulário e ajuda leitores de tela.
  EB.erroDoFormulario = function erroDoFormulario(form, mensagem) {
    let caixa = EB.qs('.formulario__erro', form);
    if (!mensagem) { if (caixa) caixa.remove(); return; }
    if (!caixa) {
      caixa = EB.el('div', { class: 'formulario__erro', role: 'alert' });
      const acoes = EB.qs('[data-acoes]', form);
      form.insertBefore(caixa, acoes || null);
    }
    EB.limpar(caixa).append(EB.icone('alerta'), EB.el('span', { text: mensagem }));
  };

  EB.erroDoCampo = function erroDoCampo(campo, mensagem) {
    if (!campo) return;
    const grupo = campo.closest('.campo');
    if (!grupo) return;
    grupo.classList.toggle('campo--erro', Boolean(mensagem));
    const alvo = EB.qs('.campo__erro', grupo);
    if (alvo) alvo.textContent = mensagem || '';
    if (mensagem) campo.setAttribute('aria-invalid', 'true'); else campo.removeAttribute('aria-invalid');
  };

  EB.confirmar = function confirmar({ titulo, texto, rotuloOk, perigo }) {
    return new Promise((resolver) => {
      const dialogo = EB.el('dialog', { aria: { labelledby: 'dlg-titulo' } },
        EB.el('div', { class: 'dialogo__cabeca' }, EB.el('h3', { id: 'dlg-titulo', text: titulo })),
        EB.el('div', { class: 'dialogo__corpo' }, EB.el('p', { text: texto })),
        EB.el('div', { class: 'dialogo__acoes' },
          EB.el('button', { class: 'botao botao--claro', type: 'button', on: { click: () => dialogo.close('cancelar') } }, 'Cancelar'),
          EB.el('button', { class: `botao${perigo ? ' botao--perigo' : ''}`, type: 'button', on: { click: () => dialogo.close('ok') } }, rotuloOk || 'Confirmar')));
      dialogo.addEventListener('close', () => { resolver(dialogo.returnValue === 'ok'); dialogo.remove(); });
      document.body.append(dialogo);
      dialogo.showModal();
    });
  };

  /* ---------- Gamificação no cliente ---------- */
  EB.atualizarUsuario = function atualizarUsuario(novo) {
    if (!novo) return;
    EB.user = novo;
    document.dispatchEvent(new CustomEvent('eb:usuario', { detail: novo }));
  };

  // Aplica uma resposta da API que mexe em XP: atualiza o usuário e avisa sobre pontos, nível e conquistas.
  EB.aplicarResposta = function aplicarResposta(dados) {
    const anterior = EB.user ? EB.user.nivel.numero : null;
    if (dados.usuario) EB.atualizarUsuario(dados.usuario);
    if (!EB.user || EB.user.notificacoes === false) return;
    if (anterior && EB.user.nivel.numero > anterior) {
      EB.toast(`Você chegou ao nível ${EB.user.nivel.numero}: ${EB.user.nivel.titulo}.`, 'ok', 'medalha');
    }
    (dados.conquistas || []).forEach((c) => EB.toast(`Conquista desbloqueada: ${c.titulo}.`, 'ok', 'medalha'));
  };

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') EB.qsa('dialog[open]').forEach((d) => d.close('cancelar'));
  });
})();
