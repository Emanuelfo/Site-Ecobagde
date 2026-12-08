'use strict';

// Somente os avatares da coleção ou uma URL HTTPS sem credenciais.
function avatarValido(valor) {
  if (valor === null) return true;
  if (typeof valor !== 'string' || valor.length > 2048) return false;
  if (/^\/assets\/imagens\/avatares\/eco-(0[1-9]|1[0-2])\.png$/.test(valor)) return true;
  try {
    const url = new URL(valor);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch (_) { return false; }
}

// Imagem de capa de grupo: opcional, apenas link HTTPS público sem credenciais.
function imagemGrupoValida(valor) {
  if (valor === null) return true;
  if (typeof valor !== 'string' || valor.length > 2048) return false;
  try {
    const url = new URL(valor);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch (_) { return false; }
}

module.exports = { avatarValido, imagemGrupoValida };
