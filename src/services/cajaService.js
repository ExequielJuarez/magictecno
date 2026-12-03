// Caja del local: cada empleado abre su caja con un monto inicial, cobra
// escaneando productos y al final la cierra contando el efectivo (arqueo).
//
// Precios: los mismos de la tienda. En el local el cajero elige si la venta va
// a precio por mayor (lo marca a mano). Los precios de los productos salen
// siempre de la base, nunca de lo que manda el navegador; solo los artículos
// genéricos (lo que no está cargado) llevan el precio que escribe el cajero.
//
// Total = subtotal − descuento (%) + recargo por cuotas (crédito, según la tarjeta).
//
// El cajero ve su caja (ventas, medios de pago, efectivo); nunca costos ni
// ganancias. Eso solo lo ve el admin (resumen(..., { conGanancia: true })).

const db = require("../model/database/models");

const MAYORISTA_DESDE = 3;
const MAX_ITEMS = 200;
const MAX_CANTIDAD = 999;
const MEDIOS = {
  efectivo: "Efectivo",
  debito: "Débito",
  credito: "Crédito",
  transferencia: "Transferencia",
  qr: "QR / Mercado Pago",
};

const q = (sql, replacements = {}, opciones = {}) =>
  db.sequelize.query(sql, { replacements, type: db.Sequelize.QueryTypes.SELECT, ...opciones });
const ejecutar = (sql, replacements = {}, opciones = {}) => db.sequelize.query(sql, { replacements, ...opciones });
// INSERT: devuelve el id nuevo
const insertar = async (sql, replacements = {}, opciones = {}) =>
  (await db.sequelize.query(sql, { replacements, type: db.Sequelize.QueryTypes.INSERT, ...opciones }))[0];
const n = (v) => Math.round(Number(v || 0) * 100) / 100;

class ErrorCaja extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.mensaje = mensaje;
  }
}

// ── Cajas ───────────────────────────────────────────────────
async function abierta(usuarioId) {
  const [caja] = await q("SELECT * FROM cajas WHERE usuario_id = :usuarioId AND estado = 'abierta' ORDER BY id DESC LIMIT 1", { usuarioId });
  return caja ? normalizarCaja(caja) : null;
}

async function obtener(id) {
  const [caja] = await q(
    `SELECT c.*, u.nombre AS emp_nombre, u.apellido AS emp_apellido, u.email AS emp_email
     FROM cajas c JOIN usuarios u ON u.id = c.usuario_id WHERE c.id = :id`,
    { id: Number(id) || 0 }
  );
  return caja ? normalizarCaja(caja) : null;
}

function normalizarCaja(c) {
  return {
    id: c.id,
    usuarioId: c.usuario_id,
    empleado: c.emp_nombre ? `${c.emp_nombre} ${c.emp_apellido || ""}`.trim() : null,
    empleadoEmail: c.emp_email || null,
    estado: c.estado,
    montoInicial: n(c.monto_inicial),
    efectivoEsperado: c.efectivo_esperado === null ? null : n(c.efectivo_esperado),
    efectivoContado: c.efectivo_contado === null ? null : n(c.efectivo_contado),
    diferencia: c.diferencia === null ? null : n(c.diferencia),
    notaCierre: c.nota_cierre || "",
    abiertaEn: c.abierta_en,
    cerradaEn: c.cerrada_en,
  };
}

async function abrir(usuarioId, montoInicial) {
  const monto = n(montoInicial);
  if (!(monto >= 0) || monto > 100000000) throw new ErrorCaja("Ingresá con cuánto efectivo arranca la caja (0 o más)");
  return db.sequelize.transaction(async (t) => {
    // Bloquea al usuario: evita abrir dos cajas a la vez con doble clic
    await ejecutar("SELECT id FROM usuarios WHERE id = :usuarioId FOR UPDATE", { usuarioId }, { transaction: t });
    const [ya] = await q("SELECT id FROM cajas WHERE usuario_id = :usuarioId AND estado = 'abierta'", { usuarioId }, { transaction: t });
    if (ya) return ya.id;
    return insertar("INSERT INTO cajas (usuario_id, monto_inicial) VALUES (:usuarioId, :monto)", { usuarioId, monto }, { transaction: t });
  });
}

