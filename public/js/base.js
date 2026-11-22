// Comportamiento común a toda la tienda: menú, buscador, favoritos,
// avisos, cookies, pantalla de entrada y aparición al hacer scroll.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // ── Utilidades que usan las demás páginas ───────────────
  const peso = (n) => "$" + Math.round(n).toLocaleString("es-AR");
  let tTimer;
  function toast(mensaje, tipo) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = mensaje;
    el.classList.toggle("toast--error", tipo === "error");
    el.classList.add("visible");
    clearTimeout(tTimer);
    tTimer = setTimeout(() => el.classList.remove("visible"), 3200);
  }
  // Pedido JSON al servidor: devuelve { ok, ...datos } sin tirar error
  async function pedir(url, { metodo = "GET", datos } = {}) {
    try {
      const r = await fetch(url, {
        method: metodo,
        headers: { Accept: "application/json", ...(datos ? { "Content-Type": "application/json" } : {}) },
        body: datos ? JSON.stringify(datos) : undefined,
      });
      const json = await r.json().catch(() => ({}));
      return { ok: r.ok && json.ok !== false, status: r.status, ...json };
    } catch {
      return { ok: false, mensaje: "No hay conexión. Probá de nuevo." };
    }
  }
  function contadorCarrito(n) {
    const el = $("#contadorCarrito");
    if (!el) return;
    el.textContent = n;
    el.hidden = !n;
    el.animate([{ transform: "scale(1.6)" }, { transform: "scale(1)" }], { duration: 300, easing: "ease-out" });
  }
  window.TL = { $, $$, peso, toast, pedir, contadorCarrito };

  // ── Flash (mensaje de un solo uso del servidor) ──────────
  const flash = $("#flash");
  if (flash) toast(flash.dataset.mensaje);

  // ── Pantalla de entrada: una vez por visita ──────────────
  const intro = $("#intro");
  if (intro && !document.documentElement.classList.contains("sin-intro")) {
    try { sessionStorage.setItem("tl-intro", "1"); } catch {}
    document.body.style.overflow = "hidden";
    setTimeout(() => intro.classList.add("salir"), 1700);
    setTimeout(() => { intro.remove(); document.body.style.overflow = ""; }, 2600);
  }

  // ── Menú móvil ───────────────────────────────────────────
  const btnMenu = $("#btnMenu");
  const cerrarMenu = () => { document.body.classList.remove("drawer-abierto"); btnMenu?.setAttribute("aria-expanded", "false"); };
  btnMenu?.addEventListener("click", () => {
    const abierto = document.body.classList.toggle("drawer-abierto");
    btnMenu.setAttribute("aria-expanded", String(abierto));
  });
  $$("#drawer a").forEach((a) => a.addEventListener("click", cerrarMenu));
  $("#drawerFondo")?.addEventListener("click", cerrarMenu);
  $("#drawerCerrar")?.addEventListener("click", cerrarMenu);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarMenu(); });

  // ── Menú de la cuenta ────────────────────────────────────
  const cuentaBtn = $("#cuentaBtn");
  const cuentaMenu = $("#cuentaMenu");
  cuentaBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const abrir = cuentaMenu.hidden;
    cuentaMenu.hidden = !abrir;
    cuentaBtn.setAttribute("aria-expanded", String(abrir));
  });
  document.addEventListener("click", (e) => {
    if (cuentaMenu && !cuentaMenu.hidden && !cuentaMenu.contains(e.target)) { cuentaMenu.hidden = true; cuentaBtn.setAttribute("aria-expanded", "false"); }
  });

  // ── Buscador con sugerencias ─────────────────────────────
  const busqueda = $("#busqueda");
  const input = $("#busquedaInput");
  const lista = $("#sugerencias");
  const atajos = $("#busquedaAtajos");
  const btnBuscar = $("#btnBuscar");
  const abrirBusqueda = () => {
    busqueda.classList.add("abierto");
    busqueda.setAttribute("aria-hidden", "false");
    btnBuscar.setAttribute("aria-expanded", "true");
    setTimeout(() => input.focus(), 60);
  };
  const cerrarBusqueda = () => {
    busqueda.classList.remove("abierto");
    busqueda.setAttribute("aria-hidden", "true");
    btnBuscar.setAttribute("aria-expanded", "false");
  };
  btnBuscar?.addEventListener("click", (e) => {
    e.stopPropagation();
    busqueda.classList.contains("abierto") ? cerrarBusqueda() : abrirBusqueda();
  });
  // Tocar afuera lo cierra
  document.addEventListener("click", (e) => {
    if (busqueda?.classList.contains("abierto") && !busqueda.contains(e.target)) cerrarBusqueda();
  });
  $("#btnCerrarBusqueda")?.addEventListener("click", cerrarBusqueda);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { cerrarBusqueda(); cerrarMenu(); }
    if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement.tagName) && btnBuscar) { e.preventDefault(); abrirBusqueda(); }
  });
  let tBusq, abortar;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  input?.addEventListener("input", () => {
    clearTimeout(tBusq);
    const q = input.value.trim();
    if (q.length < 2) { lista.innerHTML = ""; atajos.hidden = false; return; }
    atajos.hidden = true;
    tBusq = setTimeout(async () => {
      abortar?.abort();
      abortar = new AbortController();
      try {
        const r = await fetch(`/buscar/sugerencias?q=${encodeURIComponent(q)}`, { signal: abortar.signal }).then((x) => x.json());
        lista.innerHTML = r.productos.length
          ? r.productos.map((p) => `
              <a class="sugerencia" href="/producto/${p.id}">
                <img src="${esc(p.imagen || "")}" alt="">
                <span><span class="sugerencia__nombre">${esc(p.nombre)}</span><br><span class="sugerencia__cat">${esc(p.categoria)}${p.sinStock ? " · Agotado" : ""}</span></span>
                <span class="sugerencia__precio">${peso(p.precio)}<small> x mayor</small></span>
              </a>`).join("") + (r.total > r.productos.length ? `<a class="enlace" style="justify-self:start;margin-top:18px" href="/buscar?q=${encodeURIComponent(q)}">Ver los ${r.total} resultados</a>` : "")
          : `<p class="sugerencias__vacio">No encontramos “${esc(q)}”. Probá con otra palabra.</p>`;
      } catch {}
    }, 180);
  });

  // ── Favoritos (corazón en tarjetas y fichas) ─────────────
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-fav]");
    if (!btn) return;
    e.preventDefault();
    const r = await pedir(`/favoritos/${btn.dataset.fav}`, { metodo: "POST" });
    if (!r.ok) return toast(r.mensaje || "No se pudo guardar", "error");
    btn.setAttribute("aria-pressed", String(r.activo));
    const c = $("#contadorFavoritos");
    if (c) { c.textContent = r.cantidad; c.hidden = !r.cantidad; }
    toast(r.activo ? "Guardado en favoritos" : "Quitado de favoritos");
    document.dispatchEvent(new CustomEvent("tl:favorito", { detail: { id: btn.dataset.fav, ...r } }));
  });

  // ── Mostrar / ocultar contraseña ─────────────────────────
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ver-clave]");
    if (!b) return;
    const input = b.parentElement.querySelector("input");
    const ver = input.type === "password";
    input.type = ver ? "text" : "password";
    b.textContent = ver ? "Ocultar" : "Ver";
    b.setAttribute("aria-label", ver ? "Ocultar contraseña" : "Mostrar contraseña");
  });

  // ── Cookies ──────────────────────────────────────────────
  const cookies = $("#avisoCookies");
  try {
    if (cookies && !localStorage.getItem("tl-cookies")) cookies.hidden = false;
    $("#aceptarCookies")?.addEventListener("click", () => { localStorage.setItem("tl-cookies", "1"); cookies.hidden = true; });
  } catch {}

  // ── Aparición al hacer scroll ────────────────────────────
  const aparecer = (raiz = document) => {
    const nodos = $$(".rev:not(.visto)", raiz);
    if (!("IntersectionObserver" in window)) return nodos.forEach((n) => n.classList.add("visto"));
    const o = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { x.target.classList.add("visto"); o.unobserve(x.target); } }), { rootMargin: "0px 0px -6% 0px", threshold: 0.08 });
    nodos.forEach((n) => o.observe(n));
  };
  window.TL.aparecer = aparecer;
  aparecer();
})();
