// Agenda de la caja: clientes (con su cuenta corriente anotada a mano) y proveedores.
// Las dos tablas tienen los mismos datos de contacto; en clientes "documento" es
// el DNI y en proveedores el CUIT.
//
// Cuenta corriente: cada cliente tiene movimientos "deuda" (lo que se llevó sin
// pagar) y "pago" (lo que va pagando). Saldo = deudas − pagos. No se conecta
// con el cobro de la caja: se anota a mano desde la pantalla Clientes.

const db = require("../model/database/models");

class ErrorAgenda extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.mensaje = mensaje;
  }
}

const q = (sql, replacements = {}, opciones = {}) =>
  db.sequelize.query(sql, { replacements, type: db.Sequelize.QueryTypes.SELECT, ...opciones });
const n = (v) => Math.round(Number(v || 0) * 100) / 100;

const TABLAS = { clientes: "clientes", proveedores: "proveedores" };
const POR_PAGINA = 10;

// Campos del formulario con su largo máximo
const CAMPOS = {
  nombre: 120,
  documento: 20,
  calle: 120,
  numero: 10,
  localidad: 80,
  provincia: 80,
  codigoPostal: 10,
  celular: 30,
  telefono: 30,
  email: 120,
  nota: 500,
};
const COLUMNA = { codigoPostal: "codigo_postal" };

function tablaDe(tipo) {
  const t = TABLAS[tipo];
  if (!t) throw new Error(`Tipo de agenda desconocido: ${tipo}`);
  return t;
}

const texto = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;

function limpiar(datos, tipo) {
  const fila = {};
  for (const [campo, max] of Object.entries(CAMPOS)) {
    fila[campo] = campo === "nota" ? String(datos[campo] ?? "").trim().slice(0, max) || null : texto(datos[campo], max);
  }
  if (!fila.nombre || fila.nombre.length < 2) throw new ErrorAgenda("Escribí el nombre (2 letras o más)");
  if (fila.documento) {
    fila.documento = fila.documento.replace(/[\s.-]/g, "");
    if (!/^\d{6,11}$/.test(fila.documento)) {
      throw new ErrorAgenda(tipo === "clientes" ? "El DNI/CUIT va solo con números (6 a 11)" : "El CUIT va solo con números (11)");
    }
  }
  if (fila.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fila.email)) throw new ErrorAgenda("Revisá el email");
  return fila;
}

const plano = (f) => ({
  id: f.id,
  nombre: f.nombre,
  documento: f.documento || "",
  calle: f.calle || "",
  numero: f.numero || "",
  localidad: f.localidad || "",
  provincia: f.provincia || "",
  codigoPostal: f.codigo_postal || "",
  celular: f.celular || "",
  telefono: f.telefono || "",
  email: f.email || "",
  nota: f.nota || "",
  ...(f.movimientos !== undefined ? { movimientos: Number(f.movimientos), saldo: n(f.saldo) } : {}),
});

// Lista paginada con búsqueda por nombre, documento o id
async function listar(tipo, { texto: buscar = "", pagina = 1 } = {}) {
  const tabla = tablaDe(tipo);
  const b = String(buscar || "").trim().slice(0, 60);
  const where = b ? "WHERE t.nombre LIKE :like OR t.documento LIKE :like OR t.id = :id" : "";
  const params = { like: `%${b}%`, id: Number(b) || 0 };
  const [{ total }] = await q(`SELECT COUNT(*) AS total FROM ${tabla} t ${where}`, params);
  const paginas = Math.max(1, Math.ceil(Number(total) / POR_PAGINA));
  const actual = Math.min(Math.max(1, parseInt(pagina, 10) || 1), paginas);
  const saldo =
    tipo === "clientes"
      ? `, (SELECT COUNT(*) FROM cliente_movimientos m WHERE m.cliente_id = t.id) AS movimientos,
           (SELECT COALESCE(SUM(IF(m.tipo = 'deuda', m.monto, -m.monto)), 0) FROM cliente_movimientos m WHERE m.cliente_id = t.id) AS saldo`
      : "";
  const filas = await q(
    `SELECT t.* ${saldo} FROM ${tabla} t ${where} ORDER BY t.id DESC LIMIT ${POR_PAGINA} OFFSET ${(actual - 1) * POR_PAGINA}`,
    params
  );
  return {
    lista: filas.map(plano),
    total: Number(total),
    pagina: actual,
    paginas,
    desde: Number(total) ? (actual - 1) * POR_PAGINA + 1 : 0,
    hasta: (actual - 1) * POR_PAGINA + filas.length,
    texto: b,
  };
}