// Totales de una caja. conGanancia: solo para el admin (costo y ganancia)
async function resumen(cajaId, { conGanancia = false, transaction } = {}) {
  const op = transaction ? { transaction } : {};
  const [caja] = await q("SELECT * FROM cajas WHERE id = :cajaId", { cajaId }, op);
  if (!caja) return null;
  const [porMedio, movimientos, [conteo], [costos]] = await Promise.all([
    q(
      `SELECT medio_pago, COUNT(*) AS ventas, SUM(total) AS total FROM ventas
       WHERE caja_id = :cajaId AND estado = 'completada' GROUP BY medio_pago`,
      { cajaId },
      op
    ),
    q("SELECT id, tipo, monto, motivo, creado_en FROM caja_movimientos WHERE caja_id = :cajaId ORDER BY id DESC", { cajaId }, op),
    q(
      `SELECT SUM(estado = 'completada') AS ventas, SUM(estado = 'anulada') AS anuladas,
              COALESCE(SUM(CASE WHEN estado = 'completada' THEN unidades END), 0) AS unidades
       FROM ventas WHERE caja_id = :cajaId`,
      { cajaId },
      op
    ),
    conGanancia
      ? q(
          `SELECT COALESCE(SUM(i.costo_unitario * i.cantidad), 0) AS costo
           FROM venta_items i JOIN ventas v ON v.id = i.venta_id
           WHERE v.caja_id = :cajaId AND v.estado = 'completada'`,
          { cajaId },
          op
        )
      : [{}],
  ]);

  const medios = Object.entries(MEDIOS).map(([clave, nombre]) => {
    const fila = porMedio.find((f) => f.medio_pago === clave);
    return { clave, nombre, ventas: Number(fila?.ventas || 0), total: n(fila?.total) };
  });
  const totalVendido = n(medios.reduce((a, m) => a + m.total, 0));
  const efectivoVentas = medios.find((m) => m.clave === "efectivo").total;
  const ingresos = n(movimientos.filter((m) => m.tipo === "ingreso").reduce((a, m) => a + Number(m.monto), 0));
  const retiros = n(movimientos.filter((m) => m.tipo === "retiro").reduce((a, m) => a + Number(m.monto), 0));
  const montoInicial = n(caja.monto_inicial);

  const datos = {
    medios,
    totalVendido,
    ventas: Number(conteo?.ventas || 0),
    anuladas: Number(conteo?.anuladas || 0),
    unidades: Number(conteo?.unidades || 0),
    montoInicial,
    efectivoVentas,
    otrosMedios: n(totalVendido - efectivoVentas),
    ingresos,
    retiros,
    efectivoEnCaja: n(montoInicial + efectivoVentas + ingresos - retiros),
    movimientos: movimientos.map((m) => ({ id: m.id, tipo: m.tipo, monto: n(m.monto), motivo: m.motivo, fecha: m.creado_en })),
  };
  if (conGanancia) {
    datos.costo = n(costos.costo);
    datos.ganancia = n(totalVendido - datos.costo);
  }
  return datos;
}

// Ventas de una caja (las más nuevas primero), con sus productos
async function ventasDe(cajaId, { limite = 500, conCosto = false } = {}) {
  const ventas = await q(
    `SELECT id, estado, medio_pago, unidades, mayorista, subtotal_minorista, descuento_pct, descuento, tarjeta, cuotas,
       recargo_pct, recargo, comprobante, total, paga_con, vuelto, creado_en, anulada_en, editada_en
     FROM ventas WHERE caja_id = :cajaId ORDER BY id DESC LIMIT ${Math.max(1, Math.min(Number(limite) || 500, 2000))}`,
    { cajaId }
  );
  if (!ventas.length) return [];
  const items = await q(
    `SELECT venta_id, producto_id, nombre, codigo, cantidad, precio_unitario, costo_unitario, subtotal
     FROM venta_items WHERE venta_id IN (:ids) ORDER BY id`,
    { ids: ventas.map((v) => v.id) }
  );
  return ventas.map((v) => normalizarVenta(v, items.filter((i) => i.venta_id === v.id), conCosto));
}

function normalizarVenta(v, items, conCosto = false) {
  return {
    id: v.id,
    estado: v.estado,
    medioPago: v.medio_pago,
    medio: MEDIOS[v.medio_pago] || v.medio_pago,
    unidades: v.unidades,
    mayorista: Boolean(v.mayorista),
    subtotalMinorista: n(v.subtotal_minorista),
    subtotal: n(Number(v.total) - Number(v.recargo || 0) + Number(v.descuento || 0)),
    descuentoPct: n(v.descuento_pct),
    descuento: n(v.descuento),
    tarjeta: v.tarjeta || null,
    cuotas: v.cuotas || null,
    recargoPct: n(v.recargo_pct),
    recargo: n(v.recargo),
    comprobante: v.comprobante || "recibo",
    total: n(v.total),
    // Lo que se ahorró por precio por mayor (sin contar descuento ni recargo)
    ahorro: n(Number(v.subtotal_minorista) - (Number(v.total) - Number(v.recargo || 0) + Number(v.descuento || 0))),
    pagaCon: v.paga_con === null ? null : n(v.paga_con),
    vuelto: v.vuelto === null ? null : n(v.vuelto),
    fecha: v.creado_en,
    anuladaEn: v.anulada_en,
    editadaEn: v.editada_en || null,
    items: items.map((i) => ({
      productoId: i.producto_id,
      generico: !i.producto_id && !i.codigo,
      nombre: i.nombre,
      codigo: i.codigo,
      cantidad: i.cantidad,
      precio: n(i.precio_unitario),
      subtotal: n(i.subtotal),
      ...(conCosto ? { costo: n(i.costo_unitario) } : {}),
    })),
  };
}

async function venta(id) {
  const [v] = await q(
    `SELECT v.*, u.nombre AS emp_nombre FROM ventas v JOIN usuarios u ON u.id = v.usuario_id WHERE v.id = :id`,
    { id: Number(id) || 0 }
  );
  if (!v) return null;
  const items = await q("SELECT * FROM venta_items WHERE venta_id = :id ORDER BY id", { id: v.id });
  return { ...normalizarVenta(v, items), cajaId: v.caja_id, usuarioId: v.usuario_id, empleado: v.emp_nombre };
}

