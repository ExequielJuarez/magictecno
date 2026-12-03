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
    const [resumen, tarjetas] = await Promise.all([caja.resumen(abierta.id), caja.tarjetas({ soloActivas: true })]);
    res.render("caja/cobrar", vista(req, { titulo: "Vender", seccionCaja: "vender", caja: abierta, resumen, tarjetas }));
  },

  // Pantalla Caja: ventas del turno, totales por forma de pago, entradas/salidas y estadísticas
  async ventas(req, res) {
    const abierta = await caja.abierta(usuarioDe(req).id);
    if (!abierta) return res.redirect("/caja");
    const [resumen, ventas, estadisticas, tarjetas] = await Promise.all([
      caja.resumen(abierta.id),
      caja.ventasDe(abierta.id, { limite: 2000 }),
      caja.estadisticas(abierta.id),
      caja.tarjetas({ soloActivas: true }),
    ]);
    res.render("caja/ventas", vista(req, { titulo: "Caja", seccionCaja: "caja", caja: abierta, resumen, ventas, estadisticas, tarjetas }));
  },

  // Lista paginada de artículos (JSON)
  async articulos(req, res) {
    res.json({ ok: true, ...(await caja.articulos({ texto: req.query.q, pagina: req.query.pagina, porPagina: req.query.porPagina })) });
  },

  // Cambiar la forma de pago / comprobante de una venta (JSON)
  async editar(req, res) {
    const u = usuarioDe(req);
    try {
      const r = await caja.editar(req.params.id, req.body || {}, { usuarioId: u.id, esAdmin: esAdmin(u) });
      req.session.flash = `Venta N° ${r.ventaId} corregida.`;
      res.json({ ok: true, ...r });
    } catch (error) {
      fallo(req, res, error, "/caja/ventas");
    }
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
      res.redirect(req.body.volver === "admin" && esAdmin(u) ? `/admin/cajas/${req.body.cajaId}` : "/caja/ventas");
    } catch (error) {
      fallo(req, res, error, "/caja/ventas");
    }
  },

  async movimiento(req, res) {
    try {
      await caja.movimiento(usuarioDe(req).id, req.body);
      req.session.flash = req.body.tipo === "retiro" ? "Salida de efectivo registrada." : "Entrada de efectivo registrada.";
      res.redirect("/caja/ventas");
    } catch (error) {
      fallo(req, res, error, "/caja/ventas");
    }
  },

  async verCerrar(req, res) {
    const abierta = await caja.abierta(usuarioDe(req).id);
    if (!abierta) return res.redirect("/caja");
    res.render("caja/cerrar", vista(req, { titulo: "Cerrar caja", seccionCaja: "caja", caja: abierta, resumen: await caja.resumen(abierta.id) }));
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
    res.render("caja/cierre", vista(req, { titulo: `Cierre de caja #${c.id}`, seccionCaja: "caja", caja: c, resumen }));
  },

  async historial(req, res) {
    const cajas = await caja.listar({ usuarioId: usuarioDe(req).id, limite: 60 });
    res.render("caja/historial", vista(req, { titulo: "Mis cajas", seccionCaja: "historial", cajas }));
  },

  // Ticket de una venta (para imprimir en la impresora de tickets)
  async ticket(req, res, next) {
    const u = usuarioDe(req);
    const v = await caja.venta(req.params.id);
    if (!v || (v.usuarioId !== u.id && !esAdmin(u))) return next();
    res.render("caja/ticket", { titulo: `Ticket #${v.id}`, venta: v, imprimir: req.query.imprimir === "1" });
  },
};