async function obtener(tipo, id) {
  const [fila] = await q(`SELECT * FROM ${tablaDe(tipo)} WHERE id = :id`, { id: Number(id) || 0 });
  return fila ? plano(fila) : null;
}

async function guardar(tipo, id, datos) {
  const tabla = tablaDe(tipo);
  const f = limpiar(datos || {}, tipo);
  const columnas = Object.keys(CAMPOS);
  const valores = Object.fromEntries(columnas.map((c) => [c, f[c]]));
  if (id) {
    if (!(await obtener(tipo, id))) throw new ErrorAgenda("Ese registro ya no existe");
    const sets = columnas.map((c) => `${COLUMNA[c] || c} = :${c}`).join(", ");
    await db.sequelize.query(`UPDATE ${tabla} SET ${sets} WHERE id = :id`, { replacements: { ...valores, id: Number(id) } });
    return Number(id);
  }
  const [nuevoId] = await db.sequelize.query(
    `INSERT INTO ${tabla} (${columnas.map((c) => COLUMNA[c] || c).join(", ")}) VALUES (${columnas.map((c) => ":" + c).join(", ")})`,
    { replacements: valores, type: db.Sequelize.QueryTypes.INSERT }
  );
  return nuevoId;
}

async function borrar(tipo, id) {
  const fila = await obtener(tipo, id);
  if (!fila) throw new ErrorAgenda("Ese registro ya no existe");
  await db.sequelize.query(`DELETE FROM ${tablaDe(tipo)} WHERE id = :id`, { replacements: { id: fila.id } });
  return fila;
}

// ── Cuenta corriente de un cliente ──────────────────────────
async function cuentaCorriente(clienteId) {
  const movs = await q(
    `SELECT m.id, m.tipo, m.monto, m.detalle, m.creado_en, CONCAT_WS(' ', u.nombre, u.apellido) AS empleado
       FROM cliente_movimientos m LEFT JOIN usuarios u ON u.id = m.usuario_id
      WHERE m.cliente_id = :id ORDER BY m.creado_en ASC, m.id ASC`,
    { id: Number(clienteId) || 0 }
  );
  let saldo = 0;
  const lista = movs.map((m) => {
    const monto = n(m.monto);
    saldo = n(saldo + (m.tipo === "deuda" ? monto : -monto));
    return { id: m.id, tipo: m.tipo, monto, detalle: m.detalle || "", fecha: m.creado_en, empleado: m.empleado || "—", saldo };
  });
  const deudas = n(lista.filter((m) => m.tipo === "deuda").reduce((s, m) => s + m.monto, 0));
  return { movimientos: lista.reverse(), saldo, deudas, pagos: n(deudas - saldo) };
}

async function agregarMovimiento(clienteId, usuarioId, { tipo, monto, detalle }) {
  if (!(await obtener("clientes", clienteId))) throw new ErrorAgenda("Ese cliente ya no existe");
  if (!["deuda", "pago"].includes(tipo)) throw new ErrorAgenda("Elegí si es una deuda o un pago");
  const importe = n(String(monto ?? "").trim().replace(",", "."));
  if (!(importe > 0) || importe > 99999999) throw new ErrorAgenda("Escribí un importe mayor a cero");
  await db.sequelize.query(
    "INSERT INTO cliente_movimientos (cliente_id, tipo, monto, detalle, usuario_id) VALUES (:clienteId, :tipo, :monto, :detalle, :usuarioId)",
    { replacements: { clienteId: Number(clienteId), tipo, monto: importe, detalle: texto(detalle, 200), usuarioId } }
  );
  return importe;
}

async function borrarMovimiento(clienteId, movId) {
  const [r] = await db.sequelize.query("DELETE FROM cliente_movimientos WHERE id = :movId AND cliente_id = :clienteId", {
    replacements: { movId: Number(movId) || 0, clienteId: Number(clienteId) || 0 },
  });
  if (!r.affectedRows) throw new ErrorAgenda("Ese movimiento ya no existe");
}

module.exports = {
  ErrorAgenda,
  listar,
  obtener,
  guardar,
  borrar,
  cuentaCorriente,
  agregarMovimiento,
  borrarMovimiento,
};
