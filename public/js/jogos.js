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
      raizNivel.append(el('p', { class: 'aviso aviso--discreto' }, icone('info'),
        el('span', {}, 'Sem conta, você joga normalmente, mas o XP não é guardado. ', el('a', { href: `${EB.pagina('criar-conta')}?voltar=jogos.html`, text: 'Crie uma conta' }), ' para subir de nível.')));
      return;
    }
    const n = u.nivel;
    raizNivel.append(el('div', { class: 'nivel-card' },
      el('p', { class: 'sobretitulo', text: 'Seu nível' }),
      el('h2', { text: `Nível ${n.numero}: ${n.titulo}` }),
      el('div', { class: 'progresso', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': n.xpParaProximo, 'aria-valuenow': n.xpNoNivel, 'aria-label': 'Progresso no nível', estilo: { '--p': n.progresso } }, el('span')),
      el('small', { text: `${n.xpNoNivel} / ${n.xpParaProximo} XP para o nível ${n.numero + 1}` }),
      el('a', { class: 'botao botao--claro botao--pequeno', href: EB.pagina('ranking') }, icone('ranking'), 'Ver ranking')));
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
  const quiz = { perguntas: [], i: 0, respondidas: 0, acertos: 0, xpGanho: 0, xp: 15, resultados: [] };
  const LETRAS = ['A', 'B', 'C', 'D', 'E'];

  function etapas() {
    return el('ol', { class: 'quiz__etapas', 'aria-label': 'Progresso do quiz' }, quiz.perguntas.map((_, k) => {
      const r = quiz.resultados[k];
      const estado = r === undefined ? (k === quiz.i ? 'atual' : 'pendente') : r ? 'certa' : 'errada';
      const texto = { atual: 'pergunta atual', pendente: 'pendente', certa: 'acertou', errada: 'errou' }[estado];
      return el('li', { class: `quiz__etapa quiz__etapa--${estado}`, 'aria-current': estado === 'atual' ? 'step' : null }, el('span', { class: 'sr-only', text: `Pergunta ${k + 1}: ${texto}` }));
    }));
  }

  function placar() {
    if (!quiz.respondidas) return 'Responda para pontuar';
    return `Acertos: ${quiz.acertos} de ${quiz.respondidas} respondidas`;
  }

  function reiniciarQuiz() {
    Object.assign(quiz, { i: 0, respondidas: 0, acertos: 0, xpGanho: 0, resultados: [] });
    desenharPergunta();
  }

  function desenharConclusao() {
    const total = quiz.perguntas.length;
    const titulo = quiz.acertos === total ? 'Gabarito completo!' : quiz.acertos >= total / 2 ? 'Bom trabalho!' : 'Continue praticando';
    const ganhos = EB.user
      ? (quiz.xpGanho > 0 ? `+${quiz.xpGanho} XP ganhos nesta rodada` : 'Nenhum XP novo: você já pontuou nestas perguntas nas últimas 24 horas.')
      : 'Entre para guardar o XP das próximas rodadas.';
    limpar(painelQuiz).append(el('div', { class: 'quiz quiz--fim' },
      el('img', { src: EB.mascote('medalha'), alt: '', width: 120, height: 120 }),
      el('div', { class: 'quiz__fim-texto' },
        el('p', { class: 'sobretitulo', text: 'Quiz concluído' }),
        el('h2', { text: titulo }),
        el('p', { class: 'quiz__nota' }, el('strong', { text: `${quiz.acertos} de ${total}` }), ' respostas corretas'),
        el('p', { class: 'retorno__xp', text: ganhos }),
        el('div', { class: 'quiz__acoes' },
          el('button', { class: 'botao botao--grande', type: 'button', on: { click: reiniciarQuiz } }, icone('girar'), 'Jogar de novo'),
          el('button', { class: 'botao botao--claro botao--grande', type: 'button', on: { click: () => selecionar(1, true) } }, icone('bandeira'), 'Ver missões'))),
      etapas()));
  }

  function desenharPergunta() {
    const p = quiz.perguntas[quiz.i];
    const ultima = quiz.i === quiz.perguntas.length - 1;
    let respondida = false;
    const retorno = el('div', { class: 'retorno', 'aria-live': 'polite' });
    const botoes = p.opcoes.map((texto, k) => el('button', { type: 'button', class: 'opcao', 'data-k': k },
      el('span', { class: 'opcao__letra', text: LETRAS[k] }), el('span', { class: 'opcao__texto', text: texto }), el('span', { class: 'opcao__marca' })));
    const placarEl = el('span', { class: 'quiz__placar', text: placar() });
    botoes.forEach((b, k) => b.addEventListener('click', async () => {
      if (respondida) return;
      respondida = true;
      botoes.forEach((x) => { x.disabled = true; });
      b.classList.add('opcao--escolhida');
      b.setAttribute('aria-busy', 'true');
      qs('.opcao__marca', b).textContent = 'Enviando...';
      const r = await EB.post('/api/quiz/responder', { perguntaId: p.id, opcao: k });
      b.removeAttribute('aria-busy');
      qs('.opcao__marca', b).textContent = '';
      b.classList.remove('opcao--escolhida');
      if (!r.ok) { respondida = false; botoes.forEach((x) => { x.disabled = false; }); EB.toast(r.data.mensagem || 'Não foi possível enviar a resposta.', 'erro'); return; }
      const d = r.data;
      quiz.respondidas += 1;
      if (d.correta) quiz.acertos += 1;
      quiz.xpGanho += d.xp > 0 ? d.xp : 0;
      quiz.resultados[quiz.i] = Boolean(d.correta);
      placarEl.textContent = placar();
      limparEtapas();
      botoes.forEach((x, idx) => {
        if (idx === d.respostaCorreta) { x.classList.add('opcao--certa'); qs('.opcao__marca', x).append(icone('check'), ' Correta'); }
        else if (idx === k) { x.classList.add('opcao--errada'); qs('.opcao__marca', x).append(icone('x'), ' Sua resposta'); }
      });
      const ganho = d.xp > 0 ? `+${d.xp} XP` : d.motivo === 'sem-sessao' ? 'Entre para pontuar no quiz.' : d.motivo === 'ja-pontuou-hoje' ? 'Você já pontuou nesta pergunta hoje.' : '';
      limpar(retorno).append(
        el('div', { class: `retorno__caixa ${d.correta ? 'retorno__caixa--ok' : 'retorno__caixa--erro'}` },
          el('p', { class: `retorno__titulo ${d.correta ? 'retorno__titulo--ok' : 'retorno__titulo--erro'}` }, icone(d.correta ? 'check' : 'x'), d.correta ? 'Resposta correta!' : 'Resposta incorreta'),
          el('p', { text: d.explicacao }),
          ganho ? el('p', { class: 'retorno__xp', text: ganho }) : null),
        el('button', { class: 'botao botao--grande', type: 'button', on: { click: () => { if (ultima) desenharConclusao(); else { quiz.i += 1; desenharPergunta(); } } } }, ultima ? 'Ver resultado' : 'Próxima pergunta', icone('voltar', 'ico--seta')));
      EB.aplicarResposta(d);
      qs('.retorno .botao', retorno).focus();
    }));
    let etapasEl = etapas();
    function limparEtapas() { const novo = etapas(); etapasEl.replaceWith(novo); etapasEl = novo; }
    limpar(painelQuiz).append(el('div', { class: 'quiz' },
      el('div', { class: 'quiz__topo' },
        el('span', { class: 'quiz__contador', text: `Pergunta ${quiz.i + 1} de ${quiz.perguntas.length}` }),
        placarEl),
      etapasEl,
      el('h2', { class: 'quiz__pergunta', text: p.pergunta }),
      el('div', { class: 'opcoes', role: 'group', 'aria-label': 'Alternativas' }, botoes),
      retorno,
      el('p', { class: 'campo__ajuda', text: `Cada acerto vale ${quiz.xp} XP, uma vez por pergunta a cada 24 horas.` })));
  }

  (async function carregarQuiz() {
    limpar(painelQuiz).append(EB.carregando('Carregando perguntas...'));
    const r = await EB.get('/api/quiz');
    limpar(painelQuiz);
    if (!r.ok) { painelQuiz.append(EB.estadoVazio({ titulo: 'Não foi possível carregar o quiz', texto: r.data.mensagem, acao: { rotulo: 'Tentar novamente', aoClicar: carregarQuiz } })); return; }
    quiz.perguntas = r.data.perguntas;
    quiz.xp = r.data.xpPorAcerto;
    if (!quiz.perguntas.length) { painelQuiz.append(EB.estadoVazio({ titulo: 'Nenhuma pergunta por enquanto', texto: 'Volte em breve para novos desafios.' })); return; }
    desenharPergunta();
  })();

  /* ---------- Missões ---------- */
  const PONTOS = { facil: 1, media: 2, dificil: 3 };
  function linhaMissao(m) {
    const dif = PONTOS[m.dificuldade] || 1;
    const situacao = m.resgatada ? 'Concluída' : m.pronta ? 'Pronta para resgatar' : 'Em andamento';
    const acao = m.resgatada
      ? el('span', { class: 'etiqueta etiqueta--neutra' }, icone('check'), 'Recompensa resgatada')
      : el('button', { class: 'botao botao--pequeno', type: 'button', disabled: !m.pronta, on: { click: (e) => resgatar(m, e.currentTarget) } }, m.pronta ? `Resgatar +${m.xp} XP` : 'Complete para resgatar');
    return el('li', { class: `missao${m.pronta ? ' missao--pronta' : ''}${m.resgatada ? ' missao--feita' : ''}` },
      el('div', { class: 'missao__topo' },
        el('span', { class: 'missao__icone' }, icone(m.icone === 'codigo' ? 'codigo' : m.icone)),
        el('div', {},
          el('h3', { text: m.titulo }),
          el('p', { class: 'missao__dif' },
            el('span', { class: 'missao__pontos', 'aria-hidden': 'true' }, [1, 2, 3].map((k) => el('i', { class: k <= dif ? 'on' : '' }))),
            `Dificuldade: ${DIFICULDADE[m.dificuldade]}`)),
        el('span', { class: 'missao__recompensa' }, el('strong', { text: `+${m.xp}` }), ' XP')),
      el('p', { class: 'missao__objetivo' }, el('span', { class: 'missao__rotulo', text: 'Objetivo' }), m.descricao),
      el('div', { class: 'missao__progresso' },
        el('div', { class: `progresso${m.resgatada || m.pronta ? ' progresso--ok' : ''}`, role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': m.total, 'aria-valuenow': m.progresso, 'aria-label': `Progresso: ${m.titulo}`, estilo: { '--p': m.progresso / m.total } }, el('span')),
        el('small', { text: `${m.progresso} de ${m.total} · ${situacao}` })),
      el('div', { class: 'missao__lado' }, acao));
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
    const feitas = lista.filter((m) => m.resgatada).length;
    limpar(painelMissoes).append(
      el('p', { class: 'campo__ajuda', text: `${feitas} de ${lista.length} missões concluídas. O progresso vem do que você faz no EcoBadge; resgate o XP quando a barra estiver completa.` }),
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
