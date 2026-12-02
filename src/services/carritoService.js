// Carrito guardado en la sesión del usuario (solo ids y cantidades).
// Precios, stock y cupones salen siempre de la base de datos, nunca del navegador.

const { Op } = require("sequelize");
const db = require("../model/database/models");
const productoService = require("./productoService");

const ENVIO_GRATIS_DESDE = 150000;
const COSTO_ENVIO = 6500;
const DESCUENTO_TRANSFERENCIA = 0.1;
const MAX_POR_ITEM = 20;
const CUOTAS = 6;
// Desde esta cantidad de unidades (iguales o surtidas) todo el pedido va a precio por mayor
const MAYORISTA_DESDE = 3;

function obtener(session) {
  if (!session.carrito) {
    session.carrito = { items: [], cupon: null, medioPago: "tarjeta", entrega: "domicilio", codigoPostal: null };
  }
  return session.carrito;
}

function cantidadTotal(session) {
  return (session.carrito?.items || []).reduce((acc, i) => acc + i.cantidad, 0);
}

// Devuelve { ok: true } o { ok: false, mensaje } si no se puede agregar
async function agregar(session, { id, cantidad = 1, color = null, talle = null }) {
  const producto = await productoService.obtener(id);
  if (!producto) return { ok: false, mensaje: "Producto no encontrado" };
  if (producto.stock <= 0) return { ok: false, mensaje: "Este producto no tiene stock por ahora" };

  const carrito = obtener(session);
  // Si el producto viene en varios colores, el color es obligatorio (antes se tomaba el
  // primero sin avisar y el pedido llegaba con un color que el cliente no eligió).
  // Con un solo color (una yerba, un bombillón) no se guarda: no hay nada que elegir.
  let colorFinal = null;
  if (producto.colores.length > 1) {
    const elegido = String(color || "").trim().toLowerCase();
    colorFinal = producto.colores.find((c) => c.nombre.toLowerCase() === elegido)?.nombre || null;
    if (!colorFinal) return { ok: false, mensaje: "Elegí el color para agregarlo al carrito", elegirOpciones: true };
  }
  // El talle es obligatorio si la prenda se vende en talles
  let talleFinal = null;
  if (producto.talles.length) {
    talleFinal = producto.talles.find((t) => t === String(talle || "").trim().toUpperCase()) || null;
    if (!talleFinal) return { ok: false, mensaje: "Elegí tu talle para agregarlo al carrito" };
  }
  const clave = `${producto.id}-${colorFinal || "unico"}-${talleFinal || "u"}`;
  const existente = carrito.items.find((i) => i.clave === clave);
  const suma = Math.max(1, Number(cantidad) || 1);

  if (existente) {
    existente.cantidad = Math.min(existente.cantidad + suma, MAX_POR_ITEM, producto.stock);
  } else {
    carrito.items.push({ clave, id: producto.id, color: colorFinal, talle: talleFinal, cantidad: Math.min(suma, MAX_POR_ITEM, producto.stock) });
  }
  return { ok: true };
}

async function actualizar(session, clave, cantidad) {
  const item = obtener(session).items.find((i) => i.clave === clave);
  if (!item) return false;
  const producto = await productoService.obtener(item.id);
  if (!producto) return false;
  item.cantidad = Math.min(Math.max(1, Number(cantidad) || 1), MAX_POR_ITEM, Math.max(1, producto.stock));
  return true;
}

function quitar(session, clave) {
  const carrito = obtener(session);
  carrito.items = carrito.items.filter((i) => i.clave !== clave);
}

function vaciar(session) {
  const carrito = obtener(session);
  carrito.items = [];
  carrito.cupon = null;
}

// Cupón activo y sin vencer
async function buscarCupon(codigo) {
  if (!codigo) return null;
  return db.Cupon.findOne({
    where: {
      codigo: String(codigo).trim().toUpperCase(),
      activo: true,
      [Op.or]: [{ venceEn: null }, { venceEn: { [Op.gt]: new Date() } }],
    },
    raw: true,
  });
}

