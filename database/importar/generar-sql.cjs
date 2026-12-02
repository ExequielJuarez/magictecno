// Genera database/datos-prueba.sql de Magic Tecno a partir del catálogo descargado.
// node gensql.cjs <catalogo.json> <salida.sql> <datos-prueba-viejo.sql>
const fs = require("fs");
const [, , ENTRADA, SALIDA, VIEJO] = process.argv;
const { rubros, productos } = JSON.parse(fs.readFileSync(ENTRADA, "utf8"));
const viejo = fs.readFileSync(VIEJO, "utf8").replace(/\r\n/g, "\n");

const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const q = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : "'" + String(v).replace(/\\/g, "\\\\").replace(/'/g, "''") + "'");

// Nombres prolijos (con tildes) de cada rubro de la tienda original
const BONITO = {
  "JUGUETES EN OFERTA": "Juguetes en oferta",
  COMPUTACION: "Computación",
  "INSUMOS IMPRESORA": "Insumos de impresora",
  JUGUETERIA: "Juguetería",
  BAZAR: "Bazar",
  MOCHILAS: "Mochilas",
  ILUMINACION: "Iluminación",
  ELECTRODOMESTICOS: "Electrodomésticos",
  AUDIO: "Audio",
  HERRAMIENTAS: "Herramientas",
  BELLEZA: "Belleza",
  "CARGADORES Y CABLES": "Cargadores y cables",
  CELULARES: "Celulares",
  "SMARTWATCH/RELOJ": "Smartwatch y relojes",
  ARMERIA: "Armería",
  "ARMERIA KIOSCO": "Kiosco",
  "TERMOS Y MATES": "Termos y mates",
  RODADOS: "Rodados",
  "CASCOS Y AC. MOTO": "Cascos y accesorios moto",
  CAMPING: "Camping",
  "PERFUMES IMPORTADOS": "Perfumes importados",
  PAPELERIA: "Librería y papelería",
  VARIOS: "Varios",
  INDEFINIDO: "Varios",
};

// Categorías: las de la tienda + las que aparecen en productos. Orden: las que más productos tienen primero
const cuenta = {};
for (const p of productos) { const k = BONITO[norm(p.rubro)] || "Varios"; cuenta[k] = (cuenta[k] || 0) + 1; }
const nombres = [...new Set([...rubros.map((r) => BONITO[norm(r.nombre)] || r.nombre), ...Object.keys(cuenta)])];
nombres.sort((a, b) => (cuenta[b] || 0) - (cuenta[a] || 0) || a.localeCompare(b, "es"));
const categorias = nombres.map((nombre, i) => ({ id: i + 1, nombre, slug: slug(nombre), orden: i + 1 }));
const catId = Object.fromEntries(categorias.map((c) => [c.nombre, c.id]));

// "MOUSE USB RETRACTIL GENIUS ROJO" → "Mouse USB Retractil Genius Rojo"
const SIGLAS = new Set("USB TWS LED RGB PC HD HDMI VGA TV AA AAA SD XL XXL MP3 MP4 BT FM AM DC AC UV 3D PS4 PS5 PS2 HP RJ45 CPU SSD HDD RAM LCD GB TB KG ML CM MM ATX OTG PS".split(" "));
const MINUS = new Set("de del la las el los y o con para por en a al sin x c/u".split(" "));
function titulo(t) {
  return t
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w, i) => {
      const u = w.toUpperCase();
      if (SIGLAS.has(u.replace(/[^A-Z0-9]/g, ""))) return u;
      if (/\d/.test(w)) return u; // modelos: 2000W, N°5, X12
      const l = w.toLowerCase();
      if (i > 0 && MINUS.has(l)) return l;
      return l.charAt(0).toUpperCase() + l.slice(1);
    })
    .join(" ");
}

const filasProd = [], filasCol = [], filasImg = [];
for (const p of productos) {
  const cat = BONITO[norm(p.rubro)] || "Varios";
  const agotado = /sin stock/i.test(p.estado);
  const desc = (p.precio - p.precio_mayor) / p.precio;
  const etiqueta = cat === "Juguetes en oferta" ? "Oferta" : null;
  filasProd.push(`  (${[p.id, q(titulo(p.nombre).slice(0, 150)), catId[cat], "NULL", 1, p.precio, p.precio_mayor, 0, agotado ? 0 : 10, "NULL", q(etiqueta), "NULL", "NULL", "NULL"].join(", ")})`);
  filasCol.push(`  (${p.id}, 1, 0)`);
  p.archivos.forEach((a, i) => filasImg.push(`  (${p.id}, ${q("/img/productos/" + a)}, ${i})`));
}

