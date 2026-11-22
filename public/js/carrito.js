// Carrito: cambia cantidades, cupón, entrega y pago sin recargar la página.
(() => {
  const { $, $$, peso, toast, pedir, contadorCarrito } = window.TL;
  const raiz = $("[data-carrito]");
  if (!raiz || !$("#items")) return;

  const fijar = (sel, txt) => $$(sel).forEach((e) => (e.textContent = txt));

  function pintar(r) {
    contadorCarrito(r.cantidad);
    fijar('[data-r="cantidad"]', r.cantidad);
    fijar('[data-r="subtotal"]', peso(r.subtotal));
    fijar('[data-r="descuentoCupon"]', peso(r.descuentoCupon));
    fijar('[data-r="descuentoPago"]', peso(r.descuentoPago));
    fijar('[data-r="envio"]', r.envio === null ? "A calcular" : r.envio === 0 ? "Gratis" : peso(r.envio));
    fijar('[data-r="total"]', peso(r.total));
    $("#filaCupon").hidden = !r.descuentoCupon;
    $("#filaPago").hidden = !r.descuentoPago;
    $("#textoCuotas").textContent = `Hasta ${r.cuotas} cuotas de ${peso(r.total / r.cuotas)} con tarjeta`;
    // Precio por mayor desde 3 unidades
    $("#envioProgreso").style.width = Math.min(100, (r.cantidad / r.mayoristaDesde) * 100) + "%";
    $("#envioBarra").classList.toggle("envio-barra--ok", r.mayorista);
    $("#envioTexto").innerHTML = r.mayorista ? `✓ <strong>¡Precio por mayor activado!</strong> Ahorrás <strong>${peso(r.ahorroMayorista)}</strong>` : `Sumá <strong>${r.faltaMayorista} ${r.faltaMayorista === 1 ? "unidad" : "unidades"}</strong> más (iguales o surtidas) para pagar <strong>precio por mayor</strong>`;
    fijar('[data-r="subtotalMinorista"]', peso(r.subtotalMinorista));
    $("#filaMinorista").hidden = !r.ahorroMayorista;
    $("#formCp").hidden = r.entrega === "retiro" || r.envioGratis;
    $("#formCupon").hidden = !!r.cupon;
    $("#cuponActivo").hidden = !r.cupon;
    if (r.cupon) { $("#cuponCodigo").textContent = r.cupon.codigo; $("#cuponDesc").textContent = r.cupon.descripcion; }
    r.items.forEach((i) => {
      const fila = $(`.item[data-clave="${CSS.escape(i.clave)}"]`);
      if (!fila) return;
      fila.querySelector("input").value = i.cantidad;
      fila.querySelector("[data-subtotal]").textContent = peso(i.subtotal);
      const u = fila.querySelector("[data-unitario]");
      if (u) u.innerHTML = (r.mayorista && i.precioUnitario < i.precioMinorista ? `<s>${peso(i.precioMinorista)}</s> ` : "") + `${peso(i.precioUnitario)} c/u` + (r.mayorista ? " · por mayor" : "");
    });
    // Filas que ya no están
    const claves = new Set(r.items.map((i) => i.clave));
    $$(".item").forEach((f) => { if (!claves.has(f.dataset.clave)) f.remove(); });
    if (!r.items.length) location.reload();
  }

  async function accion(url, metodo, datos) {
    const r = await pedir(url, { metodo, datos });
    if (!r.ok) { toast(r.mensaje || "No se pudo actualizar", "error"); return null; }
    pintar(r.resumen);
    return r;
  }

  // Cantidad y quitar
  $("#items").addEventListener("click", (e) => {
    const fila = e.target.closest(".item");
    if (!fila) return;
    const input = fila.querySelector("input");
    const clave = encodeURIComponent(fila.dataset.clave);
    if (e.target.closest("[data-mas]")) accion(`/carrito/item/${clave}`, "PATCH", { cantidad: Number(input.value) + 1 });
    if (e.target.closest("[data-menos]") && Number(input.value) > 1) accion(`/carrito/item/${clave}`, "PATCH", { cantidad: Number(input.value) - 1 });
    if (e.target.closest("[data-quitar]")) accion(`/carrito/item/${clave}`, "DELETE");
  });
  $("#items").addEventListener("change", (e) => {
    const fila = e.target.closest(".item");
    if (fila && e.target.matches("input")) accion(`/carrito/item/${encodeURIComponent(fila.dataset.clave)}`, "PATCH", { cantidad: Number(e.target.value) });
  });
  $("#vaciarCarrito").addEventListener("click", () => { if (confirm("¿Vaciar el carrito?")) accion("/carrito", "DELETE"); });

  // Entrega, código postal y medio de pago
  $$('input[name="entrega"]').forEach((i) => i.addEventListener("change", () => accion("/carrito/entrega", "POST", { entrega: i.value })));
  $$('input[name="medio"]').forEach((i) => i.addEventListener("change", () => accion("/carrito/medio-pago", "POST", { medio: i.value })));
  $("#formCp").addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = await accion("/carrito/envio", "POST", { codigoPostal: $("#cp").value.trim() });
    if (r) toast("Envío calculado");
  });

  // Cupón
  $("#formCupon").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#errorCupon");
    err.hidden = true;
    const r = await pedir("/carrito/cupon", { metodo: "POST", datos: { codigo: $("#codigoCupon").value } });
    if (!r.ok) { err.textContent = r.mensaje || "Cupón inválido"; err.hidden = false; return; }
    $("#codigoCupon").value = "";
    pintar(r.resumen);
    toast("Cupón aplicado ✓");
  });
  $("#quitarCupon").addEventListener("click", () => accion("/carrito/cupon", "DELETE"));
})();
