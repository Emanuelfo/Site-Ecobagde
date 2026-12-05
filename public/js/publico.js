/* Páginas públicas: ajuste dos links conforme a sessão, menu em cápsula e destaque da seção atual. */
EB.ready(function (usuario) {
  'use strict';
  EB.qsa('[data-somente-visitante]').forEach((no) => { no.hidden = Boolean(usuario); });

  const topo = EB.qs('[data-topo]');
  if (!topo) return;

  // Ao rolar, a cápsula ganha uma sombra suave para se separar do conteúdo.
  const aoRolar = () => topo.classList.toggle('pub-topo--rolado', window.scrollY > 12);
  aoRolar();
  window.addEventListener('scroll', aoRolar, { passive: true });

  // Menu do celular: fecha com Esc, clique fora e ao escolher um link.
  const menu = EB.qs('.pub-menu', topo);
  if (menu) {
    const gatilho = EB.qs('summary', menu);
    const fechar = (devolverFoco) => { menu.open = false; if (devolverFoco) gatilho.focus({ preventScroll: true }); };
    menu.addEventListener('click', (e) => { if (e.target.closest('a')) fechar(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.open) fechar(menu.contains(document.activeElement)); });
    document.addEventListener('click', (e) => { if (menu.open && !menu.contains(e.target)) fechar(false); });
  }

  // Destaque da seção que está na tela (somente quando há âncoras na página).
  const links = EB.qsa('.pub-nav a[href^="#"]', topo);
  if (!links.length || !('IntersectionObserver' in window)) return;
  const porId = new Map(links.map((a) => [a.getAttribute('href').slice(1), a]));
  const alvos = [...porId.keys()].map((id) => document.getElementById(id)).filter(Boolean);
  const marcar = (id) => links.forEach((a) => {
    if (porId.get(id) === a) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
  });
  const obs = new IntersectionObserver((entradas) => {
    const visivel = entradas.filter((e) => e.isIntersecting).sort((x, y) => y.intersectionRatio - x.intersectionRatio)[0];
    if (visivel) marcar(visivel.target.id);
  }, { rootMargin: '-35% 0px -55% 0px' });
  alvos.forEach((a) => obs.observe(a));
  window.addEventListener('scroll', () => { if (window.scrollY < 200) marcar(''); }, { passive: true });
});
