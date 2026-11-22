const express = require("express");
const router = express.Router();

const productoService = require("../services/productoService");
const inicioService = require("../services/inicioService");
const categoriaService = require("../services/categoriaService");
const carritoController = require("../controllers/carritoController");
const checkoutController = require("../controllers/checkoutController");
const checkoutValidator = require("../validations/checkoutValidator");
const usuarioController = require("../controllers/usuarioController");
const loginValidator = require("../validations/loginValidator");
const registroValidator = require("../validations/registroValidator");
const soloInvitados = require("../middlewares/soloInvitados");
const favoritosController = require("../controllers/favoritosController");
const pagosController = require("../controllers/pagosController");
const cuentaController = require("../controllers/cuentaController");
const soloLogueados = require("../middlewares/soloLogueados");
const legal = require("../controllers/legalController");
const perfilValidator = require("../validations/perfilValidator");
const claveValidator = require("../validations/claveValidator");

// ── INICIO ─────────────────────────────────────────────────
// Portada, ofertas (los de mayor diferencia por mayor), categorías y lo último que llegó
router.get("/", async (req, res) => {
  const [catalogo, menu] = await Promise.all([productoService.listar(), categoriaService.menu()]);
  const conStock = catalogo.filter((p) => p.stock > 0 && p.imagen);
  const off = (p) => 1 - p.precioMayor / p.precio;
  const ofertas = [...conStock].sort((a, b) => off(b) - off(a) || b.id - a.id).slice(0, 12);
  const nuevos = [...conStock].sort((a, b) => b.id - a.id).slice(0, 20);
  // Accesos de la portada: las 4 categorías con más productos y su precio por mayor más bajo
  const minis = menu
    .filter((c) => c.cantidad)
    .slice(0, 4)
    .map((c) => {
      const deLaCategoria = catalogo.filter((p) => p.categoriaId === c.id);
      const desde = Math.min(...deLaCategoria.map((p) => p.precioMayor));
      // Foto: la de la mayor oferta con stock de la categoría
      const foto = deLaCategoria.filter((p) => p.stock > 0 && p.imagen).sort((x, y) => off(y) - off(x))[0]?.imagen;
      return { ...c, texto: "Desde $" + Math.round(desde).toLocaleString("es-AR"), imagen: foto };
    });
  res.render("inicio", { titulo: "Juguetería y Computación", estilo: [], navActivo: "inicio", ofertas, nuevos, minis, total: catalogo.length, heroFotos: ofertas.slice(0, 3).map((p) => p.imagen) });
});

// ── LISTADOS DE PRODUCTOS ──────────────────────────────────
// Cada categoría del menú tiene su página con sus propios filtros
// (subcategorías, colores y precio): /categoria/remeras?sub=oversize
// El buscador muestra resultados de todas: /buscar?q=bermuda

// Arma la lista de colores con cuántos productos tiene cada uno (solo los que hay)
async function coloresDe(productos) {
  const colores = await productoService.colores();
  return colores
    .map((c) => ({ ...c, cantidad: productos.filter((p) => p.colores.some((x) => x.valor === c.valor)).length }))
    .filter((c) => c.cantidad > 0);
}

router.get("/categoria/:slug", async (req, res, next) => {
  const categoria = await categoriaService.porSlug(req.params.slug);
  if (!categoria) return next(); // → página no encontrada

  const productos = await productoService.listar({ categoriaId: categoria.id });
  const subElegida = categoria.subcategorias.find((s) => s.slug === req.query.sub) || null;

  res.render("catalogo", {
    titulo: categoria.nombre,
    estilo: "catalogo",
    navActivo: categoria.slug,
    modo: "categoria",
    busqueda: "",
    categoria,
    productos,
    colores: await coloresDe(productos),
    // Filtro propio de la sección: sus subcategorías (solo las que tienen productos)
    grupo: {
      titulo: "Tipo",
      campo: "sub",
      opciones: categoria.subcategorias
        .map((s) => ({
          valor: s.slug,
          nombre: s.nombre,
          cantidad: productos.filter((p) => p.subcategoriaId === s.id).length,
          marcado: subElegida?.id === s.id,
        }))
        .filter((o) => o.cantidad > 0),
    },
    subElegida,
  });
});

