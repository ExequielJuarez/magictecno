// Panel admin → Cajas y Empleados.
// El admin ve todas las cajas (abiertas y cerradas), sus ventas, el arqueo y
// la ganancia; y da de alta a los cajeros (que solo pueden usar la caja).
const caja = require("../services/cajaService");
const productoService = require("../services/productoService");
const pedidoService = require("../services/pedidoService");
const db = require("../model/database/models");
const bcrypt = require("bcryptjs");

async function base(req, extra) {
  const [totalProductos, pedidosPendientes] = await Promise.all([productoService.total(), pedidoService.pendientes()]);
  return { usuario: req.session.usuarioLogueado, totalProductos, pedidosPendientes, ...extra };
}

// "2026-12-01" → fecha válida o null
const fecha = (texto) => (/^\d{4}-\d{2}-\d{2}$/.test(String(texto || "")) ? String(texto) : null);
const aTexto = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const sumarDias = (texto, dias) => {
  const d = new Date(`${texto}T00:00:00`);
  d.setDate(d.getDate() + dias);
  return aTexto(d);
};
const diaSiguiente = (texto) => sumarDias(texto, 1);
// Hoy en Argentina (el servidor puede estar en otra zona horaria)
const hoyTexto = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

module.exports = {
  // Historial completo de cajas: cualquier día, cualquier empleado (de a 50 por página)
  async cajas(req, res) {
    const hoy = hoyTexto();
    const filtros = {
      empleado: Number(req.query.empleado) || "",
      estado: ["abierta", "cerrada"].includes(req.query.estado) ? req.query.estado : "",
      desde: fecha(req.query.desde) || "",
      hasta: fecha(req.query.hasta) || "",
    };
    // Atajos: un día puntual (dia=2026-12-01), hoy, ayer, últimos 7 días o este mes
    const dia = fecha(req.query.dia);
    if (dia) filtros.desde = filtros.hasta = dia;
    if (req.query.rango === "hoy") filtros.desde = filtros.hasta = hoy;
    if (req.query.rango === "ayer") filtros.desde = filtros.hasta = sumarDias(hoy, -1);
    if (req.query.rango === "semana") (filtros.desde = sumarDias(hoy, -6)), (filtros.hasta = hoy);
    if (req.query.rango === "mes") (filtros.desde = hoy.slice(0, 8) + "01"), (filtros.hasta = hoy);

    const consulta = {
      usuarioId: filtros.empleado || null,
      estado: filtros.estado,
      desde: filtros.desde || null,
      hasta: filtros.hasta ? diaSiguiente(filtros.hasta) : null,
    };
    const POR_PAGINA = 50;
    const totales = await caja.totalesDe(consulta);
    const paginas = Math.max(1, Math.ceil(totales.cajas / POR_PAGINA));
    const pagina = Math.min(Math.max(1, Number(req.query.pagina) || 1), paginas);
    const [cajas, empleados] = await Promise.all([
      caja.listar({ ...consulta, limite: POR_PAGINA, pagina }),
      caja.responsables(),
    ]);
    // Link a otra página conservando los filtros
    const urlPagina = (p) => {
      const params = new URLSearchParams();
      if (filtros.empleado) params.set("empleado", filtros.empleado);
      if (filtros.estado) params.set("estado", filtros.estado);
      if (filtros.desde) params.set("desde", filtros.desde);
      if (filtros.hasta) params.set("hasta", filtros.hasta);
      if (p > 1) params.set("pagina", p);
      return "/admin/cajas" + (params.toString() ? "?" + params : "");
    };
    res.render(
      "admin/cajas",
      await base(req, {
        titulo: "Cajas",
        estilo: ["admin", "admin-cajas"],
        seccion: "cajas",
        cajas,
        empleados,
        filtros,
        totales,
        pagina,
        paginas,
        urlPagina,
        hoy,
        ayer: sumarDias(hoy, -1),
      })
    );
  },

  async caja(req, res) {
    const c = await caja.obtener(req.params.id);
    if (!c) return res.redirect("/admin/cajas");
    const [resumen, ventas] = await Promise.all([caja.resumen(c.id, { conGanancia: true }), caja.ventasDe(c.id, { conCosto: true })]);
    res.render(
      "admin/caja",
      await base(req, { titulo: `Caja #${c.id}`, estilo: ["admin", "admin-cajas"], seccion: "cajas", caja: c, resumen, ventas })
    );
  },

  // ── Tarjetas de crédito y recargos por cuotas ─────────────
  async tarjetas(req, res) {
    res.render(
      "admin/tarjetas",
      await base(req, { titulo: "Tarjetas y cuotas", estilo: ["admin", "admin-cajas"], seccion: "cajas", tarjetas: await caja.tarjetas() })
    );
  },

  async guardarTarjeta(req, res) {
    try {
      await caja.guardarTarjeta(req.params.id, {
        nombre: req.body.nombre,
        activa: req.body.activa === "1",
        recargos: Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i + 1, req.body[`recargo_${i + 1}`]])),
      });
      req.session.flash = req.params.id ? "Tarjeta guardada." : "Tarjeta agregada.";
    } catch (error) {
      if (!(error instanceof caja.ErrorCaja)) throw error;
      req.session.flash = error.mensaje;
    }
    res.redirect("/admin/tarjetas");
  },

  async borrarTarjeta(req, res) {
    await caja.borrarTarjeta(req.params.id);
    req.session.flash = "Tarjeta borrada. Las ventas ya hechas con ella no cambian.";
    res.redirect("/admin/tarjetas");
  },

  // ── Empleados (cajeros) ───────────────────────────────────
  async empleados(req, res) {
    res.render(
      "admin/empleados",
      await base(req, {
        titulo: "Empleados",
        estilo: ["admin", "admin-cajas"],
        seccion: "empleados",
        empleados: await caja.empleados(),
        datos: req.session.datosEmpleado || {},
      })
    );
    delete req.session.datosEmpleado;
  },

  async crearEmpleado(req, res) {
    const nombre = String(req.body.nombre || "").trim().slice(0, 40);
    const apellido = String(req.body.apellido || "").trim().slice(0, 40);
    const email = String(req.body.email || "").trim().toLowerCase().slice(0, 120);
    const clave = String(req.body.password || "");
    const error =
      nombre.length < 2
        ? "Escribí el nombre del empleado"
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
          ? "Escribí un email válido (es el usuario para entrar)"
          : clave.length < 8
            ? "La contraseña tiene que tener al menos 8 caracteres"
            : (await db.Usuario.findOne({ where: { email } }))
              ? "Ya hay una cuenta con ese email"
              : null;
    if (error) {
      req.session.flash = error;
      req.session.datosEmpleado = { nombre, apellido, email };
      return res.redirect("/admin/empleados");
    }
    await db.Usuario.create({ nombre, apellido, email, password: await bcrypt.hash(clave, 10), rol: "cajero" });
    req.session.flash = `Listo: ${nombre} ya puede entrar a la caja con ${email}.`;
    res.redirect("/admin/empleados");
  },

  async claveEmpleado(req, res) {
    const clave = String(req.body.password || "");
    const empleado = await db.Usuario.findOne({ where: { id: Number(req.params.id) || 0, rol: "cajero" } });
    if (!empleado) req.session.flash = "Empleado no encontrado.";
    else if (clave.length < 8) req.session.flash = "La contraseña nueva tiene que tener al menos 8 caracteres.";
    else {
      await empleado.update({ password: await bcrypt.hash(clave, 10) });
      req.session.flash = `Contraseña de ${empleado.nombre} cambiada.`;
    }
    res.redirect("/admin/empleados");
  },

  // Quita el acceso a la caja (la cuenta queda como cliente; sus cajas y ventas se conservan)
  async quitarEmpleado(req, res) {
    const empleado = await db.Usuario.findOne({ where: { id: Number(req.params.id) || 0, rol: "cajero" } });
    if (!empleado) req.session.flash = "Empleado no encontrado.";
    else if (await caja.abierta(empleado.id)) req.session.flash = `${empleado.nombre} tiene la caja abierta: primero tiene que cerrarla.`;
    else {
      await empleado.update({ rol: "cliente" });
      req.session.flash = `${empleado.nombre} ya no puede entrar a la caja.`;
    }
    res.redirect("/admin/empleados");
  },
};
