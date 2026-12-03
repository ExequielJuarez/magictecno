require("dotenv").config();
const express = require("express");
const path = require("path");
const methodOverride = require("method-override");
const session = require("express-session");

const app = express();

const indexRouter = require("./routes/index.Routes");
const adminRouter = require("./routes/admin.Routes");
const db = require("./model/database/models");
const carritoService = require("./services/carritoService");
const favoritoService = require("./services/favoritoService");
const categoriaService = require("./services/categoriaService");

// Render (y otros hostings) indican el puerto en PORT
const puerto = Number(process.env.PORT) || 3000;
// Por defecto escucha en todas las interfaces: así también se abre desde el celular
// (misma red Wi-Fi) con la IP de la compu. HOST=127.0.0.1 la deja solo para esta compu.
const host = process.env.HOST || "0.0.0.0";

app.use(express.static(path.join(__dirname, "../public")));
// Navegadores que piden /favicon.ico igual reciben el ícono
app.get("/favicon.ico", (req, res) => res.redirect(301, "/img/marca/favicon-mtek.png"));
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(methodOverride("_method"));

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Detrás del proxy https de Render: necesario para que la cookie segura funcione
app.set("trust proxy", 1);

if (!process.env.SESSION_SECRET && process.env.NODE_ENV === "production") {
  console.warn("⚠️  Falta SESSION_SECRET en las variables de entorno: usá una clave larga y secreta.");
}

app.use(
  session({
    secret: process.env.SESSION_SECRET || "clave-solo-para-desarrollo-local",
    resave: false,
    saveUninitialized: false,
    // "auto": cookie segura cuando la página se sirve por https (Render), normal en localhost
    cookie: { secure: "auto", httpOnly: true, sameSite: "lax" },
  }),
);

// Helpers disponibles en todas las vistas
app.locals.formatoPrecio = (n) =>
  "$" + n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
app.locals.descuentoTransferencia = 0.1;
// Precio sin ",00": $12.825
app.locals.precioCorto = (n) => "$" + Math.round(Number(n)).toLocaleString("es-AR");
// Caja: sin redondear (muestra centavos solo si los hay): $86.289,57
app.locals.precioCaja = (n) => {
  const v = Math.round(Number(n || 0) * 100) / 100;
  return "$" + v.toLocaleString("es-AR", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
};
app.locals.iconoCategoria = require("./helpers/iconos");
app.locals.ico = require("./helpers/iconos").ico;
// Datos de la tienda (razón social, CUIT, contacto…) para el pie y las páginas legales
app.locals.tienda = require("./helpers/tienda")();
// Estado de un pedido explicado para el cliente (Mis pedidos)
Object.assign(app.locals, require("./helpers/situacionPedido"));
// Roles: esAdmin(usuario) / esSuperAdmin(usuario) en las vistas
Object.assign(app.locals, require("./helpers/roles"));
// Textos editables del inicio: *palabra* → cursiva (ya escapado)
app.locals.textoRico = require("./services/inicioService").textoRico;
// $4,7 M · $865 mil · $950 (para tarjetas y ejes del panel)
app.locals.formatoCompacto = (n) => {
  const abs = Math.abs(n);
  if (abs >= 1e6) return `$${(n / 1e6).toLocaleString("es-AR", { maximumFractionDigits: 1 })} M`;
  if (abs >= 1e3) return `$${Math.round(n / 1e3).toLocaleString("es-AR")} mil`;
  return `$${Math.round(n).toLocaleString("es-AR")}`;
};
app.locals.formatoPorcentaje = (n) => `${(n * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })}%`;
app.locals.formatoFecha = (fecha, conHora = false) =>
  new Date(fecha).toLocaleString("es-AR", {
    day: "2-digit",
    month: "short",
    ...(conHora ? { hour: "2-digit", minute: "2-digit" } : {}),
  });

app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  next();
});

