// Caja: Financiación (tarjetas y cuotas), Clientes (con cuenta corriente a mano)
// y Proveedores. Cajeros y admin cargan, editan y borran clientes y proveedores;
// las tarjetas y sus recargos los cambia solo el admin (desde el panel).
const caja = require("../services/cajaService");
const agenda = require("../services/agendaService");
const { esAdmin } = require("../helpers/roles");

const usuarioDe = (req) => req.session.usuarioLogueado;
const vista = async (req, extra) => {
  const u = usuarioDe(req);
  return {
    estilo: "caja",
    usuario: u,
    esAdminCaja: esAdmin(u),
    caja: await caja.abierta(u.id),
    ...extra,
  };
};

// Vuelve a la lista conservando la búsqueda y la página
const volverA = (base, body = {}) => {
  const p = new URLSearchParams();
  if (body.q) p.set("q", body.q);
  if (Number(body.pagina) > 1) p.set("pagina", body.pagina);
  return base + (p.toString() ? "?" + p : "");
};

function fallo(req, res, error, volver) {
  if (!(error instanceof agenda.ErrorAgenda) && !(error instanceof caja.ErrorCaja)) throw error;
  req.session.flash = error.mensaje;
  res.redirect(volver);
}

const NOMBRES = { clientes: ["Cliente", "cliente"], proveedores: ["Proveedor", "proveedor"] };

// Lista + alta/edición + borrado, igual para clientes y proveedores
const agendaDe = (tipo) => ({
  async lista(req, res) {
    const datos = await agenda.listar(tipo, { texto: req.query.q, pagina: req.query.pagina });
    res.render(`caja/${tipo}`, await vista(req, { titulo: tipo === "clientes" ? "Clientes" : "Proveedores", seccionCaja: tipo, ...datos }));
  },
  async guardar(req, res) {
    const id = req.params.id || null;
    try {
      await agenda.guardar(tipo, id, req.body);
      req.session.flash = `${NOMBRES[tipo][0]} ${id ? "guardado" : "agregado"}: ${String(req.body.nombre || "").trim()}.`;
      res.redirect(volverA(`/caja/${tipo}`, req.body));
    } catch (error) {
      fallo(req, res, error, volverA(`/caja/${tipo}`, req.body));
    }
  },
  async borrar(req, res) {
    try {
      const fila = await agenda.borrar(tipo, req.params.id);
      req.session.flash = `${NOMBRES[tipo][0]} borrado: ${fila.nombre}.`;
      res.redirect(volverA(`/caja/${tipo}`, req.body));
    } catch (error) {
      fallo(req, res, error, volverA(`/caja/${tipo}`, req.body));
    }
  },
});

module.exports = {
  clientes: agendaDe("clientes"),
  proveedores: agendaDe("proveedores"),

  async financiacion(req, res) {
    const tarjetas = await caja.tarjetas();
    res.render("caja/financiacion", await vista(req, { titulo: "Financiación", seccionCaja: "financiacion", tarjetas }));
  },

  // Cuenta corriente de un cliente: saldo, movimientos y anotar deuda o pago
  async cuenta(req, res, next) {
    const cliente = await agenda.obtener("clientes", req.params.id);
    if (!cliente) return next();
    const cuenta = await agenda.cuentaCorriente(cliente.id);
    res.render("caja/cliente", await vista(req, { titulo: `Cuenta corriente · ${cliente.nombre}`, seccionCaja: "clientes", cliente, cuenta }));
  },
  async movimiento(req, res) {
    const volver = `/caja/clientes/${req.params.id}`;
    try {
      const monto = await agenda.agregarMovimiento(req.params.id, usuarioDe(req).id, req.body);
      req.session.flash = `${req.body.tipo === "pago" ? "Pago" : "Deuda"} de ${req.app.locals.precioCaja(monto)} anotado.`;
      res.redirect(volver);
    } catch (error) {
      fallo(req, res, error, volver);
    }
  },
  async borrarMovimiento(req, res) {
    const volver = `/caja/clientes/${req.params.id}`;
    try {
      await agenda.borrarMovimiento(req.params.id, req.params.movId);
      req.session.flash = "Movimiento borrado.";
      res.redirect(volver);
    } catch (error) {
      fallo(req, res, error, volver);
    }
  },
};
