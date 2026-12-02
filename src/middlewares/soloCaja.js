// Solo deja pasar a quien puede cobrar en el local (cajeros y administradores).
// Si no inició sesión lo manda al login (y después vuelve a la caja).
// El rol se vuelve a leer de la base: si el admin le quitó el acceso a un
// empleado, deja de poder cobrar enseguida aunque tenga la sesión abierta.
const db = require("../model/database/models");
const { puedeCobrar } = require("../helpers/roles");

module.exports = async (req, res, next) => {
  const usuario = req.session.usuarioLogueado;
  const esJson = req.method !== "GET" && req.headers["content-type"]?.includes("json");
  if (!usuario) {
    if (esJson) return res.status(401).json({ ok: false, mensaje: "Tu sesión se cerró. Volvé a iniciar sesión." });
    return res.redirect(`/login?volver=${encodeURIComponent(req.originalUrl)}`);
  }
  try {
    const fila = await db.Usuario.findByPk(usuario.id, { attributes: ["rol"] });
    if (fila && fila.rol !== usuario.rol) req.session.usuarioLogueado = { ...usuario, rol: fila.rol };
    if (!fila || !puedeCobrar({ rol: fila.rol })) {
      if (esJson) return res.status(403).json({ ok: false, mensaje: "No tenés permiso para usar la caja" });
      req.session.flash = "No tenés permiso para entrar a la caja.";
      return res.redirect("/");
    }
    next();
  } catch (error) {
    next(error);
  }
};
