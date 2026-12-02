// Caja del local (/caja): el empleado abre su caja, cobra con el lector,
// registra ingresos/retiros de efectivo y la cierra con el arqueo.
// Cada empleado ve solo su caja y nunca costos ni ganancias.
const caja = require("../services/cajaService");
const { esAdmin } = require("../helpers/roles");

const usuarioDe = (req) => req.session.usuarioLogueado;
const vista = (req, extra) => ({
  estilo: "caja",
  usuario: usuarioDe(req),
  medios: caja.MEDIOS,
  mayoristaDesde: caja.MAYORISTA_DESDE,
  esAdminCaja: esAdmin(usuarioDe(req)),
  ...extra,
});

// Responde un error esperado (ErrorCaja) en JSON o con un aviso
function fallo(req, res, error, volver = "/caja") {
  if (!(error instanceof caja.ErrorCaja)) throw error;
  if (req.accepts(["html", "json"]) === "json" && req.headers["content-type"]?.includes("json")) {
    return res.status(422).json({ ok: false, mensaje: error.mensaje });
  }
  req.session.flash = error.mensaje;
  res.redirect(volver);
}

module.exports = {
  // Pantalla principal: abrir la caja o cobrar
  async inicio(req, res) {
    const u = usuarioDe(req);
    const abierta = await caja.abierta(u.id);
    if (!abierta) {
      const ultimas = await caja.listar({ usuarioId: u.id, estado: "cerrada", limite: 1 });
      return res.render("caja/abrir", vista(req, { titulo: "Abrir caja", ultima: ultimas[0] || null }));
    }
    const [resumen, ventas] = await Promise.all([caja.resumen(abierta.id), caja.ventasDe(abierta.id, { limite: 30 })]);
    res.render("caja/cobrar", vista(req, { titulo: "Caja", caja: abierta, resumen, ventas }));
  },

  async abrir(req, res) {
    try {
      await caja.abrir(usuarioDe(req).id, req.body.montoInicial);
      req.session.flash = "Caja abierta. ¡Buen turno!";
      res.redirect("/caja");
    } catch (error) {
      fallo(req, res, error);
    }
  },

  // Lector / buscador (JSON)
  async buscar(req, res) {
    res.json({ ok: true, ...(await caja.buscarProducto(req.query.q)) });
  },

  async vincularCodigo(req, res) {
    try {
      const codigo = await caja.vincularCodigo(Number(req.body.productoId), req.body.codigo);
      res.json({ ok: true, codigo });
    } catch (error) {
      fallo(req, res, error);
    }
  },

  async cobrar(req, res) {
    try {
      const venta = await caja.cobrar(usuarioDe(req).id, req.body || {});
      res.json({ ok: true, ...venta });
    } catch (error) {
      fallo(req, res, error);
    }
  },

  async anular(req, res) {
    const u = usuarioDe(req);
    try {
      const id = await caja.anular(req.params.id, { usuarioId: u.id, esAdmin: esAdmin(u) });
      req.session.flash = `Venta #${id} anulada. El stock volvió a cargarse.`;
      res.redirect(req.body.volver === "admin" && esAdmin(u) ? `/admin/cajas/${req.body.cajaId}` : "/caja");
    } catch (error) {
      fallo(req, res, error);
    }
  },

  async movimiento(req, res) {
    try {
      await caja.movimiento(usuarioDe(req).id, req.body);
      req.session.flash = req.body.tipo === "retiro" ? "Retiro registrado." : "Ingreso registrado.";
      res.redirect("/caja");
    } catch (error) {
      fallo(req, res, error);
    }
  },

  async verCerrar(req, res) {
    const abierta = await caja.abierta(usuarioDe(req).id);
    if (!abierta) return res.redirect("/caja");
    res.render("caja/cerrar", vista(req, { titulo: "Cerrar caja", caja: abierta, resumen: await caja.resumen(abierta.id) }));
  },

  async cerrar(req, res) {
    try {
      const id = await caja.cerrar(usuarioDe(req).id, req.body);
      req.session.flash = "Caja cerrada.";
      res.redirect(`/caja/cierre/${id}`);
    } catch (error) {
      fallo(req, res, error, "/caja/cerrar");
    }
  },

  // Resumen de una caja cerrada (para imprimir). El empleado ve solo las suyas.
  async verCierre(req, res, next) {
    const u = usuarioDe(req);
    const c = await caja.obtener(req.params.id);
    if (!c || (c.usuarioId !== u.id && !esAdmin(u))) return next();
    const resumen = await caja.resumen(c.id);
    res.render("caja/cierre", vista(req, { titulo: `Cierre de caja #${c.id}`, caja: c, resumen }));
  },

  async historial(req, res) {
    const cajas = await caja.listar({ usuarioId: usuarioDe(req).id, limite: 60 });
    res.render("caja/historial", vista(req, { titulo: "Mis cajas", cajas }));
  },

  // Ticket de una venta (para imprimir en la impresora de tickets)
  async ticket(req, res, next) {
    const u = usuarioDe(req);
    const v = await caja.venta(req.params.id);
    if (!v || (v.usuarioId !== u.id && !esAdmin(u))) return next();
    res.render("caja/ticket", { titulo: `Ticket #${v.id}`, venta: v, imprimir: req.query.imprimir === "1" });
  },
};
