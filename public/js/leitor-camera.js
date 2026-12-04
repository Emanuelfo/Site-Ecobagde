/* Leitura de código de barras pela câmera.
   Usa a BarcodeDetector API quando o navegador tem (Chrome, Edge, Android) e,
   caso contrário, carrega a biblioteca ZXing de um CDN permitido. */
(function () {
  'use strict';

  const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'];
  const ZXING_URL = `${document.body.dataset.root || ''}js/vendor/zxing-0.21.3.min.js`;
  const INTERVALO_MS = 220;

  const estado = { geracao: 0, stream: null, video: null, timer: null, ultimo: null, repeticoes: 0, lanterna: false, facing: 'environment', aoLer: null, leitura: null };

  function falha(codigo, mensagem) {
    const e = new Error(mensagem || codigo);
    e.codigo = codigo;
    return e;
  }

  function carregarZXing() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    return new Promise((resolver, rejeitar) => {
      const s = document.createElement('script');
      s.src = ZXING_URL;
      s.onload = () => (window.ZXing ? resolver(window.ZXing) : rejeitar(falha('sem-leitor')));
      s.onerror = () => rejeitar(falha('sem-leitor'));
      document.head.append(s);
    });
  }

  async function criarLeitura() {
    if ('BarcodeDetector' in window) {
      let formatos = FORMATOS;
      try {
        const suportados = await window.BarcodeDetector.getSupportedFormats();
        formatos = FORMATOS.filter((f) => suportados.includes(f));
      } catch (_) { /* usa a lista completa */ }
      if (formatos.length) {
        const detector = new window.BarcodeDetector({ formats: formatos });
        return async (video) => {
          const achados = await detector.detect(video);
          return achados.length ? achados[0].rawValue : null;
        };
      }
    }
    const ZX = await carregarZXing();
    const dicas = new Map();
    dicas.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A, ZX.BarcodeFormat.UPC_E, ZX.BarcodeFormat.CODE_128, ZX.BarcodeFormat.CODE_39, ZX.BarcodeFormat.ITF]);
    dicas.set(ZX.DecodeHintType.TRY_HARDER, true);
    const leitor = new ZX.MultiFormatReader();
    leitor.setHints(dicas);
    const tela = document.createElement('canvas');
    const contexto = tela.getContext('2d', { willReadFrequently: true });
    return async (video) => {
      const largura = Math.min(video.videoWidth, 800);
      if (!largura) return null;
      tela.width = largura;
      tela.height = Math.round((video.videoHeight / video.videoWidth) * largura);
      contexto.drawImage(video, 0, 0, tela.width, tela.height);
      try {
        const fonte = new ZX.HTMLCanvasElementLuminanceSource(tela);
        return leitor.decode(new ZX.BinaryBitmap(new ZX.HybridBinarizer(fonte))).getText();
      } catch (_) {
        return null;
      }
    };
  }

  async function abrirCamera() {
    if (!window.isSecureContext) throw falha('inseguro', 'A câmera só funciona em conexão segura (HTTPS).');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw falha('sem-camera', 'Este navegador não permite usar a câmera.');
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: estado.facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    } catch (e) {
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) throw falha('permissao', 'Permita o uso da câmera no navegador.');
      if (e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError')) throw falha('sem-camera', 'Nenhuma câmera foi encontrada.');
      throw falha('camera', 'Não foi possível abrir a câmera.');
    }
  }

  function ciclo(geracao) {
    estado.timer = setTimeout(async () => {
      if (!estado.stream || estado.geracao !== geracao) return;
      try {
        const bruto = estado.video.readyState >= 2 ? await estado.leitura(estado.video) : null;
        if (estado.geracao !== geracao) return;
        const codigo = bruto && /^\d{4,20}$/.test(bruto) ? bruto : null;
        if (codigo && codigo === estado.ultimo) estado.repeticoes += 1;
        else { estado.ultimo = codigo; estado.repeticoes = codigo ? 1 : 0; }
        // Duas leituras iguais seguidas reduzem falsos positivos.
        if (codigo && estado.repeticoes >= 2) {
          const aoLer = estado.aoLer;
          parar();
          if (aoLer) aoLer(codigo);
          return;
        }
      } catch (_) { /* quadro ruim: tenta o próximo */ }
      if (estado.geracao === geracao) ciclo(geracao);
    }, INTERVALO_MS);
  }

  async function iniciar(video, aoLer) {
    parar();
    const geracao = estado.geracao;
    estado.video = video;
    estado.aoLer = aoLer;
    estado.ultimo = null;
    estado.repeticoes = 0;
    estado.lanterna = false;
    const stream = await abrirCamera();
    if (geracao !== estado.geracao) {
      stream.getTracks().forEach((t) => t.stop());
      throw falha('cancelada');
    }
    estado.stream = stream;
    video.srcObject = stream;
    try {
      await video.play();
      if (!estado.leitura) estado.leitura = await criarLeitura();
      if (geracao !== estado.geracao) throw falha('cancelada');
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      if (geracao === estado.geracao) parar();
      throw e;
    }
    ciclo(geracao);
  }

  function parar() {
    estado.geracao += 1;
    clearTimeout(estado.timer);
    estado.timer = null;
    if (estado.stream) estado.stream.getTracks().forEach((t) => t.stop());
    estado.stream = null;
    if (estado.video) estado.video.srcObject = null;
    estado.lanterna = false;
  }

  // Retorna true/false com o novo estado, ou null quando o aparelho não tem lanterna.
  async function alternarLanterna() {
    const faixa = estado.stream && estado.stream.getVideoTracks()[0];
    const capacidades = faixa && faixa.getCapabilities ? faixa.getCapabilities() : {};
    if (!faixa || !capacidades.torch) return null;
    try {
      await faixa.applyConstraints({ advanced: [{ torch: !estado.lanterna }] });
      estado.lanterna = !estado.lanterna;
      return estado.lanterna;
    } catch (_) {
      return null;
    }
  }

  async function alternarCamera() {
    estado.facing = estado.facing === 'environment' ? 'user' : 'environment';
    const { video, aoLer } = estado;
    await iniciar(video, aoLer);
  }

  window.EB.Leitor = { iniciar, parar, alternarLanterna, alternarCamera };
})();
