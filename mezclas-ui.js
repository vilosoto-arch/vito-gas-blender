// Pantalla de mezclas. Usa utilidades de la página principal (el, f, esc, aNum, leer, escribir,
// biblioteca, Biblioteca, opciones, modelo, estado) y la lógica de mezclas.js.
(() => {
  const MAX_FUENTES = 4, MAX_ADICIONES = 5;
  const NOMBRE = { he: "Helio", o2: "Oxígeno", aire: "Aire" };
  const TAG = { he: "He", o2: "O₂", aire: "A" };
  const MODOS = {
    he: [["booster", "Booster"], ["botellas", "Botellas (igualación)"]],
    o2: [["booster", "Booster"], ["botellas", "Botellas (igualación)"]],
    aire: [["compresor", "Compresor"], ["botellas", "Nodrizas de aire"]],
  };
  let presets = leer("gasblender.presets") || Mezclas.presets.originales();
  let editandoPresets = false;
  const guardarPresets = () => escribir("gasblender.presets", presets);
  const GAS_ADICION = { he: ["Helio", 0, 100], o2: ["Oxígeno", 100, 0], aire: ["Aire", 20.9, 0] };

  const mz = {
    modo: "plan", vTanque: "12", pInicial: "0", o2Inicial: "21", heInicial: "", tanqueRef: "", pTrabajo: "",
    o2Final: "32", heFinal: "", pFinal: "200", orden: "he-o2",
    fuentes: { he: { modo: "booster", botellas: [] }, o2: { modo: "booster", botellas: [] }, aire: { modo: "compresor", botellas: [] } },
    adiciones: [{ gas: "o2", o2: "", he: "", hasta: "" }, { gas: "aire", o2: "", he: "", hasta: "" }],
    ...(leer("gasblender.mezclas") || {}),
  };
  const guardarMz = () => escribir("gasblender.mezclas", mz);
  const pct = (t) => aNum(t) / 100;
  const pctOCero = (t) => (String(t ?? "").trim() === "" ? 0 : pct(t));
  const p1 = (x) => f(x * 100);
  const nombreMezcla = (m) => {
    const o2 = Math.round(m.o2 * 1000) / 10, he = Math.round(m.he * 1000) / 10;
    if (he > 0.05) return `Trimix ${f(o2)}/${f(he)}`;
    if (Math.abs(o2 - 20.9) < 0.6) return "Aire";
    if (o2 > 99.5) return "Oxígeno";
    return `Nitrox ${f(o2)}`;
  };
  const opc = () => ({ modelo, tAmb: aNum(estado.tAmb) });
  let o2narc = (leer("gasblender.o2narc") ?? "si") === "si";

  // ---------- Parámetros de buceo (⚙︎ Configuración) ----------
  const PB_DEF = { ppDil: 1.1, pp1: 1.4, pp2: 1.6, endMax: 30, dRec: Mezclas.DENSIDAD_RECOMENDADA, dMax: Mezclas.DENSIDAD_MAXIMA };
  const pbTxt = { tipo: "ca", ppDil: "", prof: "", pp1: "", pp2: "", endMax: "", dRec: "", dMax: "", ...(leer("gasblender.paramBuceo") || {}) };
  if (!leer("gasblender.paramBuceo")) {          // se traen los valores que había en la pantalla de mezclas
    if (mz.profundidad) pbTxt.prof = mz.profundidad;
    if (mz.endMax) pbTxt.endMax = mz.endMax;
  }
  let pb = { ...PB_DEF, prof: NaN };
  function leerParamBuceo() {
    const n = (k) => (String(pbTxt[k] ?? "").trim() === "" ? PB_DEF[k] : aNum(pbTxt[k]));
    const r = { prof: String(pbTxt.prof ?? "").trim() === "" ? NaN : aNum(pbTxt.prof),
                ppDil: n("ppDil"), pp1: n("pp1"), pp2: n("pp2"), endMax: n("endMax"), dRec: n("dRec"), dMax: n("dMax") };
    const errores = [];
    const prof = String(pbTxt.prof ?? "").trim();
    if (prof !== "" && !(r.prof >= 0)) { errores.push("La profundidad debe ser un número de 0 o más."); r.prof = NaN; }
    if (!(r.pp1 > 0 && r.pp1 <= 3 && r.pp2 > 0 && r.pp2 <= 3) || r.pp2 <= r.pp1) {
      errores.push("La ppO₂ máxima debe ser mayor que la de fondo (p. ej. 1,4 y 1,6). Se usan 1,4 / 1,6.");
      r.pp1 = PB_DEF.pp1; r.pp2 = PB_DEF.pp2;
    }
    if (!(r.ppDil > 0 && r.ppDil <= 3)) { errores.push("La ppO₂ del diluyente debe estar entre 0 y 3. Se usa 1,1."); r.ppDil = PB_DEF.ppDil; }
    if (!(r.endMax > 0)) { errores.push("La END máxima debe ser mayor que 0. Se usan 30 m."); r.endMax = PB_DEF.endMax; }
    if (!(r.dRec > 0 && r.dMax > 0) || r.dMax <= r.dRec) {
      errores.push("La densidad máxima debe ser mayor que la recomendada. Se usan 5,2 / 6,2 g/L.");
      r.dRec = PB_DEF.dRec; r.dMax = PB_DEF.dMax;
    }
    pb = r;
    const err = el("pbError");
    if (err) err.textContent = errores.join(" ");
  }
  document.querySelectorAll("#paramBuceo [data-pb]").forEach((inp) => {
    inp.value = pbTxt[inp.dataset.pb] ?? "";
    inp.addEventListener("input", () => {
      pbTxt[inp.dataset.pb] = inp.value;
      escribir("gasblender.paramBuceo", pbTxt);
      leerParamBuceo();
      refrescar();
    });
  });
  document.querySelectorAll('input[name="pbTipo"]').forEach((r) => {
    r.checked = r.value === (pbTxt.tipo || "ca");
    r.addEventListener("change", () => { pbTxt.tipo = r.value; escribir("gasblender.paramBuceo", pbTxt); refrescar(); });
  });
  leerParamBuceo();
  const fpp = (x) => x.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  const fgl = (x) => x.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 2 });

  // ---------- Mezcla sugerida según los parámetros de buceo ----------
  let sugerida = null;
  function pintarSugerida() {
    const caja = el("pbSugerida");
    if (!caja) return;
    sugerida = null;
    const dil = pbTxt.tipo === "dil";
    el("pbDilCampo").style.display = dil ? "" : "none";
    if (!(pb.prof > 0)) {
      caja.innerHTML = `<p class="sub" style="margin:0 0 10px;font-size:13px">Pon una profundidad de referencia y te sugiero la mezcla:
        el máximo de O₂ que permite la ppO₂ ${dil ? "del diluyente" : "de fondo"} y el mínimo de helio para cumplir la END y la densidad recomendada.</p>`;
      return;
    }
    const r = Mezclas.mejorMezcla({ prof: pb.prof, ppO2: dil ? pb.ppDil : pb.pp1, endMax: pb.endMax, densidad: pb.dRec, o2Narcotico: o2narc });
    if (r.error) { caja.innerHTML = `<p class="error-msg" style="margin:0 0 10px">${r.error}</p>`; return; }
    sugerida = r;
    const pc = (x) => f(Math.round(x * 100));
    const porque = r.heLimita === "densidad" ? `lo pide la densidad (≤ ${fgl(pb.dRec)} g/L)`
      : r.heLimita === "end" ? `lo pide la END (≤ ${f(pb.endMax)} m)` : "no hace falta";
    caja.innerHTML = `<div class="sugerida">
      <div class="nombre">${nombreMezcla(r)} <small style="font-size:14px;font-weight:400;color:var(--muted)">${dil ? "diluyente " : ""}para ${f(pb.prof)} m</small></div>
      <ul>
        <li>O₂ ${pc(r.o2)} %: ppO₂ ${r.ppO2.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} a ${f(pb.prof)} m (límite ${fpp(dil ? pb.ppDil : pb.pp1)})</li>
        <li>He ${pc(r.he)} %: ${porque}</li>
        <li>A ${f(pb.prof)} m: END ${f(Math.max(0, Math.round(r.end)))} m · densidad ${fgl(Math.round(r.densidad * 10) / 10)} g/L</li>
      </ul>
      ${r.hipoxica ? `<p class="aviso">⚠ Con menos de 18 % de O₂ no es respirable en superficie: ${dil
        ? `por encima de ${f(Math.max(0, Math.ceil(Mezclas.mod(r.o2, 0.18))))} m un lavado con diluyente daría ppO₂ menor de 0,18. Lleva un bailout respirable.`
        : "necesitas otro gas para bajar y subir."}</p>` : ""}
      ${dil ? `<p class="sub" style="margin:0 0 8px;font-size:13px">END y densidad del diluyente solo (lo que respiras en un lavado). En el circuito, con tu setpoint, el gas lleva más O₂.</p>` : ""}
      <button type="button" id="pbUsar">Usar en el Planificador de mezcla I</button>
    </div>`;
  }
  el("paramBuceo").addEventListener("click", (e) => {
    if (!e.target.closest("#pbUsar") || !sugerida) return;
    mz.modo = "plan";
    mz.o2Final = String(Math.round(sugerida.o2 * 100));
    mz.heFinal = sugerida.he > 0 ? String(Math.round(sugerida.he * 100)) : "";
    raiz.querySelector('[data-campo="o2Final"]').value = mz.o2Final;
    raiz.querySelector('[data-campo="heFinal"]').value = mz.heFinal;
    pintarModoMz(); calcularMz();
    const destino = raiz.querySelector('[data-campo="o2Final"]').closest("section");
    if (destino.classList.contains("plegada")) destino.querySelector("h2").click();
    destino.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  // ---------- Datos de buceo: MOD, ppO2, END, EAD ----------
  function infoBuceo(m) {
    const fila = (a, b, clase = "") => `<div class="fila${clase ? " " + clase : ""}"><span>${a}</span><span>${b}</span></div>`;
    const m0 = (x) => `${f(Math.max(0, Math.round(x * 10) / 10))} m`;
    const D = pb.prof;
    const endMax = pb.endMax;
    const mod14 = Mezclas.mod(m.o2, pb.pp1), mod16 = Mezclas.mod(m.o2, pb.pp2);
    const filas = [fila(`MOD ppO₂ ${fpp(pb.pp1)} / ${fpp(pb.pp2)}`, `${f(Math.floor(mod14))} / ${f(Math.floor(mod16))} m`)];
    const conD = Number.isFinite(D) && D >= 0;
    const prof = conD ? D : mod14;
    const x = Mezclas.aProfundidad(m, prof, o2narc);
    const donde = conD ? `a ${f(D)} m` : `a la MOD (${f(Math.floor(mod14))} m)`;
    if (conD) {
      const pp = Math.round(x.ppO2 * 100) / 100;   // se compara redondeado a centésimas, como se lee
      const clase = pp > pb.pp2 ? "mal" : pp > pb.pp1 ? "ojo" : pp < 0.16 ? "mal" : "";
      const nota = pp > pb.pp2 ? " ✗ excesiva" : pp > pb.pp1 ? " ⚠ solo deco" : pp < 0.16 ? " ✗ hipóxica" : "";
      filas.push(fila(`ppO₂ ${donde}`, `${pp.toLocaleString("es-ES", { minimumFractionDigits: 2 })} bar${nota}`, clase));
    }
    filas.push(fila(`END ${donde}`, m0(x.end), x.end > endMax + 1e-9 ? "ojo" : ""));
    filas.push(fila(`EAD ${donde}`, m0(x.ead)));
    const lim = Mezclas.profundidadParaEND(m, endMax, o2narc);
    filas.push(fila(`Prof. máx. con END ≤ ${f(endMax)} m`, Number.isFinite(lim) ? `${f(Math.floor(lim))} m` : "—"));

    // Densidad del gas
    const gL = (r) => `${r.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} g/L`;
    const notaDens = { ok: "", ojo: " ⚠ alta", mal: " ✗ excesiva" };
    const filaDens = (txt, Dx) => {
      const r = Mezclas.densidad(m, Dx), n = Mezclas.nivelDensidad(r, pb.dRec, pb.dMax);
      return fila(txt, gL(r) + notaDens[n], n === "ok" ? "" : n);
    };
    filas.push(filaDens(`Densidad a la MOD (${f(Math.floor(mod14))} m)`, mod14));
    if (conD) filas.push(filaDens(`Densidad a ${f(D)} m`, D));
    const dRec = Mezclas.profundidadParaDensidad(m, pb.dRec);
    const dMax = Mezclas.profundidadParaDensidad(m, pb.dMax);
    filas.push(fila(`Prof. máx. ${fgl(pb.dRec)} / ${fgl(pb.dMax)} g/L`, `${f(Math.floor(dRec))} / ${f(Math.floor(dMax))} m`));

    return `<div class="buceo">${filas.join("")}
      <small>END ${o2narc ? "con el O₂ como narcótico" : "contando solo el N₂"}. EAD: para la descompresión, equivale al aire.
      Densidad: recomendado hasta ${fgl(pb.dRec)} g/L, máximo ${fgl(pb.dMax)} g/L (cuanto más denso, más cuesta respirar y más CO₂ se retiene).
      Profundidad, ppO₂, END y densidad se cambian en «🌊 Parámetros de buceo», arriba del todo.</small>
      ${tablaProfundidad(m, Math.max(mod16, dMax, conD ? D : 0))}</div>`;
  }

  /** Tabla desplegable: ppO2, densidad y END cada pocos metros hasta pasar el límite. */
  function tablaProfundidad(m, hasta) {
    const tope = Math.min(150, Math.ceil(hasta / 5) * 5 + 5);
    const paso = tope > 90 ? 10 : 5;
    const ppClase = (pp) => (pp > pb.pp2 || pp < 0.16 ? "rojo" : pp > pb.pp1 ? "amarillo" : "");
    const dClase = { ok: "", ojo: "amarillo", mal: "rojo" };
    const filas = [];
    for (let D = paso; D <= tope; D += paso) {
      const x = Mezclas.aProfundidad(m, D, o2narc);
      const pp = Math.round(x.ppO2 * 100) / 100;
      filas.push(`<tr><td>${D} m</td>
        <td class="${ppClase(pp)}">${pp.toLocaleString("es-ES", { minimumFractionDigits: 2 })}</td>
        <td class="${dClase[Mezclas.nivelDensidad(x.densidad, pb.dRec, pb.dMax)]}">${x.densidad.toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</td>
        <td>${f(Math.max(0, Math.round(x.end)))} m</td></tr>`);
    }
    return `<details class="porProf"><summary>Ver según profundidad</summary>
      <table><tr><th>Prof.</th><th>ppO₂</th><th>g/L</th><th>END</th></tr>${filas.join("")}</table>
      <small>Amarillo: ppO₂ &gt; ${fpp(pb.pp1)} o densidad &gt; ${fgl(pb.dRec)}. Rojo: ppO₂ &gt; ${fpp(pb.pp2)} o &lt; 0,16, o densidad &gt; ${fgl(pb.dMax)}.</small></details>`;
  }

  // ---------- Pestañas Trasvases / Mezclas ----------
  let modulo = leer("gasblender.modulo") || "trasvases";
  function pintarModulo() {
    el("modTrasvases").hidden = modulo !== "trasvases";
    el("modMezclas").hidden = modulo !== "mezclas";
    el("modCostes").hidden = modulo !== "costes";
    el("cargarPredet").style.visibility = modulo === "trasvases" ? "" : "hidden";
    document.querySelector(".cabecera .sub").textContent =
      { trasvases: "Calculadora de trasvases", mezclas: "Calculadora de mezclas", costes: "Análisis de costes" }[modulo] || "";
    document.querySelectorAll("#pestanas button").forEach((b) => b.classList.toggle("activa", b.dataset.mod === modulo));
    if (modulo === "mezclas") refrescar();
    if (modulo === "costes" && window.refrescarCostes) window.refrescarCostes();
  }
  el("pestanas").addEventListener("click", (e) => {
    const m = e.target.closest("button")?.dataset.mod;
    if (m) { modulo = m; escribir("gasblender.modulo", modulo); pintarModulo(); window.scrollTo(0, 0); }
  });

  // ---------- Campos sencillos ----------
  const raiz = el("modMezclas");
  raiz.querySelectorAll("[data-campo]").forEach((i) => (i.value = mz[i.dataset.campo] ?? ""));
  raiz.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.campo) {
      mz[t.dataset.campo] = t.value;
      if ((t.dataset.campo === "vTanque") && mz.tanqueRef) { mz.tanqueRef = ""; mz.pTrabajo = ""; el("mzSelTanque").value = ""; }
    } else if (t.dataset.fuente) {
      mz.fuentes[t.dataset.fuente].botellas[t.dataset.i][t.dataset.k] = t.value;
    } else if (t.dataset.ad !== undefined && t.tagName === "INPUT") {
      mz.adiciones[t.dataset.ad][t.dataset.k] = t.value;
    } else return;
    calcularMz();
  });
  raiz.addEventListener("change", (e) => {
    const t = e.target;
    if (t.name === "mzModo") { mz.modo = t.value; pintarModoMz(); }
    else if (t.name === "mzOrden") { mz.orden = t.value; }
    else if (t.dataset.modo) { mz.fuentes[t.dataset.modo].modo = t.value; pintarFuentes(); }
    else if (t.id === "mzSelTanque") {
      const b = Biblioteca.buscar(biblioteca, t.value);
      mz.tanqueRef = b ? b.id : "";
      if (b) { mz.vTanque = String(b.volumen); mz.pTrabajo = b.pTrabajo ? String(b.pTrabajo) : ""; }
      raiz.querySelector('[data-campo="vTanque"]').value = mz.vTanque;
    } else if (t.dataset.ad !== undefined && t.tagName === "SELECT") {
      mz.adiciones[t.dataset.ad].gas = t.value; pintarAdiciones();
    } else return;
    calcularMz();
  });
  raiz.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.pacc) {
      accionPresets(t.dataset.pacc, Number(t.dataset.i));
      return;
    }
    if (t.dataset.preset) {
      const [o2, he] = t.dataset.preset.split("/");
      mz.o2Final = o2; mz.heFinal = he === "0" ? "" : he;
      raiz.querySelector('[data-campo="o2Final"]').value = mz.o2Final;
      raiz.querySelector('[data-campo="heFinal"]').value = mz.heFinal;
    } else if (t.dataset.fanadir) {
      const lista = mz.fuentes[t.dataset.fanadir].botellas;
      lista.push({ p: "", v: lista.length ? lista[lista.length - 1].v : "50" });
      pintarFuentes();
      raiz.querySelector(`input[data-fuente="${t.dataset.fanadir}"][data-i="${lista.length - 1}"][data-k="p"]`).focus();
    } else if (t.dataset.fquitar) {
      mz.fuentes[t.dataset.fquitar].botellas.splice(Number(t.dataset.i), 1); pintarFuentes();
    } else if (t.id === "mzAnadirAd") {
      mz.adiciones.push({ gas: "aire", o2: "", he: "", hasta: "" }); pintarAdiciones();
    } else if (t.dataset.adquitar !== undefined) {
      mz.adiciones.splice(Number(t.dataset.adquitar), 1); pintarAdiciones();
    } else return;
    calcularMz();
  });

  // ---------- Partes dinámicas ----------
  function pintarModoMz() {
    raiz.querySelectorAll('input[name="mzModo"]').forEach((r) => (r.checked = r.value === mz.modo));
    el("mzPlan").hidden = mz.modo !== "plan";
    el("mzSale").hidden = mz.modo !== "sale";
    el("mzModoAyuda").textContent = mz.modo === "plan"
      ? "Dime la mezcla que quieres y te digo cómo cargarla."
      : "Dime qué gases metes y te digo qué mezcla sale.";
  }
  function pintarSelTanque() {
    const html = opciones("carga", mz.tanqueRef);
    el("mzSelTanque").innerHTML = html;
    el("mzSelTanque").style.display = html ? "" : "none";
  }
  function pintarFuentes() {
    el("mzFuentes").innerHTML = ["he", "o2", "aire"].map((g) => {
      const fu = mz.fuentes[g];
      const modos = MODOS[g].map(([v, txt]) =>
        `<label><input type="radio" name="modo-${g}" data-modo="${g}" value="${v}"${fu.modo === v ? " checked" : ""}><span>${txt}</span></label>`).join("");
      const filas = fu.modo === "botellas" ? fu.botellas.map((b, i) => `
        <div class="nod">
          <div class="tag">${TAG[g]}${i + 1}</div>
          <label>Presión<div class="field"><input data-fuente="${g}" data-i="${i}" data-k="p" inputmode="decimal" value="${esc(b.p)}"><span class="unit">bar</span></div></label>
          <label>Volumen<div class="field"><input data-fuente="${g}" data-i="${i}" data-k="v" inputmode="decimal" value="${esc(b.v)}"><span class="unit">L</span></div></label>
          <button class="quitar" data-fquitar="${g}" data-i="${i}" aria-label="Quitar botella ${i + 1}">×</button>
        </div>`).join("") + (fu.botellas.length < MAX_FUENTES
          ? `<button class="anadir" data-fanadir="${g}">＋ Añadir ${g === "aire" ? "nodriza de aire" : `botella de ${NOMBRE[g].toLowerCase()}`}</button>` : "")
        : "";
      return `<div class="fuente"><h3>${NOMBRE[g]}</h3><div class="segmento">${modos}</div>${filas}</div>`;
    }).join("");
  }
  function pintarAdiciones() {
    el("mzAdiciones").innerHTML = mz.adiciones.map((a, i) => {
      const ops = [...Object.entries(GAS_ADICION).map(([k, [n]]) => [k, n]), ["otro", "Otra mezcla"]]
        .map(([k, n]) => `<option value="${k}"${a.gas === k ? " selected" : ""}>${i + 1}º · ${n}</option>`).join("");
      const otra = a.gas === "otro" ? `<div class="row">
          <label>O₂<div class="field"><input data-ad="${i}" data-k="o2" inputmode="decimal" value="${esc(a.o2)}"><span class="unit">%</span></div></label>
          <label>He<div class="field"><input data-ad="${i}" data-k="he" inputmode="decimal" value="${esc(a.he)}" placeholder="0"><span class="unit">%</span></div></label>
        </div>` : "";
      return `<div class="adicion">
        <div class="nod" style="margin:0">
          <label style="flex:1.3">Gas<select class="selbib" style="margin:4px 0 0" data-ad="${i}" data-k="gas">${ops}</select></label>
          <label>Hasta<div class="field"><input data-ad="${i}" data-k="hasta" inputmode="decimal" value="${esc(a.hasta)}"><span class="unit">bar</span></div></label>
          <button class="quitar" data-adquitar="${i}" aria-label="Quitar paso ${i + 1}">×</button>
        </div>${otra}</div>`;
    }).join("");
    el("mzAnadirAd").style.display = mz.adiciones.length >= MAX_ADICIONES ? "none" : "";
  }

  // ---------- Cálculo ----------
  function datosBase() {
    return { ...opc(), vTanque: aNum(mz.vTanque), pInicial: String(mz.pInicial ?? "").trim() === "" ? 0 : aNum(mz.pInicial),
             o2Inicial: pct(mz.o2Inicial), heInicial: pctOCero(mz.heInicial) };
  }
  function calcularMz() {
    guardarMz();
    if (mz.modo === "plan") pintarPlan(); else pintarSale();
  }

  function pintarPlan() {
    const res = el("mzResultado"), tarjeta = el("mzResultadoCard");
    tarjeta.className = "card result" + (tarjeta.classList.contains("plegada") ? " plegada" : "");
    const fuentes = {};
    for (const g of ["he", "o2", "aire"]) {
      const fu = mz.fuentes[g];
      fuentes[g] = { modo: fu.modo, botellas: fu.botellas.map((b) => ({ p: aNum(b.p), v: aNum(b.v) })) };
      if (fu.modo === "botellas") {
        if (!fu.botellas.length) { res.innerHTML = `<div class="verdict" style="color:var(--muted)">Añade al menos una botella de ${NOMBRE[g].toLowerCase()} o elige ${g === "aire" ? "compresor" : "booster"}.</div>`; return; }
        if (fuentes[g].botellas.some((b) => !(b.p >= 0) || !(b.v > 0))) { res.innerHTML = `<div class="verdict" style="color:var(--muted)">Rellena presión y volumen de las botellas de ${NOMBRE[g].toLowerCase()}.</div>`; return; }
      }
    }
    const r = Mezclas.planificar({ ...datosBase(), pFinal: aNum(mz.pFinal), o2Final: pct(mz.o2Final), heFinal: pctOCero(mz.heFinal),
                                   orden: mz.orden, pTrabajo: aNum(mz.pTrabajo), fuentes });
    if (r.error) { res.innerHTML = `<div class="verdict" style="color:var(--muted)">${r.error}</div>`; return; }

    tarjeta.classList.add(r.ok ? (r.avisos.length ? "warn" : "ok") : "bad");
    const items = [];
    if (r.vaciar !== null) {
      items.push(`<li><b>Vacía</b> la botella hasta <b>${f(r.vaciar)} bar</b><small>Tiene demasiado de algún gas para esta mezcla.</small></li>`);
    }
    for (const p of r.pasos) {
      let detalle;
      if (p.modo === "botellas") {
        detalle = p.usos.map((u) => `${TAG[p.gas]}${u.botella + 1}: ${f(u.pAntes)} → ${f(u.pDespues)} bar`).join(" · ") || "Ninguna botella tiene presión suficiente.";
      } else {
        detalle = `${p.modo === "compresor" ? "Con el compresor" : "Con booster"}: ${f(Math.round(p.litros))} L de ${NOMBRE[p.gas].toLowerCase()}`;
      }
      let mal = "";
      if (!p.completo) {
        const k = p.pNecesaria.botella;
        mal = `<span class="mal">✗ Solo llegas a ${f(p.pDespues)} bar (necesitas ${f(p.pObjetivo)}). ${p.pNecesaria.imposible
          ? "Ni con la botella a 450 bar: añade más botellas o usa " + (p.gas === "aire" ? "el compresor." : "booster.")
          : `Necesitarías ${TAG[p.gas]}${k + 1} a ≥ ${f(Math.ceil(p.pNecesaria.p))} bar.`}</span>`;
      }
      items.push(`<li${p.completo ? "" : ' class="fallo"'}><b>${NOMBRE[p.gas]}</b> hasta <b>${f(p.completo ? p.pDespues : p.pObjetivo)} bar</b>
        (+${f((p.completo ? p.pDespues : p.pObjetivo) - p.pAntes)} bar)<small>${detalle}</small>${mal}</li>`);
    }
    const m = r.mezclaResultante;
    const tAmb = Number.isFinite(aNum(estado.tAmb)) ? aNum(estado.tAmb) : 20;
    res.innerHTML = `
      <div class="verdict">${r.ok ? "✓ Se puede hacer" : "✗ Con estas botellas no llegas"}</div>
      <ol class="pasos" style="list-style:none">${items.map((t, i) => t.replace(/^<li([^>]*)>/, `<li$1>${i + 1}º · `)).join("")}</ol>
      ${r.ok ? `<div class="mezclaFinal">${nombreMezcla(m)} a ${f(r.pResultante)} bar</div>
        <p class="sub" style="margin:0">O₂ ${p1(m.o2)} % · He ${p1(m.he)} % · N₂ ${p1(m.n2)} %</p>${infoBuceo(m)}` : ""}
      <p class="sub" style="margin:10px 0 0;font-size:13px">Presiones en frío (a ${f(tAmb)} °C, ${modelo === "real" ? "gas real" : "gas ideal"}).
        Añade despacio, deja enfriar antes de leer cada presión y analiza la mezcla al final.</p>
      ${r.avisos.length ? `<ul class="avisos">${r.avisos.map((a) => `<li>${a}</li>`).join("")}</ul>` : ""}`;
  }

  function pintarSale() {
    const res = el("mzResultadoSale"), tarjeta = el("mzResultadoSaleCard");
    tarjeta.className = "card result" + (tarjeta.classList.contains("plegada") ? " plegada" : "");
    const adiciones = mz.adiciones.map((a) => {
      if (a.gas === "otro") return { o2: pct(a.o2), he: pctOCero(a.he), hasta: aNum(a.hasta) };
      const [, o2, he] = GAS_ADICION[a.gas];
      return { o2: o2 / 100, he: he / 100, hasta: aNum(a.hasta) };
    });
    const r = Mezclas.resultado({ ...datosBase(), adiciones });
    if (r.error) { res.innerHTML = `<div class="verdict" style="color:var(--muted)">${r.error}</div>`; return; }
    tarjeta.classList.add("info");
    const m = r.mezcla;
    res.innerHTML = `
      <div class="verdict">Te sale: ${nombreMezcla(m)}</div>
      <div class="mezclaFinal" style="margin-top:0">O₂ ${p1(m.o2)} % · He ${p1(m.he)} %</div>
      <p class="sub" style="margin:0">N₂ ${p1(m.n2)} % · a ${f(r.etapas.at(-1).pDespues)} bar</p>${infoBuceo(m)}
      <ul class="pasos">${r.etapas.map((e, i) => `<li>Tras el ${i + 1}º gas (${f(e.pDespues)} bar):
        <b>${nombreMezcla(e.mezcla)}</b><small>O₂ ${p1(e.mezcla.o2)} % · He ${p1(e.mezcla.he)} % · N₂ ${p1(e.mezcla.n2)} %</small></li>`).join("")}</ul>
      ${m.o2 < 0.18 ? `<ul class="avisos"><li>Mezcla hipóxica: no respirable en superficie.</li></ul>` : ""}`;
  }

  function refrescar() {
    pintarSugerida();
    pintarSelTanque(); pintarModoMz(); pintarFuentes(); pintarAdiciones();
    raiz.querySelectorAll('input[name="mzOrden"]').forEach((r) => (r.checked = r.value === mz.orden));
    calcularMz();
  }
  window.refrescarMezclas = refrescar;
  document.querySelectorAll('input[name="o2narc"]').forEach((r) => {
    r.checked = (r.value === "si") === o2narc;
    r.addEventListener("change", () => { o2narc = r.value === "si"; escribir("gasblender.o2narc", r.value); refrescar(); });
  });

  // ---------- Mezclas rápidas configurables ----------
  const num1 = (x) => f(Math.round(x * 10) / 10);
  function pintarPresets() {
    el("mzPresets").innerHTML = presets.map((p) =>
      `<button data-preset="${p.o2}/${p.he}" title="O₂ ${num1(p.o2)} % · He ${num1(p.he)} %">${esc(p.nombre)}</button>`).join("") +
      `<button class="editar" data-pacc="editar">${editandoPresets ? "✓ Listo" : "✎ Editar"}</button>`;
    const ed = el("mzPresetsEditor");
    ed.hidden = !editandoPresets;
    if (!editandoPresets) return;
    const ultimo = presets.length - 1;
    ed.innerHTML = `
      <h2 style="margin:0 0 6px">Mis mezclas rápidas</h2>
      <div>${presets.length ? presets.map((p, i) => `<div class="preset-fila">
          <div class="nom">${esc(p.nombre)}<small>O₂ ${num1(p.o2)} % · He ${num1(p.he)} %</small></div>
          <button data-pacc="arriba" data-i="${i}" aria-label="Subir ${esc(p.nombre)}"${i === 0 ? " disabled" : ""}>↑</button>
          <button data-pacc="abajo" data-i="${i}" aria-label="Bajar ${esc(p.nombre)}"${i === ultimo ? " disabled" : ""}>↓</button>
          <button data-pacc="borrar" data-i="${i}" aria-label="Quitar ${esc(p.nombre)}">×</button>
        </div>`).join("") : `<p class="sub" style="margin:0">No tienes ninguna. Añade la primera abajo.</p>`}</div>
      <h2 style="margin:14px 0 6px">Añadir mezcla</h2>
      <label>Nombre (opcional)<div class="field"><input id="mzpNombre" class="texto" maxlength="16" placeholder="p. ej. Travel"></div></label>
      <div class="row">
        <label>O₂<div class="field"><input id="mzpO2" inputmode="decimal"><span class="unit">%</span></div></label>
        <label>He<div class="field"><input id="mzpHe" inputmode="decimal" placeholder="0"><span class="unit">%</span></div></label>
      </div>
      <button class="boton" data-pacc="anadir">Añadir a mis mezclas</button>
      <button class="boton sec" data-pacc="actual">＋ Añadir la mezcla que tengo escrita (${esc(mz.o2Final || "—")}/${esc(mz.heFinal || "0")})</button>
      <button class="boton sec" data-pacc="restablecer">Volver a la lista original</button>
      <p class="error-msg" id="mzpError"></p>`;
  }
  function accionPresets(acc, i) {
    const error = (t) => { const e = el("mzpError"); if (e) e.textContent = t; };
    const anadir = (nombre, o2, he) => {
      const r = Mezclas.presets.anadir(presets, { nombre, o2, he });
      if (r.error) { error(r.error); return false; }
      presets = r.lista; return true;
    };
    if (acc === "editar") editandoPresets = !editandoPresets;
    else if (acc === "arriba") presets = Mezclas.presets.mover(presets, i, -1);
    else if (acc === "abajo") presets = Mezclas.presets.mover(presets, i, +1);
    else if (acc === "borrar") presets = Mezclas.presets.borrar(presets, i);
    else if (acc === "anadir") { if (!anadir(el("mzpNombre").value, aNum(el("mzpO2").value), aNum(el("mzpHe").value))) return; }
    else if (acc === "actual") { if (!anadir("", aNum(mz.o2Final), aNum(mz.heFinal))) return; }
    else if (acc === "restablecer") {
      if (!confirm("¿Volver a la lista original de mezclas rápidas? Se perderán las que hayas añadido.")) return;
      presets = Mezclas.presets.originales();
    }
    guardarPresets();
    pintarPresets();
  }
  pintarPresets();
  refrescar();
  pintarModulo();
})();