// ── Productos (lector y buscador) ───────────────────────────
function productoParaCaja(p) {
  const precio = n(p.precio);
  const mayor = p.precio_mayor && Number(p.precio_mayor) > 0 ? n(p.precio_mayor) : precio;
  return { id: p.id, nombre: p.nombre, codigo: p.codigo_barras || null, precio, precioMayor: mayor, stock: p.stock, imagen: p.imagen || null };
}

const COLUMNAS_PRODUCTO = `p.id, p.nombre, p.codigo_barras, p.precio, p.precio_mayor, p.stock,
  (SELECT ruta FROM producto_imagenes i WHERE i.producto_id = p.id ORDER BY i.orden, i.id LIMIT 1) AS imagen`;

// Lo que escribe el lector (o el cajero):
//   un código de barras → ese producto
//   un número corto (hasta 6 cifras) → el producto con ese número (#id)
//   texto → los que coinciden por nombre
async function buscarProducto(texto) {
  const t = String(texto || "").trim().slice(0, 60);
  if (!t) return { exacto: null, resultados: [] };

  const [porCodigo] = await q(`SELECT ${COLUMNAS_PRODUCTO} FROM productos p WHERE p.codigo_barras = :t`, { t });
  if (porCodigo) return { exacto: productoParaCaja(porCodigo), resultados: [] };

  const id = t.replace(/^#/, "");
  if (/^\d{1,6}$/.test(id)) {
    const [porId] = await q(`SELECT ${COLUMNAS_PRODUCTO} FROM productos p WHERE p.id = :id`, { id: Number(id) });
    if (porId) return { exacto: productoParaCaja(porId), resultados: [] };
  }

  // Por nombre: todas las palabras tienen que aparecer
  const palabras = t.split(/\s+/).filter(Boolean).slice(0, 6);
  const filtro = palabras.map((_, i) => `p.nombre LIKE :p${i}`).join(" AND ");
  const reemplazos = Object.fromEntries(palabras.map((p, i) => [`p${i}`, `%${p.replace(/[%_\\]/g, "\\$&")}%`]));
  const filas = await q(
    `SELECT ${COLUMNAS_PRODUCTO} FROM productos p WHERE ${filtro} ORDER BY p.stock > 0 DESC, p.nombre LIMIT 12`,
    reemplazos
  );
  return { exacto: null, resultados: filas.map(productoParaCaja) };
}

// Guarda un código de barras en un producto (el lector leyó uno que no estaba cargado)
async function vincularCodigo(productoId, codigo) {
  const c = String(codigo || "").trim();
  if (!/^[0-9A-Za-z\-.]{4,40}$/.test(c)) throw new ErrorCaja("Ese código no parece válido");
  const [otro] = await q("SELECT id, nombre FROM productos WHERE codigo_barras = :c AND id <> :productoId", { c, productoId });
  if (otro) throw new ErrorCaja(`Ese código ya es de “${otro.nombre}”`);
  const [existe] = await q("SELECT id FROM productos WHERE id = :productoId", { productoId });
  if (!existe) throw new ErrorCaja("Producto no encontrado");
  await ejecutar("UPDATE productos SET codigo_barras = :c WHERE id = :productoId", { c, productoId });
  return c;
}

// ── Ventas ──────────────────────────────────────────────────
const MEDIO_PAGO_ERROR = "Elegí la forma de pago";

// Descuento (%) válido: de 0 a 100, con hasta 2 decimales
function descuentoValido(pct) {
  const d = n(pct);
  if (!(d >= 0) || d > 100) throw new ErrorCaja("El descuento tiene que ser entre 0% y 100%");
  return d;
}

// Crédito: tarjeta y cuotas (con su recargo). Otros medios: sin recargo.
async function opcionesDePago({ medioPago, tarjetaId, cuotas }, op = {}) {
  if (!MEDIOS[medioPago]) throw new ErrorCaja(MEDIO_PAGO_ERROR);
  if (medioPago !== "credito") return { tarjeta: null, cuotas: null, recargoPct: 0 };
  const [fila] = await q(
    `SELECT t.nombre, c.cuotas, c.recargo FROM tarjeta_cuotas c JOIN tarjetas t ON t.id = c.tarjeta_id
     WHERE t.id = :tarjetaId AND c.cuotas = :cuotas AND t.activa = 1`,
    { tarjetaId: Number(tarjetaId) || 0, cuotas: Number(cuotas) || 0 },
    op
  );
  if (!fila) throw new ErrorCaja("Elegí la tarjeta y la cantidad de cuotas");
  return { tarjeta: fila.nombre, cuotas: fila.cuotas, recargoPct: n(fila.recargo) };
}

// subtotal → descuento → recargo → total
function calcularImportes(subtotal, descuentoPct, recargoPct) {
  const descuento = n((subtotal * descuentoPct) / 100);
  const base = n(subtotal - descuento);
  const recargo = n((base * recargoPct) / 100);
  return { descuento, base, recargo, total: n(base + recargo) };
}

function efectivoYVuelto(medioPago, pagaCon, total) {
  if (medioPago !== "efectivo") return { paga: null, vuelto: null };
  const paga = pagaCon === undefined || pagaCon === null || pagaCon === "" ? total : n(pagaCon);
  if (!(paga >= total)) throw new ErrorCaja("El efectivo que entrega el cliente no alcanza para el total");
  if (paga > total + 10000000) throw new ErrorCaja("Revisá con cuánto paga el cliente");
  return { paga, vuelto: n(paga - total) };
}

// items: [{ id, cantidad }] o genéricos [{ generico: true, nombre, precio, cantidad }]
// porMayor: el cajero eligió precio por mayor · descuentoPct: 0 a 100
// medioPago: efectivo | debito | credito (con tarjetaId y cuotas) | transferencia | qr
// pagaCon: solo efectivo (opcional: si no se indica, se toma justo) · comprobante: recibo | factura
async function cobrar(usuarioId, { items, medioPago, pagaCon, porMayor, descuentoPct, tarjetaId, cuotas, comprobante }) {
  if (!MEDIOS[medioPago]) throw new ErrorCaja(MEDIO_PAGO_ERROR);
  const pedidos = new Map();
  const genericos = [];
  for (const i of [].concat(items || []).slice(0, MAX_ITEMS)) {
    const cantidad = Math.min(Math.floor(Number(i?.cantidad)), MAX_CANTIDAD);
    if (!(cantidad > 0)) continue;
    if (i?.generico) {
      const nombre = String(i.nombre || "").trim().replace(/\s+/g, " ").slice(0, 150);
      const precio = n(i.precio);
      if (nombre.length < 2) throw new ErrorCaja("Escribí el nombre del artículo genérico");
      if (!(precio > 0) || precio > 100000000) throw new ErrorCaja(`Revisá el precio de “${nombre}”`);
      genericos.push({ nombre, precio, cantidad });
      continue;
    }
    const id = Number(i?.id);
    if (!id) continue;
    pedidos.set(id, Math.min((pedidos.get(id) || 0) + cantidad, MAX_CANTIDAD));
  }
  if (!pedidos.size && !genericos.length) throw new ErrorCaja("Agregá al menos un producto");
  const descPct = descuentoValido(descuentoPct);
  const tipoComprobante = comprobante === "factura" ? "factura" : "recibo";
  const mayorista = Boolean(porMayor) && porMayor !== "0" && porMayor !== "false";

  return db.sequelize.transaction(async (t) => {
    const op = { transaction: t };
    const [caja] = await q(
      "SELECT id FROM cajas WHERE usuario_id = :usuarioId AND estado = 'abierta' ORDER BY id DESC LIMIT 1 FOR UPDATE",
      { usuarioId },
      op
    );
    if (!caja) throw new ErrorCaja("Tu caja está cerrada. Abrila para cobrar.");
    const pago = await opcionesDePago({ medioPago, tarjetaId, cuotas }, op);

    const productos = pedidos.size
      ? await q(
          "SELECT id, nombre, codigo_barras, precio, precio_mayor, costo, stock FROM productos WHERE id IN (:ids) FOR UPDATE",
          { ids: [...pedidos.keys()] },
          op
        )
      : [];
    if (productos.length !== pedidos.size) throw new ErrorCaja("Uno de los productos ya no existe. Sacalo de la venta y volvé a buscarlo.");

    const lineas = productos.map((p) => {
      const cantidad = pedidos.get(p.id);
      const minorista = n(p.precio);
      const mayor = p.precio_mayor && Number(p.precio_mayor) > 0 ? n(p.precio_mayor) : minorista;
      const precio = mayorista ? mayor : minorista;
      return { productoId: p.id, nombre: p.nombre, codigo: p.codigo_barras, costo: n(p.costo), cantidad, precio, minorista, subtotal: n(precio * cantidad) };
    });
    for (const g of genericos) {
      lineas.push({ productoId: null, nombre: g.nombre, codigo: null, costo: 0, cantidad: g.cantidad, precio: g.precio, minorista: g.precio, subtotal: n(g.precio * g.cantidad) });
    }
    const unidades = lineas.reduce((a, l) => a + l.cantidad, 0);
    const subtotal = n(lineas.reduce((a, l) => a + l.subtotal, 0));
    const subtotalMinorista = n(lineas.reduce((a, l) => a + l.minorista * l.cantidad, 0));
    const { descuento, recargo, total } = calcularImportes(subtotal, descPct, pago.recargoPct);
    const { paga, vuelto } = efectivoYVuelto(medioPago, pagaCon, total);

    const ventaId = await insertar(
      `INSERT INTO ventas (caja_id, usuario_id, medio_pago, unidades, mayorista, subtotal_minorista, descuento_pct, descuento,
         tarjeta, cuotas, recargo_pct, recargo, comprobante, total, paga_con, vuelto)
       VALUES (:cajaId, :usuarioId, :medioPago, :unidades, :mayorista, :subtotalMinorista, :descPct, :descuento,
         :tarjeta, :cuotas, :recargoPct, :recargo, :comprobante, :total, :paga, :vuelto)`,
      {
        cajaId: caja.id,
        usuarioId,
        medioPago,
        unidades: Math.min(unidades, 65535),
        mayorista: mayorista ? 1 : 0,
        subtotalMinorista,
        descPct,
        descuento,
        tarjeta: pago.tarjeta,
        cuotas: pago.cuotas,
        recargoPct: pago.recargoPct,
        recargo,
        comprobante: tipoComprobante,
        total,
        paga,
        vuelto,
      },
      op
    );
    for (const l of lineas) {
      await ejecutar(
        `INSERT INTO venta_items (venta_id, producto_id, nombre, codigo, cantidad, precio_unitario, costo_unitario, subtotal)
         VALUES (:ventaId, :productoId, :nombre, :codigo, :cantidad, :precio, :costo, :subtotal)`,
        { ventaId, ...l },
        op
      );
      // El stock nunca queda negativo (si el sistema tenía menos, queda en 0). Los genéricos no tienen stock.
      if (l.productoId) {
        await ejecutar("UPDATE productos SET stock = GREATEST(CAST(stock AS SIGNED) - :cantidad, 0) WHERE id = :id", { cantidad: l.cantidad, id: l.productoId }, op);
      }
    }
    return { ventaId, subtotal, descuento, recargo, total, vuelto, mayorista, unidades, tarjeta: pago.tarjeta, cuotas: pago.cuotas, comprobante: tipoComprobante };
  });
}

// Corrige la forma de pago (y el comprobante) de una venta de una caja abierta.
// El descuento y los productos quedan igual; el recargo se recalcula.
async function editar(ventaId, datos, { usuarioId = null, esAdmin = false } = {}) {
  return db.sequelize.transaction(async (t) => {
    const op = { transaction: t };
    const [v] = await q(
      `SELECT v.*, c.usuario_id AS caja_usuario, c.estado AS caja_estado
       FROM ventas v JOIN cajas c ON c.id = v.caja_id WHERE v.id = :ventaId FOR UPDATE`,
      { ventaId: Number(ventaId) || 0 },
      op
    );
    if (!v) throw new ErrorCaja("Venta no encontrada");
    if (!esAdmin && v.caja_usuario !== usuarioId) throw new ErrorCaja("Esa venta es de otra caja");
    if (v.caja_estado !== "abierta") throw new ErrorCaja("La caja de esa venta ya está cerrada");
    if (v.estado === "anulada") throw new ErrorCaja("La venta está anulada");

    const medioPago = datos.medioPago;
    const pago = await opcionesDePago({ medioPago, tarjetaId: datos.tarjetaId, cuotas: datos.cuotas }, op);
    const base = n(Number(v.total) - Number(v.recargo || 0));
    const recargo = n((base * pago.recargoPct) / 100);
    const total = n(base + recargo);
    const { paga, vuelto } = efectivoYVuelto(medioPago, datos.pagaCon, total);
    const comprobante = datos.comprobante === "factura" ? "factura" : datos.comprobante === "recibo" ? "recibo" : v.comprobante;
    await ejecutar(
      `UPDATE ventas SET medio_pago = :medioPago, tarjeta = :tarjeta, cuotas = :cuotas, recargo_pct = :recargoPct, recargo = :recargo,
         total = :total, paga_con = :paga, vuelto = :vuelto, comprobante = :comprobante, editada_en = NOW() WHERE id = :id`,
      { id: v.id, medioPago, tarjeta: pago.tarjeta, cuotas: pago.cuotas, recargoPct: pago.recargoPct, recargo, total, paga, vuelto, comprobante },
      op
    );
    return { ventaId: v.id, total, vuelto };
  });
}

// Anula una venta de la caja abierta del empleado: devuelve el stock.
// (El admin puede anular cualquiera de una caja abierta.)
async function anular(ventaId, { usuarioId = null, esAdmin = false } = {}) {
  return db.sequelize.transaction(async (t) => {
    const op = { transaction: t };
    const [v] = await q(
      `SELECT v.id, v.estado, v.caja_id, c.usuario_id, c.estado AS caja_estado
       FROM ventas v JOIN cajas c ON c.id = v.caja_id WHERE v.id = :ventaId FOR UPDATE`,
      { ventaId: Number(ventaId) || 0 },
      op
    );
    if (!v) throw new ErrorCaja("Venta no encontrada");
    if (!esAdmin && v.usuario_id !== usuarioId) throw new ErrorCaja("Esa venta es de otra caja");
    if (v.caja_estado !== "abierta") throw new ErrorCaja("La caja de esa venta ya está cerrada");
    if (v.estado === "anulada") throw new ErrorCaja("La venta ya estaba anulada");

    const items = await q("SELECT producto_id, cantidad FROM venta_items WHERE venta_id = :id AND producto_id IS NOT NULL", { id: v.id }, op);
    for (const i of items) {
      await ejecutar("UPDATE productos SET stock = stock + :cantidad WHERE id = :id", { cantidad: i.cantidad, id: i.producto_id }, op);
    }
    await ejecutar("UPDATE ventas SET estado = 'anulada', anulada_en = NOW() WHERE id = :id", { id: v.id }, op);
    return v.id;
  });
}

// ── Movimientos de efectivo y cierre ────────────────────────
async function movimiento(usuarioId, { tipo, monto, motivo }) {
  if (!["ingreso", "retiro"].includes(tipo)) throw new ErrorCaja("Elegí si es un ingreso o un retiro");
  const importe = n(monto);
  if (!(importe > 0) || importe > 100000000) throw new ErrorCaja("Ingresá un monto mayor a 0");
  const texto = String(motivo || "").trim().slice(0, 120);
  if (texto.length < 3) throw new ErrorCaja("Escribí el motivo (ej: pago a proveedor, cambio)");

  return db.sequelize.transaction(async (t) => {
    const op = { transaction: t };
    const [caja] = await q("SELECT id FROM cajas WHERE usuario_id = :usuarioId AND estado = 'abierta' FOR UPDATE", { usuarioId }, op);
    if (!caja) throw new ErrorCaja("Tu caja está cerrada");
    if (tipo === "retiro") {
      const { efectivoEnCaja } = await resumen(caja.id, { transaction: t });
      if (importe > efectivoEnCaja) throw new ErrorCaja(`No podés retirar más de lo que hay en la caja (${formato(efectivoEnCaja)})`);
    }
    await ejecutar(
      "INSERT INTO caja_movimientos (caja_id, tipo, monto, motivo) VALUES (:cajaId, :tipo, :importe, :texto)",
      { cajaId: caja.id, tipo, importe, texto },
      op
    );
  });
}

async function cerrar(usuarioId, { efectivoContado, nota }) {
  const contado = n(efectivoContado);
  if (efectivoContado === "" || efectivoContado === undefined || !(contado >= 0)) {
    throw new ErrorCaja("Contá el efectivo de la caja e ingresá el total");
  }
  return db.sequelize.transaction(async (t) => {
    const op = { transaction: t };
    const [caja] = await q("SELECT id FROM cajas WHERE usuario_id = :usuarioId AND estado = 'abierta' FOR UPDATE", { usuarioId }, op);
    if (!caja) throw new ErrorCaja("No tenés una caja abierta");
    const { efectivoEnCaja } = await resumen(caja.id, { transaction: t });
    await ejecutar(
      `UPDATE cajas SET estado = 'cerrada', cerrada_en = NOW(), efectivo_esperado = :esperado,
         efectivo_contado = :contado, diferencia = :diferencia, nota_cierre = :nota WHERE id = :id`,
      {
        id: caja.id,
        esperado: efectivoEnCaja,
        contado,
        diferencia: n(contado - efectivoEnCaja),
        nota: String(nota || "").trim().slice(0, 255) || null,
      },
      op
    );
    return caja.id;
  });
}

// ── Tarjetas de crédito y cuotas ────────────────────────────
const MAX_CUOTAS = 24;

async function tarjetas({ soloActivas = false } = {}) {
  const [lista, cuotas] = await Promise.all([
    q(`SELECT id, nombre, activa, orden FROM tarjetas ${soloActivas ? "WHERE activa = 1" : ""} ORDER BY orden, nombre`),
    q("SELECT tarjeta_id, cuotas, recargo FROM tarjeta_cuotas ORDER BY cuotas"),
  ]);
  return lista.map((t) => ({
    id: t.id,
    nombre: t.nombre,
    activa: Boolean(t.activa),
    cuotas: cuotas.filter((c) => c.tarjeta_id === t.id).map((c) => ({ cuotas: c.cuotas, recargo: n(c.recargo) })),
  }));
}

// recargos: { "1": "0", "3": "10", ... } (cuotas vacías = no se ofrecen)
async function guardarTarjeta(id, { nombre, activa, recargos }) {
  const texto = String(nombre || "").trim().replace(/\s+/g, " ").slice(0, 60);
  if (texto.length < 2) throw new ErrorCaja("Escribí el nombre de la tarjeta");
  const filas = [];
  for (let c = 1; c <= MAX_CUOTAS; c++) {
    const valor = recargos?.[c];
    if (valor === undefined || valor === null || String(valor).trim() === "") continue;
    const r = n(String(valor).replace(",", "."));
    if (!(r >= 0) || r > 500) throw new ErrorCaja(`Revisá el recargo de ${c} ${c === 1 ? "cuota" : "cuotas"} (0 a 500%)`);
    filas.push([c, r]);
  }
  if (!filas.length) throw new ErrorCaja("Cargá al menos una opción de cuotas (por ejemplo 1 cuota con 0%)");
  return db.sequelize.transaction(async (t) => {
    const op = { transaction: t };
    const [repetida] = await q("SELECT id FROM tarjetas WHERE nombre = :texto AND id <> :id", { texto, id: Number(id) || 0 }, op);
    if (repetida) throw new ErrorCaja(`Ya hay una tarjeta llamada “${texto}”`);
    let tarjetaId = Number(id) || 0;
    if (tarjetaId) {
      const [existe] = await q("SELECT id FROM tarjetas WHERE id = :tarjetaId", { tarjetaId }, op);
      if (!existe) throw new ErrorCaja("Tarjeta no encontrada");
      await ejecutar("UPDATE tarjetas SET nombre = :texto, activa = :activa WHERE id = :tarjetaId", { texto, activa: activa ? 1 : 0, tarjetaId }, op);
    } else {
      const [{ orden }] = await q("SELECT COALESCE(MAX(orden), -1) + 1 AS orden FROM tarjetas", {}, op);
      tarjetaId = await insertar("INSERT INTO tarjetas (nombre, activa, orden) VALUES (:texto, 1, :orden)", { texto, orden }, op);
    }
    await ejecutar("DELETE FROM tarjeta_cuotas WHERE tarjeta_id = :tarjetaId", { tarjetaId }, op);
    for (const [cuotas, recargo] of filas) {
      await ejecutar("INSERT INTO tarjeta_cuotas (tarjeta_id, cuotas, recargo) VALUES (:tarjetaId, :cuotas, :recargo)", { tarjetaId, cuotas, recargo }, op);
    }
    return tarjetaId;
  });
}

// Las ventas guardan el nombre de la tarjeta, así que borrarla no cambia el historial
async function borrarTarjeta(id) {
  await ejecutar("DELETE FROM tarjetas WHERE id = :id", { id: Number(id) || 0 });
}

// ── Estadísticas de una caja (sin costos ni ganancias: las ve el cajero) ──
async function estadisticas(cajaId) {
  const [[g], top, horas, comprobantes] = await Promise.all([
    q(
      `SELECT COUNT(*) AS ventas, COALESCE(SUM(total), 0) AS total, COALESCE(SUM(unidades), 0) AS unidades,
         COALESCE(SUM(descuento), 0) AS descuentos, COALESCE(SUM(recargo), 0) AS recargos, COALESCE(SUM(mayorista), 0) AS mayoristas
       FROM ventas WHERE caja_id = :cajaId AND estado = 'completada'`,
      { cajaId }
    ),
    q(
      `SELECT i.nombre, SUM(i.cantidad) AS unidades, SUM(i.subtotal) AS total, MAX(i.producto_id IS NULL AND i.codigo IS NULL) AS generico
       FROM venta_items i JOIN ventas v ON v.id = i.venta_id
       WHERE v.caja_id = :cajaId AND v.estado = 'completada'
       GROUP BY COALESCE(i.producto_id, CONCAT('g:', i.nombre)), i.nombre ORDER BY unidades DESC, total DESC LIMIT 5`,
      { cajaId }
    ),
    q(
      `SELECT HOUR(creado_en) AS hora, COUNT(*) AS ventas, SUM(total) AS total FROM ventas
       WHERE caja_id = :cajaId AND estado = 'completada' GROUP BY HOUR(creado_en) ORDER BY hora`,
      { cajaId }
    ),
    q("SELECT comprobante, COUNT(*) AS ventas FROM ventas WHERE caja_id = :cajaId AND estado = 'completada' GROUP BY comprobante", { cajaId }),
  ]);
  const ventas = Number(g.ventas);
  return {
    ventas,
    total: n(g.total),
    unidades: Number(g.unidades),
    ticketPromedio: ventas ? n(g.total / ventas) : 0,
    descuentos: n(g.descuentos),
    recargos: n(g.recargos),
    mayoristas: Number(g.mayoristas),
    top: top.map((p) => ({ nombre: p.nombre, unidades: Number(p.unidades), total: n(p.total), generico: Boolean(Number(p.generico)) })),
    horas: horas.map((h) => ({ hora: Number(h.hora), ventas: Number(h.ventas), total: n(h.total) })),
    recibos: Number(comprobantes.find((c) => c.comprobante === "recibo")?.ventas || 0),
    facturas: Number(comprobantes.find((c) => c.comprobante === "factura")?.ventas || 0),
  };
}

// ── Lista de artículos de la pantalla Vender (paginada, sin scroll) ──
async function articulos({ texto = "", pagina = 1, porPagina = 8 } = {}) {
  const t = String(texto || "").trim().slice(0, 60);
  const tope = Math.max(3, Math.min(Number(porPagina) || 8, 40));
  const filtros = [];
  const r = {};
  if (t) {
    const palabras = t.split(/\s+/).filter(Boolean).slice(0, 6);
    const escapar = (x) => x.replace(/[%_\\]/g, "\\$&");
    const porNombre = palabras.map((p, i) => ((r[`p${i}`] = `%${escapar(p)}%`), `p.nombre LIKE :p${i}`)).join(" AND ");
    r.codigo = `${escapar(t)}%`;
    r.id = /^#?\d{1,6}$/.test(t) ? Number(t.replace("#", "")) : 0;
    filtros.push(`((${porNombre}) OR p.codigo_barras LIKE :codigo OR p.id = :id)`);
  }
  const where = filtros.length ? "WHERE " + filtros.join(" AND ") : "";
  const [{ total }] = await q(`SELECT COUNT(*) AS total FROM productos p ${where}`, r);
  const paginas = Math.max(1, Math.ceil(Number(total) / tope));
  const actual = Math.min(Math.max(1, Math.floor(Number(pagina)) || 1), paginas);
  const filas = await q(
    `SELECT ${COLUMNAS_PRODUCTO} FROM productos p ${where}
     ORDER BY ${t ? "(p.codigo_barras = :exacto) DESC, (p.stock > 0) DESC, p.nombre" : "p.id DESC"}
     LIMIT ${tope} OFFSET ${(actual - 1) * tope}`,
    { ...r, exacto: t }
  );
  return { items: filas.map(productoParaCaja), total: Number(total), pagina: actual, paginas };
}

// ── Listados ────────────────────────────────────────────────
// Cajas con sus totales (para el historial del empleado y el panel admin)
function filtrosDeCajas({ usuarioId = null, estado = "", desde = null, hasta = null } = {}) {
  const filtros = [];
  const r = {};
  if (usuarioId) (filtros.push("c.usuario_id = :usuarioId"), (r.usuarioId = Number(usuarioId)));
  if (estado === "abierta" || estado === "cerrada") (filtros.push("c.estado = :estado"), (r.estado = estado));
  if (desde) (filtros.push("c.abierta_en >= :desde"), (r.desde = desde));
  if (hasta) (filtros.push("c.abierta_en < :hasta"), (r.hasta = hasta));
  return { where: filtros.length ? "WHERE " + filtros.join(" AND ") : "", r };
}

// pagina: 1, 2, 3… (de a "limite" cajas, las más nuevas primero)
async function listar({ limite = 100, pagina = 1, ...filtros } = {}) {
  const { where, r } = filtrosDeCajas(filtros);
  const tope = Math.max(1, Math.min(Number(limite) || 100, 500));
  const desdeFila = (Math.max(1, Math.floor(Number(pagina)) || 1) - 1) * tope;
  const filas = await q(
    `SELECT c.*, u.nombre AS emp_nombre, u.apellido AS emp_apellido, u.email AS emp_email,
       (SELECT COUNT(*) FROM ventas v WHERE v.caja_id = c.id AND v.estado = 'completada') AS cant_ventas,
       (SELECT COALESCE(SUM(total), 0) FROM ventas v WHERE v.caja_id = c.id AND v.estado = 'completada') AS total_vendido
     FROM cajas c JOIN usuarios u ON u.id = c.usuario_id
     ${where}
     ORDER BY c.abierta_en DESC, c.id DESC LIMIT ${tope} OFFSET ${desdeFila}`,
    r
  );
  return filas.map((f) => ({ ...normalizarCaja(f), ventas: Number(f.cant_ventas), totalVendido: n(f.total_vendido) }));
}

// Totales de todas las cajas que cumplen los filtros (no solo la página que se ve)
async function totalesDe(filtros = {}) {
  const { where, r } = filtrosDeCajas(filtros);
  const [t] = await q(
    `SELECT COUNT(*) AS cajas, SUM(c.estado = 'abierta') AS abiertas, COALESCE(SUM(c.diferencia), 0) AS diferencia,
       (SELECT COUNT(*) FROM ventas v JOIN cajas c ON c.id = v.caja_id ${where ? where + " AND" : "WHERE"} v.estado = 'completada') AS ventas,
       (SELECT COALESCE(SUM(v.total), 0) FROM ventas v JOIN cajas c ON c.id = v.caja_id ${where ? where + " AND" : "WHERE"} v.estado = 'completada') AS vendido
     FROM cajas c ${where}`,
    r
  );
  return {
    cajas: Number(t.cajas),
    abiertas: Number(t.abiertas || 0),
    diferencia: n(t.diferencia),
    ventas: Number(t.ventas),
    vendido: n(t.vendido),
  };
}

// Todos los que abrieron alguna caja (cajeros, ex cajeros y admins) para el filtro del panel
async function responsables() {
  const filas = await q(
    `SELECT DISTINCT u.id, u.nombre, u.apellido, u.rol FROM cajas c JOIN usuarios u ON u.id = c.usuario_id
     UNION SELECT u.id, u.nombre, u.apellido, u.rol FROM usuarios u WHERE u.rol = 'cajero'
     ORDER BY nombre, apellido`
  );
  return filas.map((f) => ({ id: f.id, nombre: `${f.nombre} ${f.apellido || ""}`.trim(), rol: f.rol }));
}

// Empleados con rol cajero (y si tienen la caja abierta)
async function empleados() {
  const filas = await q(
    `SELECT u.id, u.nombre, u.apellido, u.email, u.creado_en,
       (SELECT c.id FROM cajas c WHERE c.usuario_id = u.id AND c.estado = 'abierta' LIMIT 1) AS caja_abierta,
       (SELECT MAX(c.abierta_en) FROM cajas c WHERE c.usuario_id = u.id) AS ultima_caja
     FROM usuarios u WHERE u.rol = 'cajero' ORDER BY u.nombre, u.apellido`
  );
  return filas.map((f) => ({
    id: f.id,
    nombre: `${f.nombre} ${f.apellido || ""}`.trim(),
    email: f.email,
    alta: f.creado_en,
    cajaAbierta: f.caja_abierta || null,
    ultimaCaja: f.ultima_caja,
  }));
}

const formato = (v) => "$" + n(v).toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

module.exports = {
  MEDIOS,
  editar,
  tarjetas,
  guardarTarjeta,
  borrarTarjeta,
  estadisticas,
  articulos,
  calcularImportes,
  MAYORISTA_DESDE,
  ErrorCaja,
  abierta,
  obtener,
  abrir,
  resumen,
  ventasDe,
  venta,
  buscarProducto,
  vincularCodigo,
  cobrar,
  anular,
  movimiento,
  cerrar,
  listar,
  totalesDe,
  responsables,
  empleados,
};
