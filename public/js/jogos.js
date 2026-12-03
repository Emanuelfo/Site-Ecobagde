/* Jogos: faixa de nível, quiz educativo e missões. */
EB.ready(function () {
  'use strict';
  const { el, qs, limpar, icone } = EB;

  const DIFICULDADE = { facil: 'Fácil', media: 'Média', dificil: 'Difícil' };
  const raizNivel = qs('#faixa-nivel');
  const painelQuiz = qs('#painel-quiz');
  const painelMissoes = qs('#painel-missoes');

  /* ---------- Faixa de nível ---------- */
  function desenharNivel() {
    limpar(raizNivel);
    const u = EB.user;
    if (!u) {
      raizNivel.append(el('div', { class: 'aviso aviso--atencao' }, icone('info'),
        el('p', {}, 'Sem conta, você joga normalmente, mas o XP não é guardado. ', el('a', { href: `${EB.pagina('criar-conta')}?voltar=jogos.html`, text: 'Crie uma conta' }), ' para subir de nível.')));
      return;
    }
    const n = u.nivel;
    raizNivel.append(el('div', { class: 'faixa-nivel' },
      el('img', { src: EB.mascote('medalha'), alt: '', width: 104, height: 104 }),
      el('div', {},
        el('h2', { text: `Nível ${n.numero}: ${n.titulo}` }),
        el('div', { class: 'progresso', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': n.xpParaProximo, 'aria-valuenow': n.xpNoNivel, 'aria-label': 'Progresso no nível', estilo: { '--p': n.progresso } }, el('span')),
        el('small', { text: `${n.xpNoNivel} / ${n.xpParaProximo} XP para o nível ${n.numero + 1}` }))));
  }
  document.addEventListener('eb:usuario', desenharNivel);
  desenharNivel();

  /* ---------- Abas ---------- */
  const abas = [qs('#aba-quiz'), qs('#aba-missoes')];
  const paineis = [painelQuiz, painelMissoes];
  let missoesCarregadas = false;
  function selecionar(i, foco) {
    abas.forEach((a, k) => { a.setAttribute('aria-selected', String(k === i)); a.tabIndex = k === i ? 0 : -1; paineis[k].hidden = k !== i; });
    if (foco) abas[i].focus();
    if (i === 1) carregarMissoes();
    const alvo = i === 1 ? '#missoes' : '#quiz';
    window.history.replaceState(null, '', alvo);
  }
  abas.forEach((a, i) => {
    a.addEventListener('click', () => selecionar(i));
    a.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); selecionar((i + 1) % 2, true); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); selecionar((i + 1) % 2, true); }
    });
  });

  /* ---------- Quiz ---------- */
  const quiz = { perguntas: [], i: 0, respondidas: 0, acertos: 0, xp: 15 };

  function desenharPergunta() {
    const p = quiz.perguntas[quiz.i];
    const letras = ['A', 'B', 'C', 'D', 'E'];
    let respondida = false;
    const retorno = el('div', { class: 'retorno', 'aria-live': 'polite' });
    const botoes = p.opcoes.map((texto, k) => el('button', { type: 'button', class: 'opcao', 'data-k': k },
      el('span', { class: 'opcao__letra', text: letras[k] }), el('span', { text: texto }), el('span', { class: 'opcao__marca' })));
    botoes.forEach((b, k) => b.addEventListener('click', async () => {
      if (respondida) return;
      respondida = true;
      botoes.forEach((x) => { x.disabled = true; });
      b.setAttribute('aria-busy', 'true');
      const r = await EB.post('/api/quiz/responder', { perguntaId: p.id, opcao: k });
      b.removeAttribute('aria-busy');
      if (!r.ok) { respondida = false; botoes.forEach((x) => { x.disabled = false; }); EB.toast(r.data.mensagem || 'Não foi possível enviar a resposta.', 'erro'); return; }
      const d = r.data;
      quiz.respondidas += 1;
      if (d.correta) quiz.acertos += 1;
      botoes.forEach((x, idx) => {
        if (idx === d.respostaCorreta) { x.classList.add('opcao--certa'); qs('.opcao__marca', x).append(icone('check'), ' Correta'); }
        else if (idx === k) { x.classList.add('opcao--errada'); qs('.opcao__marca', x).append(icone('x'), ' Sua resposta'); }
      });
      const ganho = d.xp > 0 ? `+${d.xp} XP` : d.motivo === 'sem-sessao' ? 'Entre para pontuar no quiz.' : d.motivo === 'ja-pontuou-hoje' ? 'Você já pontuou nesta pergunta hoje.' : '';
      limpar(retorno).append(
        el('p', { class: `retorno__titulo ${d.correta ? 'retorno__titulo--ok' : 'retorno__titulo--erro'}` }, icone(d.correta ? 'check' : 'x'), d.correta ? 'Resposta correta!' : 'Resposta incorreta'),
        el('p', { text: d.explicacao }),
        ganho ? el('p', { class: 'retorno__xp', text: ganho }) : null,
        el('button', { class: 'botao', type: 'button', on: { click: () => { quiz.i = (quiz.i + 1) % quiz.perguntas.length; desenharPergunta(); } } }, 'Próxima pergunta'));
      EB.aplicarResposta(d);
      qs('.botao', retorno).focus();
    }));
    limpar(painelQuiz).append(el('div', { class: 'quiz' },
      el('div', { class: 'quiz__topo' },
        el('span', { text: `Pergunta ${quiz.i + 1} de ${quiz.perguntas.length}` }),
        el('span', { text: `Acertos nesta sessão: ${quiz.acertos} de ${quiz.respondidas}` })),
      el('h2', { class: 'quiz__pergunta', text: p.pergunta }),
      el('div', { class: 'opcoes', role: 'group', 'aria-label': 'Alternativas' }, botoes),
      retorno));
  }

  (async function carregarQuiz() {
    painelQuiz.append(EB.carregando());
    const r = await EB.get('/api/quiz');
    limpar(painelQuiz);
    if (!r.ok) { painelQuiz.append(EB.estadoVazio({ titulo: 'Não foi possível carregar o quiz', texto: r.data.mensagem, acao: { rotulo: 'Tentar novamente', aoClicar: carregarQuiz } })); return; }
    quiz.perguntas = r.data.perguntas;
    quiz.xp = r.data.xpPorAcerto;
    painelQuiz.append(el('p', { class: 'campo__ajuda', text: `Cada acerto vale ${quiz.xp} XP, uma vez por pergunta a cada 24 horas.` }));
    const topo = painelQuiz.firstChild;
    desenharPergunta();
    painelQuiz.prepend(topo);
  })();

  /* ---------- Missões ---------- */
  function linhaMissao(m) {
    const botao = m.resgatada
      ? el('span', { class: 'etiqueta etiqueta--neutra' }, icone('check'), 'Resgatada')
      : el('button', { class: 'botao botao--pequeno', type: 'button', disabled: !m.pronta, on: { click: (e) => resgatar(m, e.currentTarget) } }, m.pronta ? `Resgatar +${m.xp} XP` : `+${m.xp} XP`);
    return el('li', { class: `missao${m.pronta ? ' missao--pronta' : ''}${m.resgatada ? ' missao--feita' : ''}` },
      el('span', { class: 'missao__icone' }, icone(m.icone === 'codigo' ? 'codigo' : m.icone)),
      el('div', { class: 'missao__texto' },
        el('h3', { text: m.titulo }),
        el('p', { text: m.descricao }),
        el('div', { class: 'missao__progresso' },
          el('div', { class: `progresso${m.resgatada || m.pronta ? ' progresso--ok' : ''}`, role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': m.total, 'aria-valuenow': m.progresso, 'aria-label': `Progresso: ${m.titulo}`, estilo: { '--p': m.progresso / m.total } }, el('span')),
          el('small', { text: `${m.progresso}/${m.total}` }))),
      el('div', { class: 'missao__lado' }, el('span', { class: 'etiqueta etiqueta--marrom', text: DIFICULDADE[m.dificuldade] }), botao));
  }

  async function resgatar(m, botao) {
    EB.setBusy(botao, true, 'Resgatando...');
    const r = await EB.post(`/api/missoes/${m.id}/resgatar`);
    if (!r.ok) { EB.setBusy(botao, false); EB.toast(r.data.mensagem || 'Não foi possível resgatar.', 'erro'); return; }
    EB.toast(`+${r.data.xp} XP: missão "${m.titulo}" concluída.`, 'ok', 'medalha');
    EB.aplicarResposta(r.data);
    desenharMissoes(r.data.missoes);
  }

  function desenharMissoes(lista) {
    limpar(painelMissoes).append(
      el('p', { class: 'campo__ajuda', text: 'O progresso é contado a partir do que você faz no EcoBadge. Resgate o XP quando a barra estiver completa.' }),
      el('ul', { class: 'missoes' }, lista.map(linhaMissao)));
  }

  async function carregarMissoes() {
    if (missoesCarregadas) return;
    if (!EB.user) {
      limpar(painelMissoes).append(EB.estadoVazio({ titulo: 'Entre para ver suas missões', texto: 'As missões acompanham seu progresso real e guardam o XP na sua conta.', acaoHref: { href: `${EB.pagina('login')}?voltar=jogos.html`, rotulo: 'Entrar' } }));
      return;
    }
    limpar(painelMissoes).append(EB.carregando());
    const r = await EB.get('/api/missoes');
    if (!r.ok) { limpar(painelMissoes).append(EB.estadoVazio({ titulo: 'Não foi possível carregar', texto: r.data.mensagem, acao: { rotulo: 'Tentar novamente', aoClicar: carregarMissoes } })); return; }
    missoesCarregadas = true;
    desenharMissoes(r.data.missoes);
  }

  selecionar(window.location.hash === '#missoes' ? 1 : 0);
});
