// Pantalla de costes. Usa utilidades de la página principal (el, f, esc, aNum, leer, escribir,
// biblioteca, Biblioteca, opciones, modelo) y la lógica de costes.js.
(() => {
  const co = {
    refBotella: "", vBotella: "12", pCarga: "200", o2: "", he: "",
    modo: "bar", bar: "", sac: "", prof: "", min: "", reserva: "50",
    precioAire: "", precioO2: "", precioHe: "",
    refNodriza: "", vNodriza: "50", pNodriza: "200", cantidad: "1", precioNodriza: "",
    ...(leer("gasblender.costes") || {}),
  };
  const guardar = () => escribir("gasblender.costes", co);
  const raiz = el("modCostes");
  const eur = (x) => `${x.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
  const num0 = (t) => (String(t ?? "").trim() === "" ? NaN : aNum(t));
  const pl = (n, uno, varios) => `${n.toLocaleString("es-ES")} ${n === 1 ? uno : varios}`;

  function pintarCampos() {
    raiz.querySelectorAll("[data-co]").forEach((i) => (i.value = co[i.dataset.co] ?? ""));
    raiz.querySelectorAll('input[name="coModo"]').forEach((r) => (r.checked = r.value === co.modo));
    el("coModoBar").hidden = co.modo !== "bar";
    el("coModoPerfil").hidden = co.modo !== "perfil";
  }
  function pintarSelects() {
    for (const [id, tipo, ref] of [["coSelBotella", "carga", "refBotella"], ["coSelNodriza", "nodriza", "refNodriza"]]) {
      if (co[ref] && !Biblioteca.buscar(biblioteca, co[ref])) co[ref] = "";
      const html = opciones(tipo, co[ref]);
      el(id).innerHTML = html;
      el(id).hidden = !html;
    }
  }

  // Al elegir una botella de la biblioteca se rellenan sus datos (y su precio, si lo tiene).
  function aplicarBotella(b, cual) {
    if (!b) return;
    if (cual === "botella") {
      co.vBotella = String(b.volumen);
      if (b.pTrabajo) co.pCarga = String(b.pTrabajo);
      if (Number.isFinite(b.precio)) co.precioAire = String(b.precio).replace(".", ",");
    } else {
      co.vNodriza = String(b.volumen);
      if (b.pTrabajo) co.pNodriza = String(b.pTrabajo);
      if (Number.isFinite(b.precio)) co.precioNodriza = String(b.precio).replace(".", ",");
    }
  }

  raiz.addEventListener("input", (e) => {
    const k = e.target.dataset.co;
    if (!k) return;
    co[k] = e.target.value;
    // Si se cambia a mano el volumen, ya no es la botella de la biblioteca.
    if (k === "vBotella" && co.refBotella) { co.refBotella = ""; el("coSelBotella").value = ""; }
    if (k === "vNodriza" && co.refNodriza) { co.refNodriza = ""; el("coSelNodriza").value = ""; }
    guardar(); calcular();
  });
  raiz.addEventListener("change", (e) => {
    const t = e.target;
    if (t.name === "coModo") { co.modo = t.value; pintarCampos(); }
    else if (t.id === "coSelBotella") { co.refBotella = t.value; aplicarBotella(Biblioteca.buscar(biblioteca, t.value), "botella"); pintarCampos(); }
    else if (t.id === "coSelNodriza") { co.refNodriza = t.value; aplicarBotella(Biblioteca.buscar(biblioteca, t.value), "nodriza"); pintarCampos(); }
    else return;
    guardar(); calcular();
  });

  function calcular() {
    const res = el("coResultado");
    res.className = "card result costes info";
    const vBotella = aNum(co.vBotella);
    const o2 = Number.isFinite(num0(co.o2)) ? num0(co.o2) / 100 : 0.209;
    const he = Number.isFinite(num0(co.he)) ? num0(co.he) / 100 : 0;
    const consumo = co.modo === "perfil"
      ? { modo: "perfil", sac: aNum(co.sac), prof: aNum(co.prof), min: aNum(co.min) }
      : { modo: "bar", bar: aNum(co.bar) };

    // Línea de ayuda bajo "Gas por inmersión".
    const g = vBotella > 0 ? Costes.gastoInmersion(consumo, vBotella) : { error: true };
    el("coGasto").textContent = g.error ? "" : co.modo === "perfil"
      ? `≈ ${f(Math.round(g.litros))} litros por inmersión → unos ${f(Math.round(g.bar))} bar de tu botella de ${f(vBotella)} L.`
      : `≈ ${f(Math.round(g.litros))} litros de gas por inmersión.`;

    const r = Costes.analizar({
      vBotella, pCarga: aNum(co.pCarga), reserva: aNum(co.reserva), consumo, o2, he, modelo,
      precios: { cargaAire: num0(co.precioAire), o2: num0(co.precioO2), he: num0(co.precioHe), cargaNodriza: num0(co.precioNodriza) },
      nodriza: { v: aNum(co.vNodriza), p: aNum(co.pNodriza), cantidad: aNum(co.cantidad) },
    });
    if (r.error) { res.innerHTML = `<div class="verdict" style="color:var(--muted)">${r.error}</div>`; return; }

    const fila = (a, b, estilo = "") => `<div class="fila"${estilo ? ` style="${estilo}"` : ""}><span>${a}</span><span>${b}</span></div>`;
    const partes = [];
    const gasNombre = r.aire ? "aire" : he > 0 ? `trimix ${f(o2 * 100)}/${f(he * 100)}` : `nitrox ${f(o2 * 100)}`;
    partes.push(`<div class="verdict">${pl(r.inmersionesCarga, "inmersión", "inmersiones")} por carga</div>
      <p class="resumen">Botella de ${f(vBotella)} L con ${gasNombre} a ${f(aNum(co.pCarga))} bar, gastando ${f(Math.round(r.gasto.bar))} bar
      por inmersión y saliendo con ${f(aNum(co.reserva))} bar.</p>`);

    if (!r.aire) {
      const l = r.litros;
      partes.push(`<h3>Para volver a cargarla</h3>` +
        `<p class="sub" style="margin:0 0 4px;font-size:13px">Llega con ${f(Math.round(r.pSobra))} bar de la misma mezcla.</p>` +
        (l.he > 0 ? fila("Helio", `${f(Math.round(l.he))} L`) : "") +
        (l.o2 > 0 ? fila("Oxígeno", `${f(Math.round(l.o2))} L`) : "") +
        (l.aire > 0 ? fila("Aire de relleno", `${f(Math.round(l.aire))} L`) : ""));
    }

    // Centro
    partes.push(`<h3>🏪 En el centro</h3>`);
    if (r.centro) {
      partes.push(fila("Cada carga", eur(r.centro.coste)));
      partes.push(fila("Por inmersión", `<span class="grande">${eur(r.centro.porInmersion)}</span>`));
    } else partes.push(`<p class="sub" style="margin:0">Pon el precio de la carga de aire de tu botella.</p>`);

    // Casa
    partes.push(`<h3>🏠 Trasvasando en casa</h3>`);
    const c = r.casa;
    if (!c) partes.push(`<p class="sub" style="margin:0">Rellena los datos de tus nodrizas.</p>`);
    else if (c.sinCargas) partes.push(`<p class="sub" style="margin:0">Las nodrizas no tienen presión suficiente para cargar tu botella ni para una inmersión.</p>`);
    else {
      const nNod = Math.floor(aNum(co.cantidad));
      if (r.aire) partes.push(fila(`Con ${nNod === 1 ? "1 nodriza" : `${nNod} nodrizas`}`, `${pl(c.cargas.length, "carga", "cargas")} · ${pl(c.inmersiones, "inmersión", "inmersiones")}`));
      if (c.costeNodrizas !== null) {
        partes.push(fila(`Cargar ${nNod === 1 ? "la nodriza" : "las nodrizas"}`, eur(c.costeNodrizas)));
        partes.push(fila("Te sale el aire a", `${eur(c.eurosMilLitros)}/m³`));
        if (!r.aire) partes.push(fila("Cada carga de la mezcla", eur(c.costeCarga)));
        partes.push(fila("Por inmersión", `<span class="grande">${eur(c.porInmersion)}</span>`));
      } else partes.push(`<p class="sub" style="margin:0">Pon el precio de carga de cada nodriza.</p>`);
      if (r.aire) {
        const filas = c.cargas.map((k) => `<tr><td>${k.n}</td><td>${f(Math.round(k.pAntes))}</td>
          <td class="${GasCalc.colorCarga(k.pFinal)}">${f(Math.round(k.pFinal))}</td><td>${k.inmersiones}</td></tr>`).join("");
        partes.push(`<details class="porProf"><summary>Ver carga a carga</summary>
          <table><tr><th>Carga</th><th>Llega con</th><th>Queda a</th><th>Inmers.</th></tr>${filas}</table>
          <small>Presiones en bar. Cada vez que la botella no da para otra inmersión, se vuelve a cargar.</small></details>`);
      }
    }

    // Comparación
    if (r.ahorro) {
      const a = r.ahorro;
      if (a.porInmersion > 0.005) {
        partes.push(`<div class="verdict" style="margin-top:14px;color:var(--ok)">En casa ahorras ${eur(a.porInmersion)} por inmersión (${f(Math.round(a.porciento))} %)</div>`);
        if (r.centro) partes.push(`<p class="sub" style="margin:0;font-size:13px">Con ${pl(c.inmersiones, "inmersión", "inmersiones")} de las nodrizas: ${eur(a.porInmersion * c.inmersiones)} de ahorro en total.</p>`);
      } else if (a.porInmersion < -0.005) {
        partes.push(`<div class="verdict" style="margin-top:14px;color:var(--warn)">En casa te sale ${eur(-a.porInmersion)} más cara cada inmersión</div>`);
      } else partes.push(`<div class="verdict" style="margin-top:14px">Te sale prácticamente igual</div>`);
    }

    if (r.avisos.length) partes.push(`<ul class="avisos">${r.avisos.map((x) => `<li>${x}</li>`).join("")}</ul>`);
    partes.push(`<p class="sub" style="margin:12px 0 0;font-size:12.5px">Cálculo orientativo (${modelo === "real" ? "gas real" : "gas ideal"}, sin contar
      lo que se calienta la botella al cargar). El O₂ y el He cuestan lo mismo en casa que en el centro.</p>`);
    res.innerHTML = partes.join("");
  }

  window.refrescarCostes = () => { pintarSelects(); pintarCampos(); calcular(); };
  window.refrescarCostes();
})();
