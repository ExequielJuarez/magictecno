// MTEK Mercadotekno: menú lateral de categorías (con "Ver todas"), tarjetas de
// categoría desplegables y botón "Agregar al carrito" de las tarjetas.
(() => {
  const { $, $$, toast, pedir, contadorCarrito } = window.TL;

  // ── Menú de categorías (panel en el celular) ─────────────
  const side = $("#mtSide");
  let fijo = 0;
  const abrirCats = (abrir) => {
    if (!side) return;
    const yaAbierto = document.body.classList.contains("cats-abiertas");
    if (abrir === yaAbierto) return;
    // Con el menú abierto la página de fondo queda fija (también en iPhone)
    const b = document.body.style;
    if (abrir) {
      fijo = scrollY;
      Object.assign(b, { position: "fixed", top: -fijo + "px", left: "0", right: "0" });
    } else {
      Object.assign(b, { position: "", top: "", left: "", right: "" });
      document.documentElement.style.scrollBehavior = "auto";
      scrollTo(0, fijo);
      document.documentElement.style.scrollBehavior = "";
    }
    document.body.classList.toggle("cats-abiertas", abrir);
    document.documentElement.classList.toggle("cats-abiertas", abrir);
    $$("[data-abrir-cats]").forEach((b) => b.setAttribute("aria-expanded", String(abrir)));
  };
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-abrir-cats]")) { e.preventDefault(); abrirCats(true); }
    else if (e.target.closest("[data-cerrar-cats]")) abrirCats(false);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") abrirCats(false); });

  // "Ver todas las categorías" / "Mostrar todas las categorías"
  const desplegable = (boton, objetivo, clase) => {
    boton?.addEventListener("click", () => {
      const abierta = objetivo.classList.toggle(clase);
      boton.setAttribute("aria-expanded", String(abierta));
      boton.querySelector("[data-txt-mas]").hidden = abierta;
      boton.querySelector("[data-txt-menos]").hidden = !abierta;
      if (!abierta) boton.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  };
  desplegable($("[data-ver-cats]"), $("#mtSideLista"), "abierta");
  desplegable($("[data-ver-tiles]"), $("#mtTiles"), "abierta");

  // ── Agregar al carrito desde las tarjetas ────────────────
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-agregar]");
    if (!btn || btn.disabled) return;
    e.preventDefault();
    btn.disabled = true;
    const texto = btn.textContent;
    const r = await pedir("/carrito/agregar", { metodo: "POST", datos: { id: btn.dataset.agregar, cantidad: 1 } });
    btn.disabled = false;
    if (!r.ok && r.elegirOpciones) return (location.href = "/producto/" + btn.dataset.agregar);
    if (!r.ok) return toast(r.mensaje || "No se pudo agregar", "error");
    contadorCarrito(r.cantidad);
    btn.textContent = "✓ Agregado";
    setTimeout(() => (btn.textContent = texto), 1400);
    const falta = r.resumen.faltaMayorista;
    toast(falta ? `Agregado. Sumá ${falta} ${falta === 1 ? "unidad" : "unidades"} más para precio por mayor` : "¡Agregado! Ya tenés precio por mayor");
  });
})();

// Alto real del header (para que el menú lateral y los filtros queden justo debajo)
(() => {
  const header = document.querySelector(".mt-header");
  if (!header) return;
  const medir = () => document.documentElement.style.setProperty("--alto-header", header.offsetHeight + "px");
  medir();
  addEventListener("resize", medir);
})();

// Barra azul de arriba: va rotando los mensajes
(() => {
  const barra = document.querySelector("[data-rotar]");
  if (!barra) return;
  const items = [...barra.children];
  if (items.length < 2) return;
  let i = 0;
  setInterval(() => {
    if (document.hidden) return;
    items[i].classList.remove("on");
    i = (i + 1) % items.length;
    items[i].classList.add("on");
  }, 3500);
})();