app.use(async (req, res, next) => {
  res.locals.usuarioLocal = req.session.usuarioLogueado || null;
  res.locals.cantidadCarrito = carritoService.cantidadTotal(req.session);
  res.locals.favoritosIds = await favoritoService.ids(req.session);
  // Categorías del menú (pestañas) y a dónde lleva "Seguir comprando"
  res.locals.categoriasMenu = await categoriaService.menu();
  res.locals.urlProductos = "/productos";

  // Mensaje de un solo uso (se muestra como aviso y se borra)
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  next();
});

app.use("/admin", adminRouter);
app.use("/caja", require("./routes/caja.Routes"));
app.use("/", indexRouter);

// Página que no existe
app.use((req, res) => {
  if (req.accepts(["html", "json"]) === "json") return res.status(404).json({ ok: false, mensaje: "No encontrado" });
  res.status(404).render("error-cuenta", {
    titulo: "Página no encontrada",
    estilo: "error-cuenta",
    mensaje: "La página que buscás no existe o cambió de lugar.",
    general: true,
  });
});

// Error inesperado (por ejemplo, se cayó la base de datos)
app.use((err, req, res, next) => {
  console.error("❌", err);
  if (req.accepts(["html", "json"]) === "json") {
    return res.status(500).json({ ok: false, mensaje: "Error del servidor, probá de nuevo" });
  }
  res.status(500).render(
    "error-cuenta",
    { titulo: "Algo salió mal", estilo: "error-cuenta", mensaje: "Tuvimos un problema. Probá de nuevo en unos minutos.", general: true, codigo: 500 },
    // Si la página de error también falla (por ejemplo, sin base de datos), texto simple
    (error, html) => res.send(error ? "<h1>Algo salió mal</h1><p>Probá de nuevo en unos minutos.</p>" : html)
  );
});

// Arranca solo si hay conexión con la base de datos
db.sequelize
  .authenticate()
  // Si la base es de una versión anterior, agrega lo que falte (no borra nada)
  .then(() => require("./model/database/actualizar")())
  .then(() => {
    console.log(`✅ Conectado a la base de datos "${db.sequelize.config.database}"`);
    app.listen(puerto, host, () => {
      console.log(`🚀 Servidor Express corriendo en el puerto ${puerto}`);
      require("./helpers/red").avisoDeArranque(puerto, host).forEach((linea) => console.log(linea));
    });
    // Pagos: modo y vencimiento de los pedidos con tarjeta que no se pagaron
    const pagos = require("./services/pagoService");
    console.log(
      {
        demo: "💳 Pagos en MODO DEMO (no se cobra). Configurá MP_ACCESS_TOKEN en .env para cobrar con Mercado Pago.",
        desactivado: "⚠️  Falta MP_ACCESS_TOKEN: el pago con tarjeta está desactivado (solo transferencia).",
        mercadopago: `💳 Pagos con Mercado Pago${pagos.esTokenDePrueba() ? " (credenciales de PRUEBA)" : ""}`,
      }[pagos.modo()]
    );
    pagos.vencerPeriodicamente();
    // Emails con los códigos de acceso
    console.log(
      {
        smtp: "✉️  Emails: enviando con SMTP",
        demo: "✉️  Emails en MODO DEMO: los códigos se muestran en pantalla. Configurá SMTP_* en .env (ver ACCESO.md).",
        desactivado: "⚠️  Faltan SMTP_*: no se pueden mandar códigos por email (ver ACCESO.md).",
      }[require("./services/correoService").modo()]
    );
  })
  .catch((error) => {
    console.error("❌ No se pudo conectar con la base de datos:", error.message);
    console.error("   Revisá DB_HOST, DB_USER, DB_PASSWORD y DB_NAME en el .env y que MySQL esté encendido.");
    console.error("   Para crear las tablas y cargar datos de prueba: npm run db:instalar");
    process.exit(1);
  });
