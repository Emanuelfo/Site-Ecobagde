/* Página do scanner: leitura pela câmera, código manual, demonstração e resultado. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;

  const telas = { inicial: qs('#tela-inicial'), camera: qs('#tela-camera'), carregando: qs('#tela-carregando'), resultado: qs('#tela-resultado'), feedback: qs('#tela-feedback') };
  const video = qs('#video');
  const campo = qs('#codigo');
  const CODIGOS_DEMO = ['7891910000197', '7894900011517', '7891000315507'];
  let ocupado = false;

  function mostrar(nome) {
    Object.entries(telas).forEach(([chave, no]) => { no.hidden = chave !== nome; });
    if (nome !== 'camera') EB.Leitor.parar();
    if (nome === 'resultado' || nome === 'feedback') window.scrollTo({ top: 0 });
    if (nome !== 'camera') qs('#conteudo').focus({ preventScroll: true });
  }

  function atualizarUrl(codigo) {
    const url = new URL(window.location.href);
    if (codigo) url.searchParams.set('codigo', codigo); else url.searchParams.delete('codigo');
    window.history.replaceState(null, '', url);
  }

  function voltarAoInicio() {
    atualizarUrl(null);
    campo.value = '';
    mostrar('inicial');
  }

  function feedback(titulo, texto) {
    limpar(telas.feedback).append(el('div', { class: 'feedback' },
      el('button', { class: 'voltar', type: 'button', on: { click: voltarAoInicio } }, icone('voltar'), 'Scanner'),
      EB.estadoVazio({ titulo, texto }),
      el('div', { class: 'feedback__acoes' },
        el('button', { class: 'botao', type: 'button', on: { click: iniciarCamera } }, icone('scanner'), 'Tentar novamente'),
        el('button', { class: 'botao botao--contorno', type: 'button', on: { click: voltarAoInicio } }, 'Voltar ao início'))));
    mostrar('feedback');
  }

  async function buscar(codigo, opcoes) {
    if (ocupado) return;
    ocupado = true;
    const demo = Boolean(opcoes && opcoes.demo);
    limpar(telas.carregando).append(el('div', { class: 'carregando carregando--tela' },
      el('img', { src: EB.mascote(), alt: '', width: 90, height: 90 }), el('span', { class: 'girando' }), el('p', { text: 'Buscando produto...' })));
    mostrar('carregando');
    if (navigator.vibrate) navigator.vibrate(30);
    const caminho = `/api/produtos/${encodeURIComponent(codigo)}`;
    // Links compartilhados apenas consultam; pontuar exige uma ação explícita.
    const registrar = Boolean(EB.user && !demo && !(opcoes && opcoes.consulta));
    const r = registrar ? await EB.post(`${caminho}/registrar`) : await EB.get(`${caminho}${demo ? '?demo=1' : ''}`);
    ocupado = false;

    if (!r.ok) {
      if (r.status === 404) feedback('Produto não encontrado', 'Este código não está em nossa base de dados. Tente escanear outro produto.');
      else if (r.status === 400) { voltarAoInicio(); EB.erroDoCampo(campo, r.data.mensagem); }
      else feedback('Sem conexão com a base de produtos', 'Verifique sua internet e tente novamente em instantes.');
      return;
    }
    atualizarUrl(codigo);
    const { produto, pontos } = r.data;
    limpar(telas.resultado).append(EB.renderProduto(produto, pontos, Boolean(EB.user), { outro: iniciarCamera, inicio: voltarAoInicio }));
    EB.aplicarResposta(r.data);
    mostrar('resultado');
  }

  async function iniciarCamera() {
    atualizarUrl(null);
    const antigo = qs('#erro-camera');
    if (antigo) antigo.remove();
    mostrar('camera');
    qs('#camera-dica').textContent = 'Aponte a câmera para o código de barras.';
    try {
      await EB.Leitor.iniciar(video, (codigo) => buscar(codigo));
    } catch (e) {
      if (e.codigo === 'cancelada') return;
      mostrar('inicial');
      const mensagens = {
        permissao: 'A câmera está bloqueada. Permita o acesso nas configurações do navegador ou digite o código.',
        'sem-camera': 'Não encontramos uma câmera neste aparelho. Digite o código de barras.',
        inseguro: 'A câmera só funciona em conexão segura (HTTPS). Digite o código de barras.',
        'sem-leitor': 'Não foi possível carregar o leitor de códigos neste navegador. Digite o código de barras.',
      };
      qs('.leitura__manual').prepend(el('div', { id: 'erro-camera', class: 'aviso aviso--alerta', role: 'alert' }, icone('alerta'), el('p', { text: mensagens[e.codigo] || 'Não foi possível abrir a câmera. Digite o código de barras.' })));
      campo.focus();
    }
  }

  function rodarDemo() {
    const codigo = CODIGOS_DEMO[Date.now() % CODIGOS_DEMO.length];
    buscar(codigo, { demo: true });
  }

  qs('#btn-ativar').addEventListener('click', iniciarCamera);
  qs('#btn-demo').addEventListener('click', rodarDemo);
  qs('#btn-demo-camera').addEventListener('click', () => { EB.Leitor.parar(); rodarDemo(); });
  qs('#btn-parar').addEventListener('click', voltarAoInicio);
  qs('#btn-fechar').addEventListener('click', voltarAoInicio);

  qs('#btn-lanterna').addEventListener('click', async (e) => {
    const ligada = await EB.Leitor.alternarLanterna();
    if (ligada === null) { EB.toast('Este aparelho não permite controlar a lanterna.'); return; }
    e.currentTarget.setAttribute('aria-pressed', String(ligada));
    e.currentTarget.setAttribute('aria-label', ligada ? 'Desligar lanterna' : 'Ligar lanterna');
  });
  qs('#btn-girar').addEventListener('click', async () => {
    try { await EB.Leitor.alternarCamera(); } catch (_) { EB.toast('Não foi possível alternar a câmera.', 'erro'); }
  });

  campo.addEventListener('input', () => {
    campo.value = campo.value.replace(/\D/g, '');
    EB.erroDoCampo(campo, '');
  });
  qs('#form-manual').addEventListener('submit', (e) => {
    e.preventDefault();
    const codigo = campo.value.trim();
    if (!codigo) { EB.erroDoCampo(campo, 'Digite um código de barras.'); campo.focus(); return; }
    if (!/^\d{4,20}$/.test(codigo)) { EB.erroDoCampo(campo, 'Use apenas números (4 a 20 dígitos).'); campo.focus(); return; }
    campo.blur();
    buscar(codigo);
  });

  document.addEventListener('visibilitychange', () => { if (document.hidden && !telas.camera.hidden) voltarAoInicio(); });
  window.addEventListener('pagehide', () => EB.Leitor.parar());

  qs('#aviso-visitante').hidden = Boolean(EB.user);

  const inicial = new URLSearchParams(window.location.search).get('codigo');
  if (inicial && /^\d{4,20}$/.test(inicial)) buscar(inicial, { consulta: true });
  else mostrar('inicial');
});
