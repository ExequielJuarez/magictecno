# Magic Tecno — Tienda online

Juguetería, computación, audio, bazar, electrodomésticos y más.
Hecha con Node + Express + EJS + MySQL (Sequelize), sobre la misma base del proyecto TopLevel.

**Regla de precios:** cada producto tiene precio **minorista** y **por mayor**.
Desde **3 unidades** en el carrito (iguales o surtidas) todo el pedido se cobra a precio por mayor.

## Catálogo

El catálogo se descargó de la tienda anterior (magickids.online):
**23 categorías, 664 productos y 1379 fotos** (en `public/img/productos`).
Está en `database/datos-prueba.sql` y el JSON original en `database/importar/catalogo.json`.

Para volver a descargarlo (precios nuevos, productos nuevos):

```bash
npm run catalogo:descargar   # baja todo y regenera database/datos-prueba.sql
npm run db:instalar          # ⚠️ borra y vuelve a cargar la base
```

## Arrancar

1. MySQL o MariaDB encendido (XAMPP sirve: usuario `root` sin contraseña).
2. Copiá `.env.example` como `.env` (ya hay un `.env` listo para XAMPP local).
3. Instalá y cargá la base:

```bash
npm install
npm run db:instalar
npm run dev
```

Abrí http://localhost:3000

Usuarios de prueba: `admin@tienda.com / Admin1234` (panel en `/admin`), `demo@tienda.com / Demo1234`.

## Qué hay en cada lugar

| Archivo | Qué es |
|---|---|
| `src/views/inicio.ejs` | Portada: banner mayorista, ofertas únicas, categorías (6 + "Mostrar todas"), novedades |
| `src/views/partials/sidebar.ejs` | Menú lateral de categorías: 8 visibles + botón "Ver todas las categorías" |
| `src/views/partials/tarjeta.ejs` | Tarjeta de producto con precio minorista y mayorista |
| `src/views/catalogo.ejs` | `/productos`, `/categoria/:slug` y `/buscar` (de a 36, con "Mostrar más") |
| `public/css/magictecno.css` | Todo el diseño de la marca (colores del logo) |
| `public/js/magictecno.js` | Menú de categorías, "Ver todas" y agregar al carrito desde las tarjetas |
| `src/services/carritoService.js` | Cálculo del precio por mayor (`MAYORISTA_DESDE = 3`) |
| `src/helpers/iconos.js` | Ícono de cada categoría |
| `src/helpers/tienda.js` | WhatsApp, Instagram (@magictecno.sgo), dirección y horarios |

Más detalles de la base de datos en `database/README.md`; pagos en `PAGOS.md`; publicar en `DEPLOY.md` / `DONWEB.md`.