const usuarios = viejo.match(/-- ── Usuarios[\s\S]*?;\n/)[0].replace("'OneBarber'", "'Magic Tecno'");
const direccionDemo = viejo.match(/-- Dirección guardada del cliente demo[\s\S]*?;\n/)[0];

const sql = `-- ==========================================================
-- MAGIC TECNO — Datos iniciales
--
-- Cargar DESPUÉS de schema.sql (borra y vuelve a cargar todo).
--
-- Catálogo tomado de la tienda online (magickids.online):
-- ${categorias.length} categorías, ${productos.length} productos y ${filasImg.length} fotos (en public/img/productos).
-- Cada producto tiene precio minorista (precio) y por mayor (precio_mayor):
-- desde 3 unidades, iguales o surtidas, todo el pedido va a precio por mayor.
-- Stock: 10 si estaba "Disponible", 0 si estaba "Sin stock". El costo arranca en 0.
--
-- Usuarios de prueba:
--   Cliente  demo@tienda.com   /  Demo1234
--   Admin    admin@tienda.com  /  Admin1234
--   Super    super@tienda.com  /  Super1234
--   Cajeros  cajero1@tienda.com y cajero2@tienda.com  /  Cajero1234  (solo entran a la caja)
--
-- Uso:  npm run db:instalar   (carga schema.sql + este archivo)
-- ==========================================================

USE tienda_magictecno;
SET NAMES utf8mb4;
SET time_zone = '-03:00';

SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE venta_items;
TRUNCATE TABLE ventas;
TRUNCATE TABLE caja_movimientos;
TRUNCATE TABLE cajas;
TRUNCATE TABLE notificaciones;
TRUNCATE TABLE arrepentimientos;
TRUNCATE TABLE pedido_items;
TRUNCATE TABLE pedidos;
TRUNCATE TABLE favoritos;
TRUNCATE TABLE especificaciones;
TRUNCATE TABLE producto_imagenes;
TRUNCATE TABLE producto_colores;
TRUNCATE TABLE productos;
TRUNCATE TABLE colores;
TRUNCATE TABLE subcategorias;
TRUNCATE TABLE categorias;
TRUNCATE TABLE cupones;
TRUNCATE TABLE usuarios;
SET FOREIGN_KEY_CHECKS = 1;
ALTER TABLE pedidos AUTO_INCREMENT = 1001;

${usuarios}
-- ── Categorías (las de más productos primero) ───────────
INSERT INTO categorias (id, nombre, slug, orden) VALUES
${categorias.map((c) => `  (${c.id}, ${q(c.nombre)}, ${q(c.slug)}, ${c.orden})`).join(",\n")};

-- ── Colores (los productos se venden en un solo color) ───
INSERT INTO colores (id, valor, nombre, hex, orden) VALUES
  (1, 'unico', 'Único', '#d9d6e8', 1),
  (2, 'negro', 'Negro', '#111111', 2),
  (3, 'blanco', 'Blanco', '#f4f4f4', 3),
  (4, 'rojo', 'Rojo', '#e0281c', 4),
  (5, 'azul', 'Azul', '#1e9be8', 5),
  (6, 'rosa', 'Rosa', '#e6197d', 6);

-- ── Productos ────────────────────────────────────────────
INSERT INTO productos (id, nombre, categoria_id, subcategoria_id, color_id, precio, precio_mayor, costo, stock, talles, etiqueta, resumen, descripcion, destacados) VALUES
${filasProd.join(",\n")};

INSERT INTO producto_colores (producto_id, color_id, orden) VALUES
${filasCol.join(",\n")};

-- Fotos (orden 0 = la principal)
INSERT INTO producto_imagenes (producto_id, ruta, orden) VALUES
${filasImg.join(",\n")};

-- ── Cupones ─────────────────────────────────────────────
INSERT INTO cupones (codigo, descripcion, porcentaje, activo, vence_en) VALUES
  ('BIENVENIDA', '10% off en tu primera compra', 0.1000, 1, NULL),
  ('MAGIC5', '5% off de prueba', 0.0500, 1, NULL);

${direccionDemo}`;
fs.writeFileSync(SALIDA, sql);
console.log(categorias.map((c) => `${c.nombre}(${cuenta[c.nombre] || 0})`).join(" · "));
console.log("productos", filasProd.length, "imagenes", filasImg.length);
