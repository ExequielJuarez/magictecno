// Roles de los usuarios:
//   cliente    → compra en la tienda
//   cajero     → empleado del local: solo entra a la caja para cobrar (no ve costos ni ganancias)
//   admin      → panel de administración (el dueño de la tienda); también puede cobrar
//   superadmin → todo lo del admin + editor de la página de inicio (quien mantiene el sitio)
const ROLES = ["cliente", "cajero", "admin", "superadmin"];

const esAdmin = (u) => Boolean(u) && (u.rol === "admin" || u.rol === "superadmin");
const esSuperAdmin = (u) => Boolean(u) && u.rol === "superadmin";
const esCajero = (u) => Boolean(u) && u.rol === "cajero";
// Quién puede usar la caja (cobrar en el local)
const puedeCobrar = (u) => esCajero(u) || esAdmin(u);

module.exports = { ROLES, esAdmin, esSuperAdmin, esCajero, puedeCobrar };
