// Caja del local (cajeros y administradores)
const express = require("express");
const router = express.Router();
const soloCaja = require("../middlewares/soloCaja");
const c = require("../controllers/cajaController");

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

module.exports = router;