router.get("/buscar", async (req, res) => {
  const busqueda = String(req.query.q || "").trim().slice(0, 60);
  if (!busqueda) return res.redirect("/");

  const [productos, menu] = await Promise.all([productoService.listar({ q: busqueda }), categoriaService.menu()]);
  res.render("catalogo", {
    titulo: `Resultados para “${busqueda}”`,
    estilo: "catalogo",
    navActivo: "",
    modo: "busqueda",
    busqueda,
    categoria: null,
    productos,
    colores: await coloresDe(productos),
    grupo: {
      titulo: "Categoría",
      campo: "categoria",
      opciones: menu
        .map((c) => ({ valor: c.nombre, nombre: c.nombre, cantidad: productos.filter((p) => p.categoria === c.nombre).length }))
        .filter((o) => o.cantidad > 0),
    },
    subElegida: null,
  });
});

// Todos los productos juntos, con filtro por categoría
router.get("/insumos", (req, res) => res.redirect(301, "/productos"));
router.get("/productos", async (req, res) => {
  const [productos, menu] = await Promise.all([productoService.listar(), categoriaService.menu()]);
  res.render("catalogo", {
    titulo: "Todos los productos",
    estilo: "catalogo",
    navActivo: "productos",
    modo: "categoria",
    busqueda: "",
    categoria: { nombre: "Todos los productos" },
    productos,
    colores: await coloresDe(productos),
    grupo: {
      titulo: "Categoría",
      campo: "categoria",
      opciones: menu
        .map((c) => ({ valor: c.nombre, nombre: c.nombre, cantidad: productos.filter((p) => p.categoria === c.nombre).length }))
        .filter((o) => o.cantidad > 0),
    },
    subElegida: null,
  });
});

// Esta versión no tiene turnos: si alguien entra a /turno vuelve al inicio
router.get("/turno", (req, res) => res.redirect(301, "/"));

// Direcciones viejas (/catalogo, /catalogo?q=…, /catalogo?categoria=Remeras)
router.get("/catalogo", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q) return res.redirect(301, `/buscar?q=${encodeURIComponent(q)}`);
  const menu = await categoriaService.menu();
  const pedida = menu.find((c) => c.nombre === req.query.categoria);
  res.redirect(pedida ? 301 : 302, pedida?.url || "/productos");
});

// Sugerencias mientras se escribe en el buscador (JSON)
router.get("/buscar/sugerencias", async (req, res) => {
  const q = String(req.query.q || "").trim().slice(0, 60);
  if (q.length < 2) return res.json({ ok: true, total: 0, productos: [] });

  const encontrados = await productoService.listar({ q });
  res.json({
    ok: true,
    total: encontrados.length,
    productos: encontrados.slice(0, 6).map((p) => ({
      id: p.id,
      nombre: p.nombre,
      categoria: p.categoria,
      precio: p.precioMayor,
      imagen: p.imagen,
      sinStock: p.stock <= 0,
    })),
  });
});

// ── DETALLE DE PRODUCTO ────────────────────────────────────
router.get("/producto/:id", async (req, res) => {
  const producto = await productoService.obtener(req.params.id);
  if (!producto) return res.redirect("/catalogo");

  const [colores, relacionados] = await Promise.all([
    productoService.colores(),
    productoService.relacionados(producto.id),
  ]);
  res.render("producto", {
    titulo: producto.nombre,
    estilo: "producto",
    navActivo: producto.categoriaSlug,
    producto,
    colores,
    relacionados,
  });
});

