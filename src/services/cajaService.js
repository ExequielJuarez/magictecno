// Caja del local: cada empleado abre su caja con un monto inicial, cobra
// escaneando productos y al final la cierra contando el efectivo (arqueo).
//
// Precios: los mismos de la tienda. Desde 3 unidades (iguales o surtidas)
// toda la venta va a precio por mayor. Los precios salen siempre de la base,
// nunca de lo que manda el navegador.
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
    `SELECT id, estado, medio_pago, unidades, mayorista, subtotal_minorista, total, paga_con, vuelto, creado_en, anulada_en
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
    total: n(v.total),
    ahorro: n(v.subtotal_minorista - v.total),
    pagaCon: v.paga_con === null ? null : n(v.paga_con),
    vuelto: v.vuelto === null ? null : n(v.vuelto),
    fecha: v.creado_en,
    anuladaEn: v.anulada_en,
    items: items.map((i) => ({
      productoId: i.producto_id,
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
// items: [{ id, cantidad }] · medioPago: efectivo | debito | credito | transferencia | qr
// pagaCon: solo efectivo (opcional: si no se indica, se toma justo)
async function cobrar(usuarioId, { items, medioPago, pagaCon }) {
  if (!MEDIOS[medioPago]) throw new ErrorCaja("Elegí el medio de pago");
  const pedidos = new Map();
  for (const i of [].concat(items || []).slice(0, MAX_ITEMS)) {
    const id = Number(i?.id);
    const cantidad = Math.floor(Number(i?.cantidad));
    if (!id || !(cantidad > 0)) continue;
    pedidos.set(id, Math.min((pedidos.get(id) || 0) + cantidad, MAX_CANTIDAD));
  }
  if (!pedidos.size) throw new ErrorCaja("Agregá al menos un producto");

  return db.sequelize.transaction(async (t) => {
    const op = { transaction: t };
    const [caja] = await q(
      "SELECT id FROM cajas WHERE usuario_id = :usuarioId AND estado = 'abierta' ORDER BY id DESC LIMIT 1 FOR UPDATE",
      { usuarioId },
      op
    );
    if (!caja) throw new ErrorCaja("Tu caja está cerrada. Abrila para cobrar.");

    const productos = await q(
      "SELECT id, nombre, codigo_barras, precio, precio_mayor, costo, stock FROM productos WHERE id IN (:ids) FOR UPDATE",
      { ids: [...pedidos.keys()] },
      op
    );
    if (productos.length !== pedidos.size) throw new ErrorCaja("Uno de los productos ya no existe. Sacalo de la venta y volvé a escanearlo.");

    const unidades = [...pedidos.values()].reduce((a, c) => a + c, 0);
    const mayorista = unidades >= MAYORISTA_DESDE;
    let total = 0;
    let subtotalMinorista = 0;
    const lineas = productos.map((p) => {
      const cantidad = pedidos.get(p.id);
      const minorista = n(p.precio);
      const mayor = p.precio_mayor && Number(p.precio_mayor) > 0 ? n(p.precio_mayor) : minorista;
      const precio = mayorista ? mayor : minorista;
      const subtotal = n(precio * cantidad);
      total += subtotal;
      subtotalMinorista += minorista * cantidad;
      return { p, cantidad, precio, subtotal };
    });
    total = n(total);
    subtotalMinorista = n(subtotalMinorista);

    let paga = null;
    let vuelto = null;
    if (medioPago === "efectivo") {
      paga = pagaCon === undefined || pagaCon === null || pagaCon === "" ? total : n(pagaCon);
      if (!(paga >= total)) throw new ErrorCaja("El efectivo que entrega el cliente no alcanza para el total");
      if (paga > total + 10000000) throw new ErrorCaja("Revisá con cuánto paga el cliente");
      vuelto = n(paga - total);
    }

    const ventaId = await insertar(
      `INSERT INTO ventas (caja_id, usuario_id, medio_pago, unidades, mayorista, subtotal_minorista, total, paga_con, vuelto)
       VALUES (:cajaId, :usuarioId, :medioPago, :unidades, :mayorista, :subtotalMinorista, :total, :paga, :vuelto)`,
      { cajaId: caja.id, usuarioId, medioPago, unidades, mayorista: mayorista ? 1 : 0, subtotalMinorista, total, paga, vuelto },
      op
    );
    for (const { p, cantidad, precio, subtotal } of lineas) {
      await ejecutar(
        `INSERT INTO venta_items (venta_id, producto_id, nombre, codigo, cantidad, precio_unitario, costo_unitario, subtotal)
         VALUES (:ventaId, :id, :nombre, :codigo, :cantidad, :precio, :costo, :subtotal)`,
        { ventaId, id: p.id, nombre: p.nombre, codigo: p.codigo_barras, cantidad, precio, costo: n(p.costo), subtotal },
        op
      );
      // El stock nunca queda negativo (si el sistema tenía menos, queda en 0)
      await ejecutar("UPDATE productos SET stock = GREATEST(CAST(stock AS SIGNED) - :cantidad, 0) WHERE id = :id", { cantidad, id: p.id }, op);
    }
    return { ventaId, total, vuelto, mayorista, unidades, ahorro: n(subtotalMinorista - total) };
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
