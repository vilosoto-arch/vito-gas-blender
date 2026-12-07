// Pantalla de costes. Usa utilidades de la página principal (el, f, esc, aNum, leer, escribir,
// biblioteca, Biblioteca, modelo) y la lógica de costes.js.
(() => {
  const MAX_NODRIZAS = 4;
  const co = {
    centroCalc: "", botCalc: "", vCalc: "3", modoCalc: "carga", llegaCalc: "", cargaCalc: "200",
    centroCmp: "", modoCmp: "carga", modoNodCmp: "", botCmp: "", vCmp: "3", cargaCmp: "200", llegaCmp: "30",
    nodrizas: [{ ref: "", v: "50", p: "200" }],
    ...(leer("gasblender.costesCcr") || {}),
  };
  let reglas = leer("gasblender.reglasInm") || Costes.reglasOriginales();
  // Valores de una versión de prueba anterior (180/130/80): se cambian por los buenos.
  if (JSON.stringify(reglas) === JSON.stringify([{ desde: 180, inm: 3 }, { desde: 130, inm: 2 }, { desde: 80, inm: 1 }])) {
    reglas = Costes.reglasOriginales(); escribir("gasblender.reglasInm", reglas);
  }
  let centros = leer("gasblender.centros") || [];
  // Si alguna botella de la biblioteca tenía precio (versión anterior), se crea «Mi centro» con esos precios.
  if (!leer("gasblender.centros")) {
    const precios = {};
    biblioteca.forEach((b) => { if (Number.isFinite(b.precio)) precios[b.id] = b.precio; });
    if (Object.keys(precios).length) centros = Costes.guardarCentro([], { nombre: "Mi centro", precios }).lista;
  }
  // Antes los precios del O₂ y el He se guardaban en céntimos/litro; ahora en €/litro: se convierten una vez.
  if (!leer("gasblender.centrosEurL")) {
    centros = centros.map((c) => ({ ...c, o2: Number.isFinite(c.o2) ? c.o2 / 100 : c.o2, he: Number.isFinite(c.he) ? c.he / 100 : c.he }));
    if (centros.length) escribir("gasblender.centros", centros);
    escribir("gasblender.centrosEurL", true);
  }
  const eurL = (x) => `${x.toLocaleString("es-ES", { maximumFractionDigits: 4 })} €/L`;
  const guardarCo = () => escribir("gasblender.costesCcr", co);
  const guardarReglas = () => { escribir("gasblender.reglasInm", reglas); if (window.refrescarTrasvases) window.refrescarTrasvases(); };
  // Solo cuentan las filas completas (presión e inmersiones); las que están a medias se ignoran.
  const completas = () => reglas.filter((r) => Number.isFinite(r.desde) && Number.isFinite(r.inm));
  function mensajesReglas() {
    const v = Costes.validarReglas(completas());
    const medias = reglas.filter((r) => !(Number.isFinite(r.desde) && Number.isFinite(r.inm)));
    el("coReglasError").textContent = v.error || "";
    el("coReglasMedias").textContent = medias.length
      ? `⚠ ${medias.length === 1 ? "Hay una fila incompleta" : `Hay ${medias.length} filas incompletas`}: no se tiene${medias.length === 1 ? "" : "n"} en cuenta hasta que la rellenes.`
      : "";
    return v;
  }
  const guardarCentros = () => escribir("gasblender.centros", centros);
  let editandoCentro = null;

  const raiz = el("modCostes");
  const eur = (x) => `${x.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  const num = (t) => (String(t ?? "").trim() === "" ? NaN : aNum(t));
  const pl = (n, uno, varios) => `${n.toLocaleString("es-ES")} ${n === 1 ? uno : varios}`;
  const fila = (a, b, clase = "") => `<div class="fila${clase ? " " + clase : ""}"><span>${a}</span><span>${b}</span></div>`;
  const aviso = (t) => `<p class="sub" style="margin:4px 0;color:var(--warn)">${t}</p>`;

  // ---------- Selectores ----------
  function opcionesCentro(sel) {
    if (!centros.length) return `<option value="">— Añade un centro en «Mis centros» —</option>`;
    return centros.map((c) => `<option value="${c.id}"${c.id === sel ? " selected" : ""}>🏪 ${esc(c.nombre)}</option>`).join("");
  }
  function opcionesBotella(sel, tipos) {
    const grupos = tipos.map((t) => {
      const l = Biblioteca.deTipo(biblioteca, t);
      if (!l.length) return "";
      const et = t === "carga" ? "Botellas de carga" : "Nodrizas";
      return `<optgroup label="${et}">${l.map((b) => `<option value="${b.id}"${b.id === sel ? " selected" : ""}>${esc(b.nombre)} — ${f(b.volumen)} L</option>`).join("")}</optgroup>`;
    }).join("");
    return `<option value="">✎ Manual (escribir volumen)</option>${grupos}`;
  }
  const centroDe = (id) => centros.find((c) => c.id === id) || centros[0] || null;
  const botellaDe = (ref, v) => {
    const b = Biblioteca.buscar(biblioteca, ref);
    return b ? { id: b.id, nombre: b.nombre, v: b.volumen } : { id: "", nombre: "", v: aNum(v) };
  };

  // ---------- Tabla de inmersiones ----------
  // Las filas se muestran de mayor a menor presión, cada una con su tramo: «de 150 a 179 bar → 2».
  const ordenarReglas = () => reglas.sort((a, b) => (Number.isFinite(b.desde) ? b.desde : -1) - (Number.isFinite(a.desde) ? a.desde : -1));
  function pintarReglas() {
    ordenarReglas();
    el("coReglas").innerHTML = reglas.map((r, i) => {
      const arriba = i > 0 && Number.isFinite(reglas[i - 1].desde) && Number.isFinite(r.desde) && reglas[i - 1].desde - 1 > r.desde
        ? reglas[i - 1].desde - 1 : null;
      const campo = `<div class="field fdesde"><input data-regla="${i}" data-k="desde" inputmode="decimal" value="${Number.isFinite(r.desde) ? r.desde : ""}"></div>`;
      const tramo = i === 0 ? `${campo}<span class="omas">bar o más</span>`
        : `<span class="omas">de</span>${campo}<span class="omas">a ${arriba !== null ? f(arriba) : "…"} bar</span>`;
      return `<div class="regla">${tramo}<span class="flecha">→</span>
        <div class="field finm"><input data-regla="${i}" data-k="inm" inputmode="numeric" value="${Number.isFinite(r.inm) ? r.inm : ""}"></div>
        <button class="quitar" data-quitar-regla="${i}" aria-label="Quitar fila"${reglas.length < 2 ? " disabled" : ""}>×</button></div>`;
    }).join("");
    const v = mensajesReglas();
    const ultima = completas().sort((a, b) => b.desde - a.desde).at(-1);
    el("coReglasNada").textContent = ultima ? `Menos de ${f(ultima.desde)} bar → la carga no cuenta.` : "";
    el("coReglasCard").querySelector("summary").textContent = "🤿 Inmersiones por carga" +
      (v.error ? "" : ` (${v.lista.map((r) => `≥${f(r.desde)}→${r.inm}`).join(" · ")})`);
  }

  // ---------- Centros ----------
  function pintarCentros() {
    el("coCentros").innerHTML = centros.length ? centros.map((c) => {
      const n = Object.keys(c.precios).filter((id) => Biblioteca.buscar(biblioteca, id)).length;
      const gases = [c.o2 !== null ? `O₂ ${eurL(c.o2)}` : "", c.he !== null ? `He ${eurL(c.he)}` : ""].filter(Boolean).join(" · ");
      return `<li><div class="nom">${esc(c.nombre)}<small>${pl(n, "botella con precio", "botellas con precio")}${gases ? " · " + gases : ""}</small></div>
        <button data-editar-centro="${c.id}" aria-label="Editar ${esc(c.nombre)}">✎</button>
        <button data-borrar-centro="${c.id}" aria-label="Borrar ${esc(c.nombre)}">×</button></li>`;
    }).join("") : `<li style="color:var(--muted)">Todavía no hay ninguno.</li>`;
    if (!editandoCentro) pintarFormCentro();
  }
  function pintarFormCentro(c = null) {
    const precios = c ? c.precios : {};
    const todas = [...Biblioteca.deTipo(biblioteca, "carga"), ...Biblioteca.deTipo(biblioteca, "nodriza")];
    el("coCentroPrecios").innerHTML = todas.length ? todas.map((b) => `<div class="precio-bot"><span>${esc(b.nombre)} <small style="color:var(--muted)">${f(b.volumen)} L</small></span>
      <div class="field"><input data-precio-bot="${b.id}" inputmode="decimal" value="${Number.isFinite(precios[b.id]) ? String(precios[b.id]).replace(".", ",") : ""}"><span class="unit">€</span></div></div>`).join("")
      : `<p class="sub" style="margin:0 0 8px;font-size:13px">Primero añade tus botellas en ⚙︎ Configuración → «📚 Mis botellas».</p>`;
  }
  function limpiarFormCentro() {
    editandoCentro = null;
    el("coCentroNombre").value = ""; el("coCentroO2").value = ""; el("coCentroHe").value = "";
    el("coCentroTitulo").textContent = "Añadir centro";
    el("coCentroGuardar").textContent = "Añadir centro";
    el("coCentroCancelar").style.display = "none";
    el("coCentroError").textContent = "";
    pintarFormCentro();
  }
  el("coCentroGuardar").addEventListener("click", () => {
    const precios = {};
    el("coCentroPrecios").querySelectorAll("[data-precio-bot]").forEach((i) => { precios[i.dataset.precioBot] = num(i.value); });
    const r = Costes.guardarCentro(centros, { id: editandoCentro, nombre: el("coCentroNombre").value,
                                             o2: num(el("coCentroO2").value), he: num(el("coCentroHe").value), precios });
    if (r.error) { el("coCentroError").textContent = r.error; return; }
    centros = r.lista; guardarCentros();
    if (!centros.some((c) => c.id === co.centroCalc)) co.centroCalc = r.centro.id;
    if (!centros.some((c) => c.id === co.centroCmp)) co.centroCmp = r.centro.id;
    guardarCo();
    limpiarFormCentro(); pintarTodo();
  });
  el("coCentroCancelar").addEventListener("click", limpiarFormCentro);
  el("coCentros").addEventListener("click", (e) => {
    const ed = e.target.dataset.editarCentro, bo = e.target.dataset.borrarCentro;
    if (ed) {
      const c = centros.find((x) => x.id === ed);
      editandoCentro = c.id;
      el("coCentroNombre").value = c.nombre;
      el("coCentroO2").value = c.o2 !== null ? String(c.o2).replace(".", ",") : "";
      el("coCentroHe").value = c.he !== null ? String(c.he).replace(".", ",") : "";
      el("coCentroTitulo").textContent = "Editar centro";
      el("coCentroGuardar").textContent = "Guardar cambios";
      el("coCentroCancelar").style.display = "";
      el("coCentroError").textContent = "";
      pintarFormCentro(c);
      el("coCentroNombre").scrollIntoView({ block: "center" });
    }
    if (bo) {
      const c = centros.find((x) => x.id === bo);
      if (!confirm(`¿Borrar el centro «${c.nombre}»?`)) return;
      centros = Costes.borrarCentro(centros, bo); guardarCentros();
      if (editandoCentro === bo) limpiarFormCentro();
      pintarTodo();
    }
  });

  // ---------- Nodrizas de casa ----------
  function pintarNodrizas() {
    el("coNodrizas").innerHTML = co.nodrizas.map((n, i) => {
      const b = Biblioteca.buscar(biblioteca, n.ref);
      return `<div style="margin-bottom:8px">
        <select class="selbib" data-nod-sel="${i}" aria-label="Nodriza ${i + 1}">${opcionesBotella(n.ref, ["nodriza", "carga"])}</select>
        <div class="nod">
          ${b ? "" : `<label>Volumen<div class="field"><input data-nod="${i}" data-k="v" inputmode="decimal" value="${esc(n.v)}"><span class="unit">L</span></div></label>`}
          <label>Cargada a<div class="field"><input data-nod="${i}" data-k="p" inputmode="decimal" value="${esc(n.p)}"><span class="unit">bar</span></div></label>
          <button class="quitar" data-quitar-nod="${i}" aria-label="Quitar nodriza ${i + 1}"${co.nodrizas.length < 2 ? " disabled" : ""}>×</button>
        </div></div>`;
    }).join("");
    el("coAnadirNodriza").style.display = co.nodrizas.length >= MAX_NODRIZAS ? "none" : "";
  }

  // ---------- Pintar todo ----------
  function pintarCampos() {
    raiz.querySelectorAll("[data-co]").forEach((i) => (i.value = co[i.dataset.co] ?? ""));
    raiz.querySelectorAll('input[name="coCalcModo"]').forEach((r) => (r.checked = r.value === co.modoCalc));
    raiz.querySelectorAll('input[name="coCmpModo"]').forEach((r) => (r.checked = r.value === co.modoCmp));
    raiz.querySelectorAll('input[name="coCmpModoNod"]').forEach((r) => (r.checked = r.value === (co.modoNodCmp || co.modoCmp)));
    el("coCalcCentro").innerHTML = opcionesCentro(co.centroCalc);
    el("coCmpCentro").innerHTML = opcionesCentro(co.centroCmp);
    el("coCalcBotella").innerHTML = opcionesBotella(co.botCalc, ["carga", "nodriza"]);
    el("coCmpBotella").innerHTML = opcionesBotella(co.botCmp, ["carga"]);
    el("coCalcVolLbl").style.display = Biblioteca.buscar(biblioteca, co.botCalc) ? "none" : "";
    el("coCmpVolLbl").style.display = Biblioteca.buscar(biblioteca, co.botCmp) ? "none" : "";
  }
  function pintarTodo() {
    if (co.botCalc && !Biblioteca.buscar(biblioteca, co.botCalc)) co.botCalc = "";
    if (co.botCmp && !Biblioteca.buscar(biblioteca, co.botCmp)) co.botCmp = "";
    co.nodrizas.forEach((n) => { if (n.ref && !Biblioteca.buscar(biblioteca, n.ref)) n.ref = ""; });
    pintarReglas(); pintarCentros(); pintarCampos(); pintarNodrizas(); calcular();
  }

  // ---------- Eventos ----------
  raiz.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.co) co[t.dataset.co] = t.value;
    else if (t.dataset.nod !== undefined) co.nodrizas[t.dataset.nod][t.dataset.k] = t.value;
    else return;
    guardarCo(); calcular();
  });
  raiz.addEventListener("change", (e) => {
    const t = e.target;
    if (t.name === "coCalcModo") co.modoCalc = t.value;
    else if (t.name === "coCmpModo") { if (!co.modoNodCmp) co.modoNodCmp = co.modoCmp; co.modoCmp = t.value; }
    else if (t.name === "coCmpModoNod") co.modoNodCmp = t.value;
    else if (t.id === "coCalcCentro") co.centroCalc = t.value;
    else if (t.id === "coCmpCentro") co.centroCmp = t.value;
    else if (t.id === "coCalcBotella") {
      co.botCalc = t.value;
      const b = Biblioteca.buscar(biblioteca, t.value);
      if (b?.pTrabajo) co.cargaCalc = String(b.pTrabajo);
    } else if (t.id === "coCmpBotella") {
      co.botCmp = t.value;
      const b = Biblioteca.buscar(biblioteca, t.value);
      if (b?.pTrabajo) co.cargaCmp = String(b.pTrabajo);
    } else if (t.dataset.nodSel !== undefined) {
      const n = co.nodrizas[t.dataset.nodSel], b = Biblioteca.buscar(biblioteca, t.value);
      n.ref = t.value;
      if (b) { n.v = String(b.volumen); if (b.pTrabajo) n.p = String(b.pTrabajo); }
      pintarNodrizas();
    } else return;
    guardarCo(); pintarCampos(); calcular();
  });
  raiz.addEventListener("click", (e) => {
    const t = e.target;
    if (t.dataset.quitarNod !== undefined) { co.nodrizas.splice(+t.dataset.quitarNod, 1); guardarCo(); pintarNodrizas(); calcular(); }
  });
  // La tabla de tramos está fuera de la pestaña Costes (se comparte con Trasvases).
  const cardReglas = el("coReglasCard");
  cardReglas.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.regla === undefined) return;
    reglas[t.dataset.regla][t.dataset.k] = num(t.value);
    guardarReglas(); mensajesReglas(); calcular();
  });
  cardReglas.addEventListener("change", (e) => { if (e.target.dataset.regla !== undefined) pintarReglas(); });  // al salir del campo
  cardReglas.addEventListener("click", (e) => {
    const t = e.target;
    if (t.dataset.quitarRegla === undefined) return;
    reglas.splice(+t.dataset.quitarRegla, 1); guardarReglas(); pintarReglas(); calcular();
  });
  el("coAnadirRegla").addEventListener("click", () => {
    const ult = [...reglas].filter((r) => Number.isFinite(r.desde)).sort((a, b) => a.desde - b.desde)[0];
    reglas.push({ desde: ult ? Math.max(10, ult.desde - 30) : 100, inm: NaN });
    guardarReglas(); pintarReglas(); calcular();
  });
  el("coAnadirNodriza").addEventListener("click", () => {
    co.nodrizas.push({ ref: "", v: "50", p: "200" }); guardarCo(); pintarNodrizas(); calcular();
  });

  // ---------- Cálculos ----------
  function calcular() {
    calcularCarga();
    compararCasa();
  }

  function calcularCarga() {
    const caja = el("coCalcRes");
    const botella = botellaDe(co.botCalc, co.vCalc);
    const centro = centroDe(co.centroCalc);
    const pDesde = Number.isFinite(num(co.llegaCalc)) ? num(co.llegaCalc) : 0;
    const r = Costes.costeCarga({ centro, botella, modo: co.modoCalc, pDesde, pHasta: num(co.cargaCalc) });
    if (r.error) { caja.innerHTML = aviso(r.error); return; }
    const partes = [];
    if (r.litros !== null && Number.isFinite(r.litros)) {
      partes.push(fila("Litros de gas", `${f(Math.round(r.litros))} L`));
      if (r.modo !== "carga") partes.push(fila("Precio", eurL(r.eurosLitro)));
    }
    partes.push(fila("Coste de la carga", `<span class="grande">${eur(r.coste)}</span>`));
    const pFinal = num(co.cargaCalc);
    if (Number.isFinite(pFinal) && Costes.validarReglas(completas()).lista) {
      const n = Costes.inmersiones(pFinal, completas());
      if (n > 0) partes.push(fila(`Inmersiones (a ${f(pFinal)} bar)`, `${n} → ${eur(r.coste / n)} cada una`));
    }
    caja.innerHTML = `<div style="margin-top:10px">${partes.join("")}</div>`;
  }

  function compararCasa() {
    const res = el("coResultado");
    const centro = centroDe(co.centroCmp);
    const botella = { ...botellaDe(co.botCmp, co.vCmp), pCarga: num(co.cargaCmp) };
    const nodrizas = co.nodrizas.map((n) => {
      const b = Biblioteca.buscar(biblioteca, n.ref);
      return b ? { id: b.id, nombre: b.nombre, v: b.volumen, p: aNum(n.p) } : { id: "", nombre: "", v: aNum(n.v), p: aNum(n.p) };
    });
    const modoNod = co.modoNodCmp || co.modoCmp;
    const r = Costes.comparar({ centro, botella, modo: co.modoCmp, modoNodrizas: modoNod, pLlega: num(co.llegaCmp), reglas: completas(), modelo, nodrizas });
    if (r.error) { res.innerHTML = `<div class="verdict" style="color:var(--muted)">${r.error}</div>`; return; }

    const p = [];
    const nomBot = botella.nombre ? esc(botella.nombre) : `Botella de ${f(botella.v)} L`;
    p.push(`<p class="resumen">Comparas cargar tu <b>${nomBot}</b> en <b>${centro ? esc(centro.nombre) : "el centro"}</b>
      con llenarla tú en casa trasvasando desde tus nodrizas.</p>`);
    // Cómo se ha calculado cada precio, en palabras.
    const GAS = { o2: "O₂", he: "helio" };
    const comoSeCobra = (modo, litros) => modo === "carga" ? "precio fijo por carga"
      : `${f(Math.round(litros))} L de ${GAS[modo]} × ${eurL(centro?.[modo] ?? 0)}`;
    const detalle = (t) => `<small style="display:block;font-weight:400;color:var(--muted);font-size:12.5px">${t}</small>`;

    // Centro
    p.push(`<h3>🏪 En el centro (a ${f(botella.pCarga)} bar)</h3>`);
    p.push(fila("Inmersiones por carga", r.centro.inmersiones ? String(r.centro.inmersiones) : "ninguna"));
    if (r.centro.error) p.push(aviso(r.centro.error));
    else {
      p.push(fila("Cada carga", eur(r.centro.coste) + detalle(comoSeCobra(co.modoCmp, r.centro.litros))));
      if (r.centro.porInmersion !== undefined) p.push(fila("Por inmersión", `<span class="grande">${eur(r.centro.porInmersion)}</span>`));
    }

    // Casa
    p.push(`<h3>🏠 Trasvasando en casa</h3>`);
    const c = r.casa;
    if (!c) p.push(`<p class="sub" style="margin:0">Añade tus nodrizas (volumen y presión).</p>`);
    else if (!c.cargas.length) p.push(aviso("Las nodrizas no llegan a cargar la botella lo suficiente para una inmersión."));
    else {
      p.push(fila("Cargas que sacas", String(c.cargas.length)));
      p.push(fila("Inmersiones en total", String(c.inmersiones)));
      const porInm = {};
      c.cargas.forEach((k) => { porInm[k.inmersiones] = (porInm[k.inmersiones] || 0) + 1; });
      p.push(`<p class="sub" style="margin:0 0 6px;font-size:13px">${Object.keys(porInm).sort((a, b) => b - a)
        .map((n) => `${pl(porInm[n], "carga", "cargas")} de ${pl(+n, "inmersión", "inmersiones")}`).join(" · ")}</p>`);
      if (c.error) p.push(aviso(c.error));
      else {
        c.nodrizas.forEach((n, i) => p.push(fila(`Rellenar ${n.nombre ? esc(n.nombre) : `nodriza ${i + 1}`} <small style="color:var(--muted)">(queda a ${f(Math.round(n.pFinal))} bar)</small>`,
          eur(n.coste) + detalle(comoSeCobra(modoNod, n.litros)))));
        if (c.nodrizas.length > 1) p.push(fila("Total", eur(c.coste)));
        if (c.porInmersion !== undefined) p.push(fila("Por inmersión", `<span class="grande">${eur(c.porInmersion)}</span>`));
      }
      const max = r.reglas[0].inm;   // lo máximo que da tu tabla
      const color = (n) => (n >= max ? "verde" : n > 1 ? "amarillo" : "rojo");
      p.push(`<details class="porProf"><summary>Ver carga a carga</summary>
        <table><tr><th>Carga</th><th>Presión</th><th>Inmersiones</th></tr>${c.cargas.map((k) =>
          `<tr><td>${k.n}</td><td class="${color(k.inmersiones)}">${f(Math.round(k.pFinal))} bar</td><td>${k.inmersiones}</td></tr>`).join("")}</table>
        <small>Presión que alcanza tu botella en cada trasvase (en frío).</small></details>`);
    }

    // Comparación
    const cmp = r.comparacion;
    if (cmp) {
      p.push(`<div class="verdict" style="margin-top:14px">Equivale a ${f(cmp.cargasEquivalentes)} cargas del centro</div>`);
      if (cmp.ahorro !== undefined) {
        p.push(fila(`${f(cmp.cargasEquivalentes)} cargas en el centro costarían`, eur(cmp.costeCentro)));
        p.push(fila("Rellenar tus nodrizas cuesta", eur(c.coste)));
        p.push(cmp.ahorro >= 0
          ? `<div class="verdict" style="color:var(--ok)">Ahorras ${eur(cmp.ahorro)}</div>`
          : `<div class="verdict" style="color:var(--warn)">Te cuesta ${eur(-cmp.ahorro)} más</div>`);
      }
    }
    p.push(`<p class="sub" style="margin:12px 0 0;font-size:12.5px">Cálculo orientativo (${modelo === "real" ? "gas real" : "gas ideal"}, presiones en frío).
      Los litros que cobra el centro se calculan como volumen × presión.</p>`);
    res.innerHTML = p.join("");
  }

  window.refrescarCostes = pintarTodo;
  pintarTodo();
})();