// ── CARRITO ────────────────────────────────────────────────
router.get("/carrito", carritoController.ver);
router.post("/carrito/agregar", carritoController.agregar);
router.patch("/carrito/item/:clave", carritoController.actualizar);
router.delete("/carrito/item/:clave", carritoController.quitar);
router.delete("/carrito", carritoController.vaciar);
router.post("/carrito/cupon", carritoController.cupon);
router.delete("/carrito/cupon", carritoController.quitarCupon);
router.post("/carrito/medio-pago", carritoController.medioPago);
router.post("/carrito/envio", carritoController.envio);
router.post("/carrito/entrega", carritoController.entrega);

// ── FAVORITOS ──────────────────────────────────────────────
router.get("/favoritos", favoritosController.ver);
router.post("/favoritos/:id", favoritosController.alternar);
router.delete("/favoritos", favoritosController.vaciar);

// ── CHECKOUT (con o sin cuenta) ────────────────────────────
router.get("/checkout/datos", checkoutController.ver);
router.post("/checkout/datos", checkoutValidator, checkoutController.guardar);
router.get("/checkout/pago", checkoutController.verPago);
router.post("/checkout/confirmar", checkoutController.confirmar);

// ── PAGOS (Mercado Pago) Y DETALLE DE UN PEDIDO ────────────
router.get("/pedido/:numero", pagosController.detalle);
router.post("/pedido/:numero/pagar", pagosController.pagar);
router.post("/pedido/:numero/cancelar", pagosController.cancelar);
router.get("/pagos/retorno", pagosController.retorno);
router.post("/pagos/webhook", pagosController.webhook);
router.get("/pagos/demo/:numero", pagosController.verDemo);
router.post("/pagos/demo/:numero", pagosController.confirmarDemo);

// ── MI CUENTA ──────────────────────────────────────────────
router.get("/mi-cuenta", soloLogueados, (req, res) => res.redirect("/mi-cuenta/pedidos"));
router.get("/mi-cuenta/pedidos", soloLogueados, cuentaController.pedidos);
router.get("/mi-cuenta/datos", soloLogueados, cuentaController.verDatos);
router.post("/mi-cuenta/datos", soloLogueados, perfilValidator, cuentaController.guardarDatos);
router.post("/mi-cuenta/clave", soloLogueados, claveValidator, cuentaController.cambiarClave);

// ── LEGALES ────────────────────────────────────────────────
router.get("/terminos", legal.pagina("terminos"));
router.get("/privacidad", legal.pagina("privacidad"));
router.get("/cookies", legal.pagina("cookies"));
router.get("/cambios-y-devoluciones", legal.pagina("cambios"));
// Botón de arrepentimiento (Res. 424/2020): sin necesidad de iniciar sesión
router.get("/arrepentimiento", legal.verArrepentimiento);
router.post("/arrepentimiento", legal.enviarArrepentimiento);

// ── USUARIOS ───────────────────────────────────────────────
router.get("/login", soloInvitados, usuarioController.verLogin);
router.post("/login", soloInvitados, loginValidator, usuarioController.login);
router.post("/logout", usuarioController.logout);
router.get("/registro", soloInvitados, usuarioController.verRegistro);
router.post("/registro", soloInvitados, registroValidator, usuarioController.registrar);

// Código por email: entrar sin contraseña, recuperar la cuenta y confirmar el registro
router.get("/login/codigo", soloInvitados, usuarioController.verPedirCodigo);
router.post("/login/codigo", soloInvitados, usuarioController.pedirCodigo);
router.get("/verificar", soloInvitados, usuarioController.verVerificar);
router.post("/verificar", soloInvitados, usuarioController.confirmarCodigo);
router.post("/verificar/reenviar", soloInvitados, usuarioController.reenviarCodigo);

// Google (real si está configurado en .env, demo si no)
router.get("/auth/google", soloInvitados, usuarioController.googleInicio);
router.get("/auth/google/callback", usuarioController.googleCallback);
router.get("/auth/google/demo", soloInvitados, usuarioController.googleDemo);
router.post("/auth/google/demo", soloInvitados, usuarioController.googleDemoConfirmar);

module.exports = router;
