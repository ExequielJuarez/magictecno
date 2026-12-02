// Caja del local: lector de códigos, venta en curso, cobro y cierre.
// Los precios se muestran acá para el cajero, pero el total real lo calcula
// siempre el servidor con los precios de la base.
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const plata = (n) => "$" + Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 });
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  async function pedir(url, datos) {
    const r = await fetch(url, {
      method: datos ? "POST" : "GET",
      headers: { Accept: "application/json", ...(datos ? { "Content-Type": "application/json" } : {}) },
      body: datos ? JSON.stringify(datos) : undefined,
      credentials: "same-origin",
    });
    if (r.status === 401) {
      location.href = "/login?volver=/caja";
      throw new Error("sesión");
    }
    const json = await r.json().catch(() => ({ ok: false, mensaje: "Error del servidor, probá de nuevo" }));
    return json;
  }

  // ── Comunes: avisos, confirmaciones e imprimir ────────────
  $$("[data-flash]").forEach((el) => setTimeout(() => el.classList.add("cj-aviso--fuera"), 4500));
  document.addEventListener("submit", (e) => {
    const f = e.target.closest("[data-confirmar]");
    const boton = e.submitter?.dataset.confirmar ? e.submitter : null;
    const texto = boton?.dataset.confirmar || f?.dataset.confirmar;
    if (texto && !confirm(texto)) e.preventDefault();
  });
  $$("[data-imprimir]").forEach((b) => b.addEventListener("click", () => window.print()));

  // ── Cerrar caja: diferencia en vivo ───────────────────────
  const contado = $("#cjContado");
  if (contado) {
    const esperado = Number(contado.form.dataset.esperado);
    const salida = $("#cjDiferencia");
    contado.addEventListener("input", () => {
      if (contado.value === "") return (salida.hidden = true);
      const dif = Math.round((Number(contado.value) - esperado) * 100) / 100;
      salida.hidden = false;
      salida.className = "cj-diferencia " + (dif < 0 ? "cj-neg" : dif > 0 ? "cj-pos-txt" : "cj-ok-txt");
      salida.textContent = dif === 0 ? "Coincide con lo esperado" : dif > 0 ? `Sobran ${plata(dif)}` : `Faltan ${plata(-dif)}`;
    });
  }

  // ── Punto de venta ────────────────────────────────────────
  const escaner = $("#cjEscaner");
  if (!escaner) return;

  const raiz = $(".cj");
  const MAYORISTA_DESDE = Number(raiz.dataset.mayoristaDesde) || 3;
  const entrada = $("#cjCodigo");
  const sugerencias = $("#cjSugerencias");
  const lista = $("#cjItems");
  const btnCobrar = $("#cjCobrar");
  const btnVaciar = $("#cjVaciar");
  const pagaCon = $("#cjPagaCon");
  const CLAVE = "magictecno-caja-venta";

  // Venta en curso: se guarda en el navegador por si se recarga la página
  let items = [];
  try {
    items = JSON.parse(sessionStorage.getItem(CLAVE) || "[]");
  } catch {
    items = [];
  }
  const guardar = () => {
    try {
      sessionStorage.setItem(CLAVE, JSON.stringify(items));
    } catch {}
  };

  const medio = () => $("input[name=medioPago]:checked")?.value || "efectivo";

  function calcular() {
    const unidades = items.reduce((a, i) => a + i.cantidad, 0);
    const mayorista = unidades >= MAYORISTA_DESDE;
    const minorista = items.reduce((a, i) => a + i.precio * i.cantidad, 0);
    const total = items.reduce((a, i) => a + (mayorista ? i.precioMayor : i.precio) * i.cantidad, 0);
    return { unidades, mayorista, minorista, total: Math.round(total * 100) / 100, ahorro: Math.round((minorista - total) * 100) / 100 };
  }

  function dibujar() {
    const c = calcular();
    lista.innerHTML = items
      .map((i) => {
        const precio = c.mayorista ? i.precioMayor : i.precio;
        const sinStock = i.cantidad > i.stock;
        return `<li data-id="${i.id}">
          <div class="cj-item__prod">
            ${i.imagen ? `<img src="${esc(i.imagen)}" alt="" loading="lazy">` : `<span class="cj-item__sinfoto"></span>`}
            <div><b>${esc(i.nombre)}</b><small>#${i.id}${i.codigo ? " · " + esc(i.codigo) : ""}${sinStock ? ` · <em>Stock en sistema: ${i.stock}</em>` : ""}</small></div>
          </div>
          <div class="cj-item__precio">${plata(precio)}${c.mayorista && i.precioMayor < i.precio ? `<s>${plata(i.precio)}</s>` : ""}</div>
          <div class="cj-item__cant">
            <button type="button" data-menos aria-label="Una menos">−</button>
            <input type="number" min="1" max="999" value="${i.cantidad}" aria-label="Cantidad de ${esc(i.nombre)}">
            <button type="button" data-mas aria-label="Una más">+</button>
          </div>
          <div class="cj-item__sub">${plata(precio * i.cantidad)}</div>
          <button type="button" class="cj-item__quitar" data-quitar aria-label="Quitar ${esc(i.nombre)}">×</button>
        </li>`;
      })
      .join("");
    $("#cjVacio").hidden = items.length > 0;
    $("#cjTotal").textContent = plata(c.total);
    $("#cjDetalle").textContent = `${c.unidades} ${c.unidades === 1 ? "unidad" : "unidades"} · ${c.mayorista ? "precio por mayor" : "precio minorista"}`;
    $("#cjMayor").hidden = !(c.mayorista && c.ahorro > 0);
    $("#cjAhorro").textContent = plata(c.ahorro);
    const falta = MAYORISTA_DESDE - c.unidades;
    const aviso = $("#cjFalta");
    aviso.hidden = !(c.unidades > 0 && falta > 0);
    if (falta > 0) aviso.textContent = `${falta === 1 ? "Falta 1 unidad" : `Faltan ${falta} unidades`} para precio por mayor`;
    btnCobrar.disabled = !items.length;
    btnVaciar.disabled = !items.length;
    actualizarVuelto();
    guardar();
  }

  function agregar(p, cantidad = 1) {
    const ya = items.find((i) => i.id === p.id);
    if (ya) {
      ya.cantidad = Math.min(ya.cantidad + cantidad, 999);
      items = [ya, ...items.filter((i) => i !== ya)];
    } else {
      items.unshift({ ...p, cantidad: Math.min(cantidad, 999) });
    }
    dibujar();
    const fila = lista.querySelector(`[data-id="${p.id}"]`);
    fila?.classList.add("cj-item--nuevo");
    if (p.stock <= 0) avisar(`“${p.nombre}” figura sin stock en el sistema (igual se puede cobrar).`);
  }

  // Lista de la venta: cantidades y quitar
  lista.addEventListener("click", (e) => {
    const li = e.target.closest("li[data-id]");
    if (!li) return;
    const item = items.find((i) => i.id === Number(li.dataset.id));
    if (e.target.closest("[data-mas]")) item.cantidad = Math.min(item.cantidad + 1, 999);
    else if (e.target.closest("[data-menos]")) item.cantidad = Math.max(item.cantidad - 1, 1);
    else if (e.target.closest("[data-quitar]")) items = items.filter((i) => i !== item);
    else return;
    dibujar();
    entrada.focus();
  });
  lista.addEventListener("change", (e) => {
    if (!e.target.matches("input")) return;
    const item = items.find((i) => i.id === Number(e.target.closest("li").dataset.id));
    item.cantidad = Math.max(1, Math.min(999, Math.floor(Number(e.target.value)) || 1));
    dibujar();
    entrada.focus();
  });

  // ── Lector / buscador ─────────────────────────────────────
  let codigoPendiente = null; // código escaneado que no estaba cargado
  let cantidadPendiente = 1;
  let ultimaBusqueda = 0;

  function separarCantidad(texto) {
    const m = texto.match(/^(\d{1,3})\s*[*xX]\s*(.+)$/);
    return m ? { cantidad: Math.max(1, Number(m[1])), texto: m[2].trim() } : { cantidad: 1, texto };
  }

  function mostrarResultados(resultados, { texto, codigo }) {
    codigoPendiente = codigo;
    if (!resultados.length && !codigo) {
      sugerencias.innerHTML = `<p class="cj-sug__vacio">No encontramos “${esc(texto)}”.</p>`;
    } else {
      sugerencias.innerHTML =
        (codigo
          ? `<div class="cj-sug__codigo"><p>El código <b>${esc(codigo)}</b> no está cargado. Buscá el producto por nombre y elegilo:</p>
             <label><input type="checkbox" id="cjGuardarCodigo" checked> Guardar este código en el producto elegido (la próxima vez entra directo)</label></div>`
          : "") +
        resultados
          .map(
            (p, i) => `<button type="button" class="cj-sug__item" data-i="${i}">
              ${p.imagen ? `<img src="${esc(p.imagen)}" alt="" loading="lazy">` : `<span class="cj-item__sinfoto"></span>`}
              <span><b>${esc(p.nombre)}</b><small>#${p.id}${p.codigo ? " · " + esc(p.codigo) : ""} · stock ${p.stock}</small></span>
              <em>${plata(p.precio)}<small>x mayor ${plata(p.precioMayor)}</small></em>
            </button>`
          )
          .join("");
    }
    sugerencias.hidden = false;
    sugerencias._resultados = resultados;
  }

  function cerrarSugerencias() {
    sugerencias.hidden = true;
    sugerencias.innerHTML = "";
    codigoPendiente = null;
  }

  async function buscar(textoCompleto, { alEnter = false } = {}) {
    const { cantidad, texto } = separarCantidad(textoCompleto.trim());
    if (!texto) return;
    const numero = ++ultimaBusqueda;
    const r = await pedir(`/caja/buscar?q=${encodeURIComponent(texto)}`);
    if (numero !== ultimaBusqueda) return; // llegó una búsqueda más nueva
    if (r.exacto && alEnter) {
      agregar(r.exacto, cantidad);
      entrada.value = "";
      cerrarSugerencias();
      return;
    }
    cantidadPendiente = cantidad;
    if (r.exacto) return mostrarResultados([r.exacto], { texto, codigo: null });
    // Un código largo sin resultados: es un código de barras nuevo
    const pareceCodigo = /^[0-9A-Za-z\-.]{8,40}$/.test(texto) && /\d{6,}/.test(texto);
    if (pareceCodigo && !r.resultados.length) {
      entrada.value = "";
      entrada.placeholder = "Escribí el nombre del producto para el código nuevo";
      return mostrarResultados([], { texto, codigo: texto });
    }
    mostrarResultados(r.resultados, { texto, codigo: alEnter ? null : codigoPendiente });
  }

  escaner.addEventListener("submit", (e) => {
    e.preventDefault();
    const valor = entrada.value.trim();
    // Enter con un solo resultado a la vista: lo agrega
    if (!valor && sugerencias._resultados?.length === 1 && !sugerencias.hidden) return elegir(0);
    if (valor) buscar(valor, { alEnter: !codigoPendiente });
  });

  let espera;
  entrada.addEventListener("input", () => {
    clearTimeout(espera);
    const v = entrada.value.trim();
    // Los lectores escriben números muy rápido: no se sugiere mientras tanto
    if (v.length < 3 || /^[\d*xX\s]+$/.test(v)) {
      if (!codigoPendiente) sugerencias.hidden = true;
      return;
    }
    espera = setTimeout(() => buscar(v), 220);
  });

  async function elegir(indice) {
    const p = sugerencias._resultados?.[indice];
    if (!p) return;
    const codigo = codigoPendiente;
    const guardarCodigo = codigo && $("#cjGuardarCodigo")?.checked;
    agregar(p, cantidadPendiente);
    cantidadPendiente = 1;
    entrada.value = "";
    entrada.placeholder = "Escaneá el producto o escribí su nombre / número";
    cerrarSugerencias();
    entrada.focus();
    if (guardarCodigo) {
      const r = await pedir("/caja/codigo", { productoId: p.id, codigo });
      if (r.ok) {
        const item = items.find((i) => i.id === p.id);
        if (item) item.codigo = r.codigo;
        dibujar();
        avisar(`Código ${r.codigo} guardado en “${p.nombre}”.`);
      } else avisar(r.mensaje);
    }
  }
  sugerencias.addEventListener("click", (e) => {
    const b = e.target.closest("[data-i]");
    if (b) elegir(Number(b.dataset.i));
  });

  // ── Cobro ─────────────────────────────────────────────────
  function actualizarVuelto() {
    const efectivo = medio() === "efectivo";
    $("#cjEfectivo").hidden = !efectivo;
    const { total } = calcular();
    const paga = pagaCon.value === "" ? total : Number(pagaCon.value);
    const vuelto = paga - total;
    const salida = $("#cjVuelto");
    salida.textContent = vuelto >= 0 ? plata(vuelto) : `faltan ${plata(-vuelto)}`;
    salida.classList.toggle("cj-neg", vuelto < 0);
  }
  $$("input[name=medioPago]").forEach((r) => r.addEventListener("change", () => (actualizarVuelto(), entrada.focus())));
  pagaCon.addEventListener("input", actualizarVuelto);
  pagaCon.addEventListener("keydown", (e) => {
    if (e.key === "Enter") (e.preventDefault(), cobrar());
  });
  $("#cjBilletes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-paga]");
    if (!b) return;
    pagaCon.value = b.dataset.paga === "justo" ? "" : Number(pagaCon.value || 0) + Number(b.dataset.paga);
    actualizarVuelto();
  });

  let cobrando = false;
  async function cobrar() {
    if (!items.length || cobrando) return;
    const { total } = calcular();
    if (medio() === "efectivo" && pagaCon.value !== "" && Number(pagaCon.value) < total) {
      avisar("El efectivo que entrega el cliente no alcanza.");
      return pagaCon.focus();
    }
    cobrando = true;
    btnCobrar.disabled = true;
    btnCobrar.classList.add("cargando");
    try {
      const r = await pedir("/caja/venta", {
        items: items.map((i) => ({ id: i.id, cantidad: i.cantidad })),
        medioPago: medio(),
        pagaCon: medio() === "efectivo" && pagaCon.value !== "" ? Number(pagaCon.value) : null,
      });
      if (!r.ok) return avisar(r.mensaje);
      items = [];
      pagaCon.value = "";
      dibujar();
      const d = $("#cjDialogoOk");
      $("#cjOkNumero").textContent = `#${r.ventaId}`;
      $("#cjOkTotal").textContent = plata(r.total);
      const v = $("#cjOkVuelto");
      v.hidden = !r.vuelto;
      v.querySelector("b").textContent = plata(r.vuelto);
      $("#cjOkTicket").href = `/caja/ventas/${r.ventaId}/ticket?imprimir=1`;
      d.showModal();
      $("#cjOkSeguir").focus();
    } catch (error) {
      if (error.message !== "sesión") avisar("No se pudo cobrar. Revisá la conexión y probá de nuevo.");
    } finally {
      cobrando = false;
      btnCobrar.classList.remove("cargando");
      btnCobrar.disabled = !items.length;
    }
  }
  btnCobrar.addEventListener("click", cobrar);
  // Después de cobrar se recarga para ver la caja al día
  $("#cjOkSeguir").addEventListener("click", () => location.reload());
  $("#cjDialogoOk").addEventListener("close", () => location.reload());

  btnVaciar.addEventListener("click", () => {
    if (!items.length || !confirm("¿Cancelar la venta en curso?")) return;
    items = [];
    pagaCon.value = "";
    dibujar();
    entrada.focus();
  });

  // ── Ingresos y retiros ────────────────────────────────────
  const dlgMov = $("#cjDialogoMov");
  $$("[data-mov]").forEach((b) =>
    b.addEventListener("click", () => {
      const tipo = b.dataset.mov;
      $("#cjMovTipo").value = tipo;
      $("#cjMovTitulo").textContent = tipo === "retiro" ? "Retiro de efectivo" : "Ingreso de efectivo";
      dlgMov.querySelector("form").reset();
      $("#cjMovTipo").value = tipo;
      dlgMov.showModal();
      dlgMov.querySelector("input[name=monto]").focus();
    })
  );
  $$("[data-cerrar-dialogo]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));

  // ── Teclado ───────────────────────────────────────────────
  document.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]")) return;
    if (e.key === "F2") {
      e.preventDefault();
      return cobrar();
    }
    if (e.key === "Escape") {
      entrada.value = "";
      entrada.placeholder = "Escaneá el producto o escribí su nombre / número";
      cerrarSugerencias();
      return entrada.focus();
    }
    // Si el foco quedó en otro lado y llega una tecla (el lector), va al buscador
    const activo = document.activeElement;
    const escribible = activo && (activo.matches("input, textarea, select") || activo.isContentEditable);
    if (!escribible && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      entrada.focus();
      entrada.value += e.key;
      entrada.dispatchEvent(new Event("input"));
    }
  });

  // Aviso flotante
  let reloj;
  function avisar(texto) {
    let el = $("#cjToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "cjToast";
      el.className = "cj-toast";
      el.setAttribute("role", "status");
      document.body.append(el);
    }
    el.textContent = texto;
    el.classList.add("visible");
    clearTimeout(reloj);
    reloj = setTimeout(() => el.classList.remove("visible"), 4000);
  }

  dibujar();
  entrada.focus();
})();
