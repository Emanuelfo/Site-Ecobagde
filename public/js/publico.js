/* Páginas públicas: ícones e ajuste dos links conforme a sessão. */
EB.ready(function (usuario) {
  'use strict';
  EB.qsa('[data-somente-visitante]').forEach((no) => { no.hidden = Boolean(usuario); });
});
