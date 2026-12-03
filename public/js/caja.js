// Caja del local, estilo sistema clásico.
//   Vender: lista de artículos paginada (sin ruedita), lector/buscador, carrito y cobro.
//   Caja:   ventas del turno (ver, editar forma de pago, anular), entradas/salidas y estadísticas.
// Los precios que se ven acá son orientativos: el servidor recalcula todo al cobrar.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const redondo = (n) => Math.round(Number(n || 0) * 100) / 100;
  // $1.500 · $1.500,50 (si tiene centavos, siempre con dos decimales)
  const plata = (n) => {
    const v = redondo(n);
    return "$" + v.toLocaleString("es-AR", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
  };
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

  async function pedir(url, { metodo = "GET", datos } = {}) {
    try {
      const r = await fetch(url, {
        method: metodo,
        headers: { Accept: "application/json", ...(datos ? { "Content-Type": "application/json" } : {}) },
        body: datos ? JSON.stringify(datos) : undefined,
      });
      const json = await r.json().catch(() => ({}));
      if (r.redirected && !json.ok) return { ok: false, mensaje: "Se cerró la sesión. Volvé a entrar." };
      return { ok: r.ok && json.ok !== false, status: r.status, ...json };
    } catch {
      return { ok: false, mensaje: "No hay conexión con el sistema. Probá de nuevo." };
    }
  }

  // subtotal → descuento → recargo → total (igual que el servidor)
  function importes(subtotal, descPct, recPct) {
    const descuento = redondo((subtotal * descPct) / 100);
    const base = redondo(subtotal - descuento);
    const recargo = redondo((base * recPct) / 100);
    return { descuento, base, recargo, total: redondo(base + recargo) };
  }

  const datosJSON = (id) => {
    try {
      return JSON.parse($(id)?.textContent || "null");
    } catch {
      return null;
    }
  };
  const TARJETAS = datosJSON("#posTarjetas") || [];

  // ── Comunes: avisos, ventanas, confirmaciones ──────────────
  const flash = $("[data-flash]");
  if (flash) setTimeout(() => flash.remove(), 7000);

  document.addEventListener("click", (e) => {
    const cerrar = e.target.closest("[data-cerrar]");
    if (cerrar) cerrar.closest("dialog")?.close();
    if (e.target.closest("[data-imprimir]")) window.print();
  });
  // Tocar afuera de la ventana la cierra (salvo el cobro, para no perderlo sin querer)
  $$("dialog.pos-modal").forEach((d) =>
    d.addEventListener("click", (e) => {
      if (e.target === d && d.id !== "posCobro" && d.id !== "posEditarModal") d.close();
    })
  );
  const hayVentanaAbierta = () => $$("dialog[open]").length > 0;

  // Botones que abren una ventana (ver cuotas, anotar deuda o pago)
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-abrir]");
    if (!b) return;
    const d = $(b.dataset.abrir);
    if (!d) return;
    if (b.dataset.tipoCc) {
      $("form", d)?.reset();
      const radio = $(`input[name="tipo"][value="${b.dataset.tipoCc}"]`, d);
      if (radio) radio.checked = true;
    }
    d.showModal();
    $("input:not([type=hidden]):not([type=radio])", d)?.focus();
  });

  // Clientes y proveedores: agregar (data-ficha vacío) o editar (data-ficha con los datos)
  const ficha = $("#posFicha");
  if (ficha) {
    const form = $("form", ficha);
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ficha]");
      if (!b) return;
      const datos = b.dataset.ficha ? JSON.parse(b.dataset.ficha) : null;
      form.reset();
      $$("input:not([type=hidden]), textarea", form).forEach((i) => (i.value = datos ? datos[i.name] ?? "" : ""));
      form.action = ficha.dataset.base + (datos ? "/" + datos.id : "");
      $("#posFichaTitulo").textContent = (datos ? "Editar " : "Agregar ") + ficha.dataset.nombre + (datos ? " #" + datos.id : "");
      ficha.showModal();
      $('[name="nombre"]', form).focus();
    });
  }

  // Confirmación propia (más grande y clara que la del navegador). Enter = Sí, Esc = No.
  function confirmar(texto, { si = "Sí", no = "No" } = {}) {
    const d = $("#posConfirmar");
    if (!d) return Promise.resolve(window.confirm(texto));
    $("#posConfirmarTexto").textContent = texto;
    $('[data-respuesta="si"]', d).textContent = si;
    $('[data-respuesta="no"]', d).textContent = no;
    d.returnValue = "";
    d.showModal();
    $("#posConfirmarSi").focus();
    return new Promise((resolver) => d.addEventListener("close", () => resolver(d.returnValue === "si"), { once: true }));
  }
  $$("#posConfirmar [data-respuesta]").forEach((b) => b.addEventListener("click", () => $("#posConfirmar").close(b.dataset.respuesta)));

  // Formularios que piden confirmación (anular, cerrar caja)
  document.addEventListener("submit", async (e) => {
    const form = e.target;
    const texto = form.dataset.confirmar || e.submitter?.dataset.confirmar;
    if (!texto || form.dataset.confirmado) return;
    e.preventDefault();
    if (await confirmar(texto)) {
      form.dataset.confirmado = "1";
      form.submit();
    }
  });

  // Tarjeta y cuotas en dos selectores. base: importe sobre el que se calcula el recargo
  function llenarTarjetas(selTarjeta, selCuotas, { tarjeta = null, cuotas = null } = {}) {
    selTarjeta.innerHTML = TARJETAS.map((t) => `<option value="${t.id}">${esc(t.nombre)}</option>`).join("");
    const elegida = TARJETAS.find((t) => t.nombre === tarjeta);
    if (elegida) selTarjeta.value = String(elegida.id);
    selCuotas.dataset.inicial = cuotas || "";
  }
  function llenarCuotas(selTarjeta, selCuotas, base) {
    const t = TARJETAS.find((x) => String(x.id) === selTarjeta.value);
    const antes = selCuotas.value || selCuotas.dataset.inicial || "";
    selCuotas.dataset.inicial = "";
    selCuotas.innerHTML = (t?.cuotas || [])
      .map((c) => {
        const total = redondo(base * (1 + c.recargo / 100));
        const texto = `${plural(c.cuotas, "cuota", "cuotas")} de ${plata(total / c.cuotas)}` + (c.recargo ? ` · +${c.recargo}% (total ${plata(total)})` : " · sin recargo");
        return `<option value="${c.cuotas}">${texto}</option>`;
      })
      .join("");
    if (antes && $(`option[value="${antes}"]`, selCuotas)) selCuotas.value = antes;
  }
  const recargoElegido = (selTarjeta, selCuotas) => {
    const t = TARJETAS.find((x) => String(x.id) === selTarjeta.value);
    const c = t?.cuotas.find((x) => String(x.cuotas) === selCuotas.value);
    return c ? { tarjetaId: t.id, tarjeta: t.nombre, cuotas: c.cuotas, recargo: c.recargo } : null;
  };

  // Cantidad de filas que entran en una tabla sin hacer scroll
  function filasQueEntran(env, minimo = 3) {
    const alto = env.clientHeight - ($("thead", env)?.offsetHeight || 42);
    const fila = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--pos-fila")) || 62;
    return Math.max(minimo, Math.floor(alto / fila));
  }
  const esPantallaChica = () => window.matchMedia("(max-width: 1000px)").matches;

  // ── Cerrar caja: diferencia en vivo ────────────────────────
  const formCerrar = $("#posCerrarForm");
  if (formCerrar) {
    const esperado = Number(formCerrar.dataset.esperado) || 0;
    const contado = $("#posContado");
    const aviso = $("#posDiferencia");
    contado.addEventListener("input", () => {
      if (contado.value === "") return (aviso.hidden = true);
      const d = redondo(Number(contado.value) - esperado);
      aviso.hidden = false;
      aviso.classList.toggle("mal", d !== 0);
      aviso.textContent = d === 0 ? "Justo: no hay diferencia" : d > 0 ? `Sobran ${plata(d)}` : `Faltan ${plata(-d)}`;
    });
  }

  // ═══════════ VENDER ═══════════
  const vender = $("#posVender");
  if (vender) iniciarVender();

  function iniciarVender() {
    const CLAVE = "magictecno-caja-v2";
    const MODOS = { venta: "Precio de venta", credito: "Precio crédito", mayor: "Por mayor" };
    const mayoristaDesde = Number(vender.dataset.mayoristaDesde) || 3;
    const buscar = $("#posBuscar");
    const tbody = $("#posArticulos");
    const env = $("#posTablaEnv");

    // Venta en curso (sobrevive a recargar la página)
    let estado = { modo: "venta", items: [] };
    try {
      const guardado = JSON.parse(sessionStorage.getItem(CLAVE) || "null");
      if (guardado && Array.isArray(guardado.items)) estado = { modo: MODOS[guardado.modo] ? guardado.modo : "venta", items: guardado.items };
    } catch {}
    const guardar = () => {
      try {
        sessionStorage.setItem(CLAVE, JSON.stringify(estado));
      } catch {}
    };
    const precioDe = (p) => (p.generico ? p.precio : estado.modo === "mayor" ? p.precioMayor : p.precio);
    const unidades = () => estado.items.reduce((a, i) => a + i.cantidad, 0);
    const subtotal = () => redondo(estado.items.reduce((a, i) => a + precioDe(i) * i.cantidad, 0));
    $(`input[name="posModo"][value="${estado.modo}"]`).checked = true;

    const enfocarBuscador = () => {
      if (!hayVentanaAbierta()) buscar.focus();
    };

    // ── Lista de artículos ──
    const lista = { q: "", pagina: 1, paginas: 1, total: 0, items: [], pedido: 0 };
    let asignando = null; // código a vincular con un producto

    async function cargar() {
      const pedido = ++lista.pedido;
      const porPagina = esPantallaChica() ? 8 : filasQueEntran(env);
      const r = await pedir(`/caja/articulos?q=${encodeURIComponent(lista.q)}&pagina=${lista.pagina}&porPagina=${porPagina}`);
      if (pedido !== lista.pedido) return; // llegó una respuesta vieja
      if (!r.ok) return mostrarInfo(r.mensaje || "No se pudo cargar la lista");
      Object.assign(lista, { items: r.items, pagina: r.pagina, paginas: r.paginas, total: r.total });
      dibujarLista();
    }
    function mostrarInfo(texto) {
      $("#posPagInfo").textContent = texto;
    }
    function dibujarLista() {
      tbody.innerHTML = lista.items
        .map((p, i) => {
          const precio = estado.modo === "mayor" ? p.precioMayor : p.precio;
          const boton = asignando
            ? `<button type="button" class="pos-btn pos-btn--accion" data-fila="${i}">Asignar</button>`
            : `<button type="button" class="pos-btn pos-agregar" data-fila="${i}" aria-label="Agregar ${esc(p.nombre)}">+</button>`;
          return `<tr>
            <td class="pos-col-acc">${boton}</td>
            <td><span class="pos-desc"><b>${esc(p.nombre)}</b><small>${esc(p.codigo || "#" + p.id)}</small></span></td>
            <td class="num ${p.stock <= 0 ? "pos-stock-0" : ""}">${p.stock}</td>
            <td class="num pos-precio">${estado.modo === "mayor" && p.precioMayor < p.precio ? `<s>${plata(p.precio)}</s>` : ""}${plata(precio)}</td>
          </tr>`;
        })
        .join("");
      $("#posArtVacio").hidden = lista.items.length > 0;
      mostrarInfo(lista.total ? `Página ${lista.pagina} de ${lista.paginas} · ${plural(lista.total, "artículo", "artículos")}` : "Sin resultados");
      $("#posAnterior").disabled = lista.pagina <= 1;
      $("#posSiguiente").disabled = lista.pagina >= lista.paginas;
    }
    const irAPagina = (p) => {
      if (p < 1 || p > lista.paginas) return;
      lista.pagina = p;
      cargar();
    };
    $("#posAnterior").addEventListener("click", () => irAPagina(lista.pagina - 1));
    $("#posSiguiente").addEventListener("click", () => irAPagina(lista.pagina + 1));
    tbody.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-fila]");
      if (!b) return;
      const p = lista.items[Number(b.dataset.fila)];
      if (!p) return;
      if (asignando) return asignarCodigo(p);
      // "3*mouse" + elegir de la lista: agrega 3
      const mult = buscar.value.trim().match(/^(\d{1,3})\s*[*xX]\s*/);
      agregar(p, mult ? Math.max(1, Number(mult[1])) : 1);
      if (mult) buscar.value = buscar.value.trim().slice(mult[0].length);
      b.closest("tr").classList.add("pos-recien");
    });
    // Flechas: moverse entre los botones + de la lista
    tbody.addEventListener("keydown", (e) => {
      if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
      const botones = $$("[data-fila]", tbody);
      const i = botones.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      if (e.key === "ArrowUp" && i === 0) return buscar.focus();
      botones[Math.min(botones.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))].focus();
    });

    // Lo que se escribe filtra la lista (al toque, sin apretar nada)
    let espera;
    buscar.addEventListener("input", () => {
      clearTimeout(espera);
      espera = setTimeout(() => {
        const q = buscar.value.trim().replace(/^\d{1,3}\s*[*xX]\s*/, "");
        if (q === lista.q) return;
        lista.q = q;
        lista.pagina = 1;
        cargar();
      }, 220);
    });
    buscar.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        $("[data-fila]", tbody)?.focus();
      }
    });

    // Enter: código de barras / número → se muestra el producto con el botón Agregar
    $("#posBuscarForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      clearTimeout(espera);
      const texto = buscar.value.trim();
      if (!texto) return;
      let cantidad = 1;
      let codigo = texto;
      const m = texto.match(/^(\d{1,3})\s*[*xX]\s*(.+)$/);
      if (m) {
        cantidad = Math.max(1, Number(m[1]));
        codigo = m[2].trim();
      }
      const r = await pedir(`/caja/buscar?q=${encodeURIComponent(codigo)}`);
      if (!r.ok) return mostrarInfo(r.mensaje || "No se pudo buscar");
      if (r.exacto) return mostrarEncontrado(r.exacto, cantidad);
      if (r.resultados?.length === 1) return mostrarEncontrado(r.resultados[0], cantidad);
      if (!r.resultados?.length && /^[0-9A-Za-z\-.]{6,40}$/.test(codigo) && /\d/.test(codigo)) return modoAsignar(codigo);
      lista.q = codigo;
      lista.pagina = 1;
      await cargar();
      $("[data-fila]", tbody)?.focus();
    });
    $("#posLimpiar").addEventListener("click", limpiarBusqueda);
    function limpiarBusqueda() {
      buscar.value = "";
      ocultarEncontrado();
      salirDeAsignar();
      if (lista.q) {
        lista.q = "";
        lista.pagina = 1;
        cargar();
      }
      buscar.focus();
    }

    // ── Producto escaneado ──
    let encontrado = null;
    const encCant = $("#posEncCant");
    function mostrarEncontrado(p, cantidad = 1) {
      salirDeAsignar();
      encontrado = p;
      const precio = estado.modo === "mayor" ? p.precioMayor : p.precio;
      $("#posEncNombre").textContent = p.nombre;
      $("#posEncCodigo").textContent = p.codigo || "#" + p.id;
      $("#posEncStock").textContent = p.stock;
      $("#posEncStock").className = p.stock <= 0 ? "pos-stock-0" : "";
      $("#posEncPrecio").textContent = plata(precio) + (estado.modo === "mayor" ? " (por mayor)" : "");
      const foto = $("#posEncFoto");
      foto.src = p.imagen || "/img/sin-foto.svg";
      encCant.value = cantidad;
      $("#posEncontrado").hidden = false;
      $("#posOk").hidden = true;
      $("#posEncAgregar").focus();
    }
    function ocultarEncontrado() {
      encontrado = null;
      $("#posEncontrado").hidden = true;
    }
    const cantEncontrado = () => Math.min(999, Math.max(1, Math.floor(Number(encCant.value)) || 1));
    $$("[data-enc]").forEach((b) =>
      b.addEventListener("click", () => {
        encCant.value = Math.min(999, Math.max(1, cantEncontrado() + (b.dataset.enc === "mas" ? 1 : -1)));
      })
    );
    function agregarEncontrado() {
      if (!encontrado) return;
      agregar(encontrado, cantEncontrado());
      ocultarEncontrado();
      buscar.value = "";
      if (lista.q) {
        lista.q = "";
        lista.pagina = 1;
        cargar();
      }
      buscar.focus();
    }
    $("#posEncAgregar").addEventListener("click", agregarEncontrado);
    encCant.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        agregarEncontrado();
      }
    });
    $("#posEncCancelar").addEventListener("click", () => {
      ocultarEncontrado();
      buscar.select();
      buscar.focus();
    });

    // ── Código que no está cargado: asignarlo a un producto ──
    function modoAsignar(codigo) {
      ocultarEncontrado();
      asignando = codigo;
      $("#posNoCodigoTxt").textContent = codigo;
      $("#posNoCodigo").hidden = false;
      buscar.value = "";
      buscar.placeholder = "Escribí el nombre del producto para asignarle el código";
      lista.q = "";
      lista.pagina = 1;
      cargar();
      buscar.focus();
    }
    function salirDeAsignar() {
      if (!asignando) return;
      asignando = null;
      $("#posNoCodigo").hidden = true;
      buscar.placeholder = "Escribí o escaneá el código y apretá Enter";
      dibujarLista();
    }
    $("#posNoCodigoCancelar").addEventListener("click", () => {
      salirDeAsignar();
      buscar.focus();
    });
    async function asignarCodigo(p) {
      const codigo = asignando;
      if (!(await confirmar(`¿Guardar el código ${codigo} en “${p.nombre}”? La próxima vez que lo escanees aparece solo.`))) return;
      const r = await pedir("/caja/codigo", { metodo: "POST", datos: { productoId: p.id, codigo } });
      if (!r.ok) return confirmar(r.mensaje || "No se pudo guardar el código", { si: "Entendido", no: "Cerrar" });
      salirDeAsignar();
      buscar.value = "";
      mostrarEncontrado({ ...p, codigo }, 1);
    }

    // ── Carrito ──
    function agregar(p, cantidad) {
      const k = "p" + p.id;
      const item = estado.items.find((i) => i.k === k);
      if (item) item.cantidad = Math.min(999, item.cantidad + cantidad);
      else estado.items.push({ k, id: p.id, nombre: p.nombre, codigo: p.codigo, precio: p.precio, precioMayor: p.precioMayor, stock: p.stock, cantidad: Math.min(999, cantidad) });
      $("#posOk").hidden = true;
      guardar();
      dibujarCarrito(k);
    }
    function dibujarCarrito(resaltar) {
      const ul = $("#posItems");
      ul.innerHTML = estado.items
        .map((i) => {
          const precio = precioDe(i);
          const aviso = !i.generico && i.cantidad > i.stock ? `<p class="pos-item__aviso">En el sistema hay ${i.stock} en stock</p>` : "";
          return `<li class="pos-item" data-k="${i.k}">
            <div class="pos-item__nombre">${esc(i.nombre)}<small>${plata(precio)} c/u${i.generico ? " · genérico" : ""}</small></div>
            <b class="pos-item__sub">${plata(precio * i.cantidad)}</b>
            <div class="pos-item__ctrl">
              <button type="button" class="pos-btn pos-btn--gris" data-menos="${i.k}" aria-label="Una menos de ${esc(i.nombre)}">−</button>
              <span class="pos-cant-n">${i.cantidad}</span>
              <button type="button" class="pos-btn pos-btn--gris" data-mas="${i.k}" aria-label="Una más de ${esc(i.nombre)}">+</button>
              <button type="button" class="pos-btn pos-btn--rojo pos-quitar" data-quitar="${i.k}" aria-label="Quitar ${esc(i.nombre)}">✕ Quitar</button>
            </div>${aviso}
          </li>`;
        })
        .join("");
      const u = unidades();
      const vacio = !estado.items.length;
      $("#posCarritoVacio").hidden = !vacio;
      $("#posUnidades").textContent = plural(u, "unidad", "unidades");
      $("#posTotal").textContent = plata(subtotal());
      $("#posModoTxt").textContent = MODOS[estado.modo];
      $("#posCobrar").disabled = vacio;
      $("#posVaciar").disabled = vacio;
      // Sugerencia: con 3 o más unidades se puede cobrar por mayor (lo decide el cajero)
      const sug = $("#posSugMayor");
      const conMayor = redondo(estado.items.reduce((a, i) => a + (i.generico ? i.precio : i.precioMayor) * i.cantidad, 0));
      sug.hidden = estado.modo === "mayor" || u < mayoristaDesde || conMayor >= subtotal();
      if (!sug.hidden) sug.textContent = `Lleva ${u} unidades: tocá acá para cobrar por mayor (${plata(conMayor)}, ahorra ${plata(subtotal() - conMayor)})`;
      if (resaltar) $(`[data-k="${resaltar}"]`, ul)?.scrollIntoView({ block: "nearest" });
    }
    $("#posItems").addEventListener("click", async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const k = b.dataset.mas || b.dataset.menos || b.dataset.quitar;
      const item = estado.items.find((i) => i.k === k);
      if (!item) return;
      if (b.dataset.mas) item.cantidad = Math.min(999, item.cantidad + 1);
      else if (b.dataset.menos && item.cantidad > 1) item.cantidad -= 1;
      else {
        if (!(await confirmar(`¿Sacar “${item.nombre}” del carrito?`, { si: "Sí, sacar", no: "No" }))) return;
        estado.items = estado.items.filter((i) => i !== item);
      }
      guardar();
      dibujarCarrito();
      if (!b.isConnected) enfocarBuscador();
    });
    $("#posVaciar").addEventListener("click", async () => {
      if (!estado.items.length || !(await confirmar("¿Vaciar el carrito? Se sacan todos los artículos.", { si: "Sí, vaciar", no: "No" }))) return;
      estado.items = [];
      guardar();
      dibujarCarrito();
      enfocarBuscador();
    });
    $("#posSugMayor").addEventListener("click", () => cambiarModo("mayor"));

    // ── Lista de precios ──
    function cambiarModo(modo) {
      estado.modo = modo;
      $(`input[name="posModo"][value="${modo}"]`).checked = true;
      guardar();
      dibujarCarrito();
      dibujarLista();
      if (encontrado) mostrarEncontrado(encontrado, cantEncontrado());
    }
    $$('input[name="posModo"]').forEach((r) => r.addEventListener("change", () => cambiarModo(r.value)));

    // ── Artículo genérico ──
    const genModal = $("#posGenericoModal");
    $("#posGenerico").addEventListener("click", () => {
      $("#posGenericoForm").reset();
      $("#posGenCant").value = 1;
      genModal.showModal();
      $("#posGenNombre").focus();
    });
    $("#posGenericoForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const nombre = $("#posGenNombre").value.trim().replace(/\s+/g, " ");
      const cantidad = Math.min(999, Math.max(1, Math.floor(Number($("#posGenCant").value)) || 1));
      const precio = redondo($("#posGenPrecio").value);
      if (nombre.length < 2 || !(precio > 0)) return;
      estado.items.push({ k: "g" + Date.now(), generico: true, nombre, precio, precioMayor: precio, stock: null, cantidad });
      guardar();
      dibujarCarrito();
      genModal.close();
    });

    // ── Cobro ──
    const cobro = $("#posCobro");
    const medioActual = () => $('input[name="posMedio"]:checked', cobro)?.value || "efectivo";
    const descuentoPct = () => Math.min(100, Math.max(0, redondo($("#posDescuento").value)));
    let cobrando = false;
    function abrirCobro() {
      if (!estado.items.length || hayVentanaAbierta()) return;
      $(`input[name="posMedio"][value="${estado.modo === "credito" ? "credito" : "efectivo"}"]`, cobro).checked = true;
      $('input[name="posComprobante"][value="recibo"]', cobro).checked = true;
      $("#posDescuento").value = 0;
      $("#posPagaCon").value = "";
      $("#posCobroError").hidden = true;
      if (TARJETAS.length) llenarTarjetas($("#posTarjeta"), $("#posCuotas"));
      actualizarCobro();
      cobro.showModal();
      (medioActual() === "efectivo" ? $("#posPagaCon") : $("#posConfirmarVenta")).focus();
    }
    function cuentaCobro() {
      const medio = medioActual();
      const sub = subtotal();
      const pct = descuentoPct();
      const base = importes(sub, pct, 0).base;
      if (medio === "credito" && TARJETAS.length) llenarCuotas($("#posTarjeta"), $("#posCuotas"), base);
      const tarjeta = medio === "credito" ? recargoElegido($("#posTarjeta"), $("#posCuotas")) : null;
      return { medio, sub, pct, tarjeta, ...importes(sub, pct, tarjeta?.recargo || 0) };
    }
    function actualizarCobro() {
      const c = cuentaCobro();
      $("#posCredito").hidden = c.medio !== "credito" || !TARJETAS.length;
      if ($("#posSinTarjetas")) $("#posSinTarjetas").hidden = c.medio !== "credito";
      $("#posEfectivo").hidden = c.medio !== "efectivo";
      $("#posCobroEtiqueta").textContent = `${plural(unidades(), "artículo", "artículos")} - ${plata(c.total)}`;
      $("#posCSub").textContent = plata(c.sub);
      $("#posCDescFila").hidden = !c.descuento;
      $("#posCDesc").textContent = `−${plata(c.descuento)} (${c.pct}%)`;
      $("#posCRecFila").hidden = !c.recargo;
      $("#posCRec").textContent = "+" + plata(c.recargo);
      $("#posCRecTxt").textContent = c.tarjeta ? `${c.tarjeta.tarjeta} ${plural(c.tarjeta.cuotas, "cuota", "cuotas")} (+${c.tarjeta.recargo}%)` : "";
      $("#posCTotal").textContent = plata(c.total);
      const paga = $("#posPagaCon").value === "" ? c.total : redondo($("#posPagaCon").value);
      const vuelto = $("#posVuelto");
      vuelto.parentElement.classList.toggle("falta", paga < c.total);
      vuelto.previousElementSibling.textContent = paga < c.total ? "Falta" : "Vuelto";
      vuelto.textContent = plata(Math.abs(paga - c.total));
      return c;
    }
    $$('input[name="posMedio"]', cobro).forEach((r) =>
      r.addEventListener("change", () => {
        actualizarCobro();
        if (r.value === "efectivo") $("#posPagaCon").focus();
      })
    );
    ["#posTarjeta", "#posCuotas"].forEach((s) => $(s).addEventListener("change", actualizarCobro));
    ["#posPagaCon", "#posDescuento"].forEach((s) => {
      $(s).addEventListener("input", actualizarCobro);
      $(s).addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          confirmarVenta();
        }
      });
    });
    $("#posCobrar").addEventListener("click", abrirCobro);
    $("#posConfirmarVenta").addEventListener("click", confirmarVenta);

    async function confirmarVenta() {
      if (cobrando) return;
      const c = actualizarCobro();
      const error = $("#posCobroError");
      const mostrarError = (t) => {
        error.textContent = t;
        error.hidden = false;
      };
      if (c.medio === "credito" && !c.tarjeta) return mostrarError("Elegí la tarjeta y las cuotas.");
      const pagaCon = c.medio === "efectivo" && $("#posPagaCon").value !== "" ? redondo($("#posPagaCon").value) : null;
      if (pagaCon !== null && pagaCon < c.total) return mostrarError(`Con ${plata(pagaCon)} no alcanza: faltan ${plata(c.total - pagaCon)}.`);
      cobrando = true;
      const boton = $("#posConfirmarVenta");
      boton.disabled = true;
      error.hidden = true;
      const r = await pedir("/caja/venta", {
        metodo: "POST",
        datos: {
          items: estado.items.map((i) => (i.generico ? { generico: true, nombre: i.nombre, precio: i.precio, cantidad: i.cantidad } : { id: i.id, cantidad: i.cantidad })),
          medioPago: c.medio,
          pagaCon,
          porMayor: estado.modo === "mayor",
          descuentoPct: c.pct,
          tarjetaId: c.tarjeta?.tarjetaId || null,
          cuotas: c.tarjeta?.cuotas || null,
          comprobante: $('input[name="posComprobante"]:checked', cobro).value,
        },
      });
      cobrando = false;
      boton.disabled = false;
      if (!r.ok) return mostrarError(r.mensaje || "No se pudo registrar la venta. Probá de nuevo.");
      cobro.close();
      estado = { modo: "venta", items: [] };
      $('input[name="posModo"][value="venta"]').checked = true;
      guardar();
      dibujarCarrito();
      const ok = $("#posOk");
      ok.innerHTML = `<span>✓ Venta N° ${r.ventaId} registrada · ${plata(r.total)}${r.vuelto ? ` · Vuelto <u>${plata(r.vuelto)}</u>` : ""}</span>
        <a href="/caja/ventas/${r.ventaId}/ticket?imprimir=1" target="_blank" rel="noopener" class="pos-btn pos-btn--gris">Imprimir ticket</a>`;
      ok.hidden = false;
      clearTimeout(ok._t);
      ok._t = setTimeout(() => (ok.hidden = true), 15000);
      limpiarBusqueda();
      cargar(); // el stock cambió
    }

    // ── Cámara (celular o webcam) ──
    const camModal = $("#posCamaraModal");
    const video = $("#posVideo");
    const camEstado = (t) => ($("#posCamEstado").textContent = t);
    let camara = null; // { parar }
    $("#posCamara").addEventListener("click", abrirCamara);
    camModal.addEventListener("close", () => {
      camara?.parar();
      camara = null;
      enfocarBuscador();
    });
    async function abrirCamara() {
      camModal.showModal();
      camEstado("Abriendo la cámara…");
      if (!navigator.mediaDevices?.getUserMedia) return camEstado("Este navegador no deja usar la cámara (hace falta entrar por https).");
      const leido = (codigo) => {
        if (!camara) return;
        navigator.vibrate?.(80);
        camModal.close();
        buscar.value = codigo;
        $("#posBuscarForm").requestSubmit();
      };
      try {
        if ("BarcodeDetector" in window) {
          const formatos = await BarcodeDetector.getSupportedFormats();
          const detector = new BarcodeDetector({ formats: formatos });
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
          video.srcObject = stream;
          await video.play();
          let activo = true;
          camara = { parar: () => ((activo = false), stream.getTracks().forEach((t) => t.stop())) };
          camEstado("Apuntá al código de barras del producto.");
          const mirar = async () => {
            if (!activo) return;
            try {
              const [hallado] = await detector.detect(video);
              if (hallado?.rawValue) return leido(hallado.rawValue);
            } catch {}
            setTimeout(mirar, 150);
          };
          mirar();
        } else {
          if (!window.ZXing) {
            await new Promise((ok, mal) => {
              const s = document.createElement("script");
              s.src = "/caja/zxing.js";
              s.onload = ok;
              s.onerror = mal;
              document.head.appendChild(s);
            });
          }
          const lector = new window.ZXing.BrowserMultiFormatReader();
          camara = { parar: () => lector.reset() };
          camEstado("Apuntá al código de barras del producto.");
          await lector.decodeFromConstraints({ video: { facingMode: "environment" } }, video, (resultado) => {
            if (resultado) leido(resultado.getText());
          });
        }
      } catch (error) {
        camara?.parar();
        camara = null;
        camEstado(
          error?.name === "NotAllowedError"
            ? "No diste permiso para usar la cámara. Habilitalo en el navegador y probá de nuevo."
            : error?.name === "NotFoundError"
              ? "No se encontró ninguna cámara en este equipo."
              : "No se pudo abrir la cámara."
        );
      }
    }

    // ── Teclado: F2 cobra / confirma, Esc limpia, RePág/AvPág cambian de página ──
    document.addEventListener("keydown", (e) => {
      if (e.key === "F2") {
        e.preventDefault();
        if (cobro.open) confirmarVenta();
        else abrirCobro();
      } else if (e.key === "Escape" && !hayVentanaAbierta()) {
        if (encontrado) ocultarEncontrado();
        limpiarBusqueda();
      } else if ((e.key === "PageDown" || e.key === "PageUp") && !hayVentanaAbierta()) {
        e.preventDefault();
        irAPagina(lista.pagina + (e.key === "PageDown" ? 1 : -1));
      }
    });
    $$("dialog").forEach((d) => d.addEventListener("close", () => setTimeout(enfocarBuscador, 0)));

    // Al cambiar el tamaño de la ventana, entran más o menos filas
    let tam;
    window.addEventListener("resize", () => {
      clearTimeout(tam);
      tam = setTimeout(cargar, 250);
    });

    dibujarCarrito();
    cargar();
  }

  // ═══════════ CAJA (ventas del turno) ═══════════
  const tablaVentas = $("#posVentas");
  if (tablaVentas) iniciarCaja();

  function iniciarCaja() {
    const VENTAS = datosJSON("#posVentasDatos") || [];
    const venta = (id) => VENTAS.find((v) => String(v.id) === String(id));
    const hora = (f) => new Date(f).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
    const formaPago = (v) => v.medio + (v.tarjeta ? ` · ${v.tarjeta} ${plural(v.cuotas, "cuota", "cuotas")}` : "");

    // Paginado de la tabla (sin scroll)
    const filas = $$("tr", tablaVentas);
    const env = $("#posVentasEnv");
    let pagina = 1;
    function paginar() {
      const porPagina = esPantallaChica() ? filas.length || 1 : filasQueEntran(env);
      const paginas = Math.max(1, Math.ceil(filas.length / porPagina));
      pagina = Math.min(pagina, paginas);
      filas.forEach((f, i) => (f.hidden = i < (pagina - 1) * porPagina || i >= pagina * porPagina));
      $("#posVentasInfo").textContent = `${plural(VENTAS.length, "venta", "ventas")}${paginas > 1 ? ` · página ${pagina} de ${paginas}` : ""}`;
      $("#posVAnterior").disabled = pagina <= 1;
      $("#posVSiguiente").disabled = pagina >= paginas;
    }
    $("#posVAnterior").addEventListener("click", () => ((pagina -= 1), paginar()));
    $("#posVSiguiente").addEventListener("click", () => ((pagina += 1), paginar()));
    window.addEventListener("resize", paginar);
    paginar();

    // Ver venta
    const verModal = $("#posVerModal");
    function cuentaHTML(v) {
      const filasCuenta = [["Subtotal", plata(v.subtotal)]];
      if (v.descuento) filasCuenta.push([`Descuento (${v.descuentoPct}%)`, "−" + plata(v.descuento)]);
      if (v.recargo) filasCuenta.push([`Recargo ${v.tarjeta || ""} ${v.cuotas ? plural(v.cuotas, "cuota", "cuotas") : ""} (+${v.recargoPct}%)`, "+" + plata(v.recargo)]);
      let html = filasCuenta.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${b}</dd></div>`).join("");
      html += `<div class="pos-cuenta__total"><dt>Total</dt><dd>${plata(v.total)}</dd></div>`;
      if (v.pagaCon !== null && v.medioPago === "efectivo") html += `<div><dt>Pagó con</dt><dd>${plata(v.pagaCon)}</dd></div><div><dt>Vuelto</dt><dd>${plata(v.vuelto)}</dd></div>`;
      return html;
    }
    document.addEventListener("click", (e) => {
      const ver = e.target.closest("[data-ver]");
      if (ver) {
        const v = venta(ver.dataset.ver);
        if (!v) return;
        $("#posVerTitulo").textContent = `Venta N° ${v.id}${v.estado === "anulada" ? " (anulada)" : ""}`;
        $("#posVerEtiqueta").textContent = plata(v.total);
        $("#posVerDatos").textContent = `${hora(v.fecha)} · ${formaPago(v)} · ${v.comprobante === "factura" ? "Factura" : "Recibo"}${v.mayorista ? " · Precio por mayor" : ""}${v.editadaEn ? " · Editada " + hora(v.editadaEn) : ""}`;
        $("#posVerItems").innerHTML = v.items
          .map((i) => `<tr><td>${esc(i.nombre)}${i.generico ? " <small>(genérico)</small>" : ""}</td><td class="num">${i.cantidad}</td><td class="num">${plata(i.precio)}</td><td class="num">${plata(i.subtotal)}</td></tr>`)
          .join("");
        $("#posVerCuenta").innerHTML = cuentaHTML(v);
        $("#posVerTicket").href = `/caja/ventas/${v.id}/ticket?imprimir=1`;
        verModal.showModal();
        $("[data-cerrar]", verModal).focus();
      }
      const editar = e.target.closest("[data-editar]");
      if (editar) abrirEditar(venta(editar.dataset.editar));
      const mov = e.target.closest("[data-mov]");
      if (mov) {
        const d = $("#posMovModal");
        $("form", d).reset();
        $("#posMovTipo").value = mov.dataset.mov;
        $("#posMovTitulo").textContent = mov.dataset.mov === "ingreso" ? "Entrada de efectivo" : "Salida de efectivo";
        d.showModal();
        $('input[name="monto"]', d).focus();
      }
    });
    $("#posVerEstad").addEventListener("click", () => $("#posEstadModal").showModal());

    // Editar forma de pago / comprobante
    const edModal = $("#posEditarModal");
    let editando = null;
    const edMedio = () => $('input[name="posEdMedio"]:checked', edModal)?.value;
    function abrirEditar(v) {
      if (!v) return;
      editando = { ...v, base: redondo(v.total - v.recargo) };
      $("#posEditarTitulo").textContent = `Editar venta N° ${v.id}`;
      $(`input[name="posEdMedio"][value="${v.medioPago}"]`, edModal).checked = true;
      $(`input[name="posEdComprobante"][value="${v.comprobante}"]`, edModal).checked = true;
      $("#posEdPagaCon").value = v.medioPago === "efectivo" && v.pagaCon !== null ? v.pagaCon : "";
      $("#posEditarError").hidden = true;
      if (TARJETAS.length) llenarTarjetas($("#posEdTarjeta"), $("#posEdCuotas"), { tarjeta: v.tarjeta, cuotas: v.cuotas });
      actualizarEditar();
      edModal.showModal();
      $('input[name="posEdMedio"]:checked', edModal).focus();
    }
    function actualizarEditar() {
      if (!editando) return null;
      const medio = edMedio();
      if (medio === "credito" && TARJETAS.length) llenarCuotas($("#posEdTarjeta"), $("#posEdCuotas"), editando.base);
      const tarjeta = medio === "credito" ? recargoElegido($("#posEdTarjeta"), $("#posEdCuotas")) : null;
      const recargo = redondo((editando.base * (tarjeta?.recargo || 0)) / 100);
      const total = redondo(editando.base + recargo);
      $("#posEdCredito").hidden = medio !== "credito" || !TARJETAS.length;
      $("#posEdEfectivo").hidden = medio !== "efectivo";
      $("#posEdRecFila").hidden = !recargo;
      $("#posEdRec").textContent = "+" + plata(recargo);
      $("#posEdRecTxt").textContent = tarjeta ? `${tarjeta.tarjeta} ${plural(tarjeta.cuotas, "cuota", "cuotas")} (+${tarjeta.recargo}%)` : "";
      $("#posEdTotal").textContent = plata(total);
      $("#posEditarEtiqueta").textContent = plata(total);
      const paga = $("#posEdPagaCon").value === "" ? total : redondo($("#posEdPagaCon").value);
      $("#posEdVuelto").textContent = plata(Math.max(0, paga - total));
      return { medio, tarjeta, total };
    }
    $$('input[name="posEdMedio"]', edModal).forEach((r) => r.addEventListener("change", actualizarEditar));
    ["#posEdTarjeta", "#posEdCuotas"].forEach((s) => $(s).addEventListener("change", actualizarEditar));
    $("#posEdPagaCon").addEventListener("input", actualizarEditar);
    $("#posEditarGuardar").addEventListener("click", async () => {
      const c = actualizarEditar();
      const error = $("#posEditarError");
      if (c.medio === "credito" && !c.tarjeta) {
        error.textContent = "Elegí la tarjeta y las cuotas.";
        return (error.hidden = false);
      }
      const r = await pedir(`/caja/ventas/${editando.id}/editar`, {
        metodo: "POST",
        datos: {
          medioPago: c.medio,
          tarjetaId: c.tarjeta?.tarjetaId || null,
          cuotas: c.tarjeta?.cuotas || null,
          pagaCon: c.medio === "efectivo" && $("#posEdPagaCon").value !== "" ? redondo($("#posEdPagaCon").value) : null,
          comprobante: $('input[name="posEdComprobante"]:checked', edModal).value,
        },
      });
      if (!r.ok) {
        error.textContent = r.mensaje || "No se pudo guardar.";
        return (error.hidden = false);
      }
      location.reload();
    });
  }
})();
