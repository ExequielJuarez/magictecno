// Caja del local (cajeros y administradores)
const express = require("express");
const router = express.Router();
const soloCaja = require("../middlewares/soloCaja");
const c = require("../controllers/cajaController");
const a = require("../controllers/agendaCajaController");

router.use(soloCaja);

router.get("/", c.inicio);
router.post("/abrir", c.abrir);
router.get("/buscar", c.buscar);
router.get("/articulos", c.articulos);
router.get("/ventas", c.ventas);
router.post("/ventas/:id/editar", c.editar);
// Lector de códigos con la cámara (librería ZXing, servida desde node_modules)
router.get("/zxing.js", (req, res) =>
  res.sendFile(require.resolve("@zxing/library/umd/index.min.js"), { maxAge: "30d" })
);
router.post("/codigo", c.vincularCodigo);
router.post("/venta", c.cobrar);
router.post("/ventas/:id/anular", c.anular);
router.get("/ventas/:id/ticket", c.ticket);
router.post("/movimiento", c.movimiento);
router.get("/cerrar", c.verCerrar);
router.post("/cerrar", c.cerrar);
router.get("/cierre/:id", c.verCierre);
router.get("/historial", c.historial);

// Financiación, clientes (con cuenta corriente) y proveedores
router.get("/financiacion", a.financiacion);
router.get("/clientes", a.clientes.lista);
router.post("/clientes", a.clientes.guardar);
router.post("/clientes/:id", a.clientes.guardar);
router.post("/clientes/:id/borrar", a.clientes.borrar);
router.get("/clientes/:id", a.cuenta);
router.post("/clientes/:id/movimientos", a.movimiento);
router.post("/clientes/:id/movimientos/:movId/borrar", a.borrarMovimiento);
router.get("/proveedores", a.proveedores.lista);
router.post("/proveedores", a.proveedores.guardar);
router.post("/proveedores/:id", a.proveedores.guardar);
router.post("/proveedores/:id/borrar", a.proveedores.borrar);

module.exports = router;
