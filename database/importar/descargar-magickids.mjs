// Descarga el catálogo de magickids.online: categorías, productos, precios e imágenes.
// Uso: npm run catalogo:descargar  (baja todo de nuevo y regenera database/datos-prueba.sql; después npm run db:instalar)
import fs from 'node:fs/promises';
import path from 'node:path';

const [, , OUT_DIR, IMG_DIR] = process.argv;
const BASE = 'https://magickids.online';
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 Safari/537.36' };
await fs.mkdir(OUT_DIR, { recursive: true });
await fs.mkdir(IMG_DIR, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: UA });
      if (r.ok) return r;
      if (r.status === 404) return null;
    } catch {}
    await sleep(800 * (i + 1));
  }
  throw new Error('fallo ' + url);
}
const text = async url => { const r = await get(url); return r ? r.text() : ''; };
const clean = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, ' ').trim();
const money = s => Number(s.replace(/[^\d,]/g, '').replace(',', '.'));

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}

// 1) Categorías (rubros)
const home = await text(BASE + '/');
const rubros = [...home.matchAll(/data-param="(\d+)">\s*<i[^>]*><\/i>\s*([^<]+?)\s*<\/a>/g)].map(m => ({ id: +m[1], nombre: clean(m[2]) }));
const lastPage = Math.max(...[...home.matchAll(/\?page=(\d+)/g)].map(m => +m[1]));
console.log('rubros', rubros.length, 'paginas', lastPage);

// 2) Productos desde el listado
function parseCards(html) {
  const out = [];
  const parts = html.split('<div class="col mb-4">').slice(1);
  for (const p of parts) {
    const id = +(p.match(/producto_detalle\/(\d+)/) || [])[1];
    if (!id) continue;
    const img = (p.match(/<img\s+src="([^"]+)"/) || [])[1] || null;
    const nombre = clean((p.match(/<h5 class="card-title">([\s\S]*?)<\/h5>/) || [])[1] || '');
    const rubro = clean((p.match(/<h6 class="card-text-1">([\s\S]*?)<\/h6>/) || [])[1] || '');
    const menor = p.match(/Precio por menor:<\/span>([\s\S]*?)<\/h6>/);
    const mayor = p.match(/Precio por mayor:<\/span>([\s\S]*?)<\/h6>/);
    const badge = clean((p.match(/<span class="badge[^"]*">([\s\S]*?)<\/span>/) || [])[1] || '');
    out.push({ id, nombre, rubro, precio: menor ? money(menor[1]) : null, precio_mayor: mayor ? money(mayor[1]) : null, estado: badge, imagenes: img ? [img] : [] });
  }
  return out;
}
const productos = new Map();
const pages = Array.from({ length: lastPage }, (_, i) => i + 1);
await pool(pages, 4, async pg => {
  const html = await text(`${BASE}/?page=${pg}`);
  for (const p of parseCards(html)) productos.set(p.id, p);
  process.stdout.write('.');
});
console.log('\nproductos', productos.size);

// 3) Ficha: todas las imágenes (y descripción si la hubiera)
const lista = [...productos.values()];
await pool(lista, 6, async (p, k) => {
  const html = await text(`${BASE}/producto_detalle/${p.id}`);
  const sw = html.split('swiper-wrapper')[1]?.split('swiper-pagination')[0] || '';
  const imgs = [...sw.matchAll(/src="([^"]+)"/g)].map(m => m[1]);
  if (imgs.length) p.imagenes = [...new Set(imgs)];
  const desc = html.match(/class="[^"]*descripcion[^"]*"[^>]*>([\s\S]*?)<\/(?:p|div)>/i);
  if (desc) p.descripcion = clean(desc[1]);
  if (k % 50 === 0) process.stdout.write(`[${k}]`);
});

// 4) Imágenes
let n = 0;
const tareas = lista.flatMap(p => p.imagenes.map((u, i) => ({ p, u, i })));
await pool(tareas, 8, async ({ p, u, i }) => {
  const ext = (path.extname(new URL(u).pathname) || '.jpg').toLowerCase();
  const name = `mk-${p.id}-${i + 1}${ext}`;
  const dest = path.join(IMG_DIR, name);
  try { await fs.access(dest); } catch {
    const r = await get(encodeURI(decodeURI(u))).catch(() => null);
    if (!r) { p.faltan = (p.faltan || 0) + 1; return; }
    await fs.writeFile(dest, Buffer.from(await r.arrayBuffer()));
  }
  (p.archivos ||= [])[i] = name;
  if (++n % 100 === 0) process.stdout.write(`(${n})`);
});
for (const p of lista) p.archivos = (p.archivos || []).filter(Boolean);

await fs.writeFile(path.join(OUT_DIR, 'catalogo.json'), JSON.stringify({ rubros, productos: lista.sort((a, b) => a.id - b.id) }, null, 1));
console.log('\nlisto', lista.length, 'productos,', n, 'imagenes');
