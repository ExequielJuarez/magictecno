// Íconos de línea (SVG) de la tienda. ico("carrito") devuelve el <svg> listo para <%- %>.
// iconoCategoria(slug) elige el ícono de una categoría por palabras del slug,
// así una categoría nueva también recibe uno.
const P = {
  bolsa: '<path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 016 0"/>',
  laptop: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
  casa: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>',
  enchufe: '<path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 01-12 0V8z"/><path d="M12 17v4"/>',
  osito: '<circle cx="12" cy="13.5" r="6.5"/><circle cx="6.5" cy="6.5" r="2.3"/><circle cx="17.5" cy="6.5" r="2.3"/><path d="M10 12h.01M14 12h.01"/><path d="M10.5 15.8c.9.6 2.1.6 3 0"/>',
  impresora: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  llave: '<path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/>',
  mochila: '<path d="M5 10a5 5 0 015-5h4a5 5 0 015 5v10a1 1 0 01-1 1H6a1 1 0 01-1-1z"/><path d="M9 5V3h6v2"/><path d="M8 14h8v4H8z"/>',
  auricular: '<path d="M3 14v-2a9 9 0 0118 0v2"/><rect x="3" y="14" width="4" height="7" rx="1.5"/><rect x="17" y="14" width="4" height="7" rx="1.5"/>',
  lampara: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z"/>',
  brillo: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  bateria: '<rect x="2" y="7" width="17" height="10" rx="2"/><path d="M22 11v2"/><path d="M11 9l-2 3h3l-2 3"/>',
  celular: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
  reloj: '<rect x="6" y="6" width="12" height="12" rx="3"/><path d="M9 6l1-4h4l1 4M9 18l1 4h4l1-4"/><path d="M12 9.5V12l1.5 1.5"/>',
  diana: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  caramelo: '<circle cx="12" cy="12" r="4"/><path d="M8.6 10.2L4 7.5l.8 4.5-.8 4.5 4.6-2.7M15.4 13.8l4.6 2.7-.8-4.5.8-4.5-4.6 2.7"/>',
  termo: '<path d="M9 2h6v3l1 2v13a2 2 0 01-2 2h-4a2 2 0 01-2-2V7l1-2z"/><path d="M8 11h8"/>',
  bici: '<circle cx="5.5" cy="16.5" r="3.5"/><circle cx="18.5" cy="16.5" r="3.5"/><path d="M5.5 16.5L9 9h6l3.5 7.5M9 9l3 7.5h-6.5M14 5h2.5l1 4"/>',
  casco: '<path d="M4 16a8 8 0 0116 0v2H4z"/><path d="M12 8v8M20 16h-7"/>',
  carpa: '<path d="M3 20L12 4l9 16z"/><path d="M12 20l-3-6h6z"/>',
  perfume: '<rect x="6" y="9" width="12" height="12" rx="3"/><path d="M10 9V6h4v3M8.5 3h7"/>',
  lapiz: '<path d="M16 3l5 5L8 21H3v-5z"/><path d="M13 6l5 5"/>',
  caja: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  etiqueta: '<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  camion: '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  escudo: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  chat: '<path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/>',
  carrito: '<path d="M3 4h2l2.4 11.2a1 1 0 001 .8h9.2a1 1 0 001-.8L20 8H6.2"/><circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/>',
  fuego: '<path d="M12 3c1 3 5 5 5 10a5 5 0 01-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-8.5z"/>',
  estrella: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>',
  grilla: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  casa2: '<path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/>',
  corazon: '<path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/>',
  usuario: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  reloj2: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flecha: '<path d="M5 12h14M13 6l6 6-6 6"/>',
};

const ico = (nombre, clase = "") =>
  `<svg class="ico ${clase}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[nombre] || P.bolsa}</svg>`;

const POR_CATEGORIA = [
  ["oferta", "etiqueta"], ["computacion", "laptop"], ["impresora", "impresora"], ["jugueteria", "osito"], ["juguete", "osito"],
  ["bazar", "casa"], ["mochila", "mochila"], ["iluminacion", "lampara"], ["electrodomestico", "enchufe"], ["audio", "auricular"],
  ["herramienta", "llave"], ["belleza", "brillo"], ["cargador", "bateria"], ["cable", "bateria"], ["celular", "celular"],
  ["smartwatch", "reloj"], ["reloj", "reloj"], ["armeria", "diana"], ["kiosco", "caramelo"], ["termo", "termo"], ["mate", "termo"],
  ["rodado", "bici"], ["casco", "casco"], ["moto", "casco"], ["camping", "carpa"], ["perfume", "perfume"],
  ["libreria", "lapiz"], ["papeleria", "lapiz"], ["varios", "caja"],
];
const iconoCategoria = (slug = "", clase = "") =>
  ico((POR_CATEGORIA.find(([k]) => String(slug).includes(k)) || [, "bolsa"])[1], clase);

module.exports = iconoCategoria;
module.exports.ico = ico;