async function aplicarCupon(session, codigo) {
  const cupon = await buscarCupon(codigo);
  if (!cupon) return false;
  obtener(session).cupon = cupon.codigo;
  return true;
}

function quitarCupon(session) {
  obtener(session).cupon = null;
}

function fijarMedioPago(session, medio) {
  if (["tarjeta", "transferencia"].includes(medio)) obtener(session).medioPago = medio;
}

function fijarEntrega(session, entrega) {
  if (["domicilio", "retiro"].includes(entrega)) obtener(session).entrega = entrega;
}

function fijarCodigoPostal(session, cp) {
  if (!/^\d{4}$/.test(String(cp || ""))) return false;
  obtener(session).codigoPostal = String(cp);
  return true;
}

// Arma todo lo que necesitan las vistas: items con datos del producto y totales
async function resumen(session) {
  const carrito = obtener(session);

  const productos = await productoService.porIds([...new Set(carrito.items.map((i) => i.id))]);
  const porId = new Map(productos.map((p) => [p.id, p]));
  // Si un producto se borró del catálogo, sale del carrito
  carrito.items = carrito.items.filter((i) => porId.has(i.id));

  const unidades = carrito.items.reduce((acc, i) => acc + i.cantidad, 0);
  const mayorista = unidades >= MAYORISTA_DESDE;
  const items = carrito.items.map((i) => {
    const producto = porId.get(i.id);
    const precioMinorista = Number(producto.precio);
    const precioUnitario = mayorista ? Number(producto.precioMayor) : precioMinorista;
    return { ...i, producto, precioMinorista, precioUnitario, subtotal: precioUnitario * i.cantidad };
  });

  const subtotal = items.reduce((acc, i) => acc + i.subtotal, 0);
  const subtotalMinorista = items.reduce((acc, i) => acc + i.precioMinorista * i.cantidad, 0);
  const cuponDb = await buscarCupon(carrito.cupon);
  if (!cuponDb) carrito.cupon = null;
  const cupon = cuponDb ? { codigo: cuponDb.codigo, descripcion: cuponDb.descripcion, porcentaje: Number(cuponDb.porcentaje) } : null;
  const descuentoCupon = cupon ? Math.round(subtotal * cupon.porcentaje) : 0;
  const descuentoPago =
    carrito.medioPago === "transferencia" ? Math.round((subtotal - descuentoCupon) * DESCUENTO_TRANSFERENCIA) : 0;

  const entrega = carrito.entrega || "domicilio";
  const envioGratis = subtotal >= ENVIO_GRATIS_DESDE;
  let envio = null; // null = todavía sin calcular
  if (envioGratis || entrega === "retiro") envio = 0;
  else if (carrito.codigoPostal) envio = COSTO_ENVIO;

  return {
    items,
    cantidad: unidades,
    subtotal,
    // Precio por mayor
    mayorista,
    mayoristaDesde: MAYORISTA_DESDE,
    faltaMayorista: Math.max(0, MAYORISTA_DESDE - unidades),
    subtotalMinorista,
    ahorroMayorista: subtotalMinorista - subtotal,
    cupon,
    descuentoCupon,
    medioPago: carrito.medioPago,
    descuentoPago,
    codigoPostal: carrito.codigoPostal,
    entrega,
    costoEnvio: COSTO_ENVIO,
    envio,
    envioGratis,
    envioGratisDesde: ENVIO_GRATIS_DESDE,
    faltaEnvioGratis: Math.max(0, ENVIO_GRATIS_DESDE - subtotal),
    progresoEnvio: Math.min(100, Math.round((subtotal / ENVIO_GRATIS_DESDE) * 100)),
    total: subtotal - descuentoCupon - descuentoPago + (envio || 0),
    cuotas: CUOTAS,
  };
}

module.exports = {
  MAYORISTA_DESDE,
  cantidadTotal,
  agregar,
  actualizar,
  quitar,
  vaciar,
  aplicarCupon,
  quitarCupon,
  fijarMedioPago,
  fijarEntrega,
  fijarCodigoPostal,
  resumen,
};
