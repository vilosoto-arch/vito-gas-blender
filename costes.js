// Análisis de costes de carga (pensado para circuito cerrado). Sin interfaz.
// Presiones en bar, volúmenes en litros, precios: € por carga o céntimos de € por litro.
//
//  - Cada CENTRO tiene: precio fijo por carga de cada botella (varía según la botella y el centro)
//    y precio del O2 y del He en céntimos/litro.
//  - Litros cobrados = volumen × presión que se añade (como lo calculan los centros).
//  - Inmersiones por carga: tabla configurable «con X bar o más → N inmersiones».

const Costes = (() => {
  const G = typeof GasCalc !== "undefined" ? GasCalc : require("./gas.js");
  const esNum = (n) => typeof n === "number" && isFinite(n);
  const MAX_CARGAS = 100;
  const MEZCLA = { aire: undefined, o2: { o2: 1, n2: 0, he: 0 }, he: { o2: 0, n2: 0, he: 1 } };

  // ---------- Inmersiones por carga ----------
  const reglasOriginales = () => [{ desde: 180, inm: 3 }, { desde: 150, inm: 2 }, { desde: 120, inm: 1 }];

  /** Ordena y comprueba la tabla. Devuelve { lista } o { error }. */
  function validarReglas(reglas) {
    if (!Array.isArray(reglas) || !reglas.length) return { error: "Añade al menos una fila." };
    for (const r of reglas) {
      if (!esNum(r.desde) || r.desde <= 0) return { error: "Cada fila necesita una presión mayor que 0." };
      if (!esNum(r.inm) || r.inm < 1 || Math.floor(r.inm) !== r.inm) return { error: "Las inmersiones deben ser un número entero (1, 2, 3…)." };
    }
    const lista = [...reglas].sort((a, b) => b.desde - a.desde);
    for (let i = 1; i < lista.length; i++) {
      if (lista[i].desde === lista[i - 1].desde) return { error: "Hay dos filas con la misma presión." };
      if (lista[i].inm >= lista[i - 1].inm) return { error: "A menos presión, menos inmersiones: revisa la tabla." };
    }
    return { lista };
  }

  /** Inmersiones que da una carga (la presión se redondea a bar enteros, como se lee en el manómetro). */
  function inmersiones(p, reglas) {
    const pr = Math.round(p);
    const r = [...reglas].sort((a, b) => b.desde - a.desde).find((x) => pr >= x.desde);
    return r ? r.inm : 0;
  }

  // ---------- Centros ----------
  // { id, nombre, precios: { [idBotella]: € por carga }, o2: c€/L, he: c€/L }
  function guardarCentro(lista, c) {
    const nombre = String(c.nombre ?? "").trim();
    if (!nombre) return { error: "Ponle un nombre al centro." };
    for (const g of ["o2", "he"]) if (esNum(c[g]) && c[g] < 0) return { error: "Los precios no pueden ser negativos." };
    const precios = {};
    for (const [id, v] of Object.entries(c.precios || {})) {
      if (!esNum(v)) continue;
      if (v < 0) return { error: "Los precios no pueden ser negativos." };
      precios[id] = v;
    }
    const limpio = { id: c.id || "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                     nombre, precios, o2: esNum(c.o2) ? c.o2 : null, he: esNum(c.he) ? c.he : null };
    const existe = lista.some((x) => x.id === limpio.id);
    return { lista: existe ? lista.map((x) => (x.id === limpio.id ? limpio : x)) : [...lista, limpio], centro: limpio };
  }
  const borrarCentro = (lista, id) => lista.filter((c) => c.id !== id);

  // ---------- Coste de una carga ----------
  const litros = (v, pDesde, pHasta) => Math.max(0, v * (pHasta - Math.max(0, pDesde || 0)));

  /**
   * Coste de cargar una botella en un centro.
   * modo: "carga" (precio fijo de esa botella en ese centro) | "o2" | "he" (por litros).
   * @returns { coste, litros, modo } o { error }
   */
  function costeCarga({ centro, botella, modo, pDesde = 0, pHasta }) {
    if (!centro) return { error: "Elige un centro." };
    if (!botella || !esNum(botella.v) || botella.v <= 0) return { error: "Elige la botella." };
    if (modo === "carga") {
      const precio = centro.precios?.[botella.id];
      if (!esNum(precio)) return { error: `En «${centro.nombre}» no has puesto el precio de carga de «${botella.nombre || "esta botella"}».` };
      return { coste: precio, litros: esNum(pHasta) ? litros(botella.v, pDesde, pHasta) : null, modo };
    }
    if (modo !== "o2" && modo !== "he") return { error: "Elige cómo se cobra." };
    if (!esNum(pHasta) || pHasta <= 0) return { error: "Pon la presión de carga." };
    if (esNum(pDesde) && pDesde >= pHasta) return { error: "La botella ya tiene esa presión o más." };
    const cts = centro[modo];
    if (!esNum(cts)) return { error: `En «${centro.nombre}» no has puesto el precio del ${modo === "o2" ? "O₂" : "helio"}.` };
    const l = litros(botella.v, pDesde, pHasta);
    return { coste: (l * cts) / 100, litros: l, modo, centimosLitro: cts };
  }

  // ---------- Centro vs. trasvase en casa ----------
  /**
   * d: { centro, botella: { id, nombre, v, pCarga }, modo (cobro de tu botella),
   *      modoNodrizas (cobro de las nodrizas; si falta, el mismo), pLlega, reglas, modelo,
   *      nodrizas: [{ id, nombre, v, p }] }
   * Casa: la botella se carga una y otra vez desde las nodrizas (en cascada, de menos a más presión);
   * cada vez llega con pLlega. Se para cuando una carga ya no da para ninguna inmersión.
   * Lo que cuesta volver a llenar las nodrizas: su precio por carga, o los litros que les faltan.
   */
  function comparar(d) {
    const b = d.botella;
    if (!b || !esNum(b.v) || b.v <= 0) return { error: "Elige la botella que cargas." };
    if (!esNum(b.pCarga) || b.pCarga <= 0) return { error: "Pon a cuánto la cargan en el centro." };
    if (!esNum(d.pLlega) || d.pLlega < 0) return { error: "Pon con cuánta presión llega la botella a cargar." };
    if (d.pLlega >= b.pCarga) return { error: "La botella llega con más presión de la que se carga." };
    const vr = validarReglas(d.reglas);
    if (vr.error) return { error: "Tabla de inmersiones: " + vr.error };
    const reglas = vr.lista;
    const modoNod = d.modoNodrizas || d.modo;
    // Gas que se trasvasa (para el factor Z): el que se cobra por litros, si lo hay; si no, aire.
    const gas = ["o2", "he"].includes(modoNod) ? modoNod : ["o2", "he"].includes(d.modo) ? d.modo : "aire";

    // --- Centro ---
    const nCentro = inmersiones(b.pCarga, reglas);
    const cc = costeCarga({ centro: d.centro, botella: b, modo: d.modo, pDesde: d.pLlega, pHasta: b.pCarga });
    const centro = { inmersiones: nCentro, ...(cc.error ? { error: cc.error } : { coste: cc.coste, litros: cc.litros }) };
    if (!cc.error && nCentro > 0) centro.porInmersion = cc.coste / nCentro;

    // --- Casa ---
    const nodrizas = (d.nodrizas || []).filter((n) => esNum(n.v) && n.v > 0 && esNum(n.p) && n.p > 0);
    let casa = null;
    if (nodrizas.length) {
      let presiones = nodrizas.map((n) => n.p);
      const cargas = [];
      let total = 0;
      while (cargas.length < MAX_CARGAS) {
        const x = G.cascada({ nodrizas: presiones.map((p, i) => ({ p, v: nodrizas[i].v })),
                              pDestino: d.pLlega, vDestino: b.v, pObjetivo: b.pCarga,
                              modelo: d.modelo, mezcla: MEZCLA[gas] });
        if (x.error || !["alcanzado", "noAlcanzado", "igualado"].includes(x.estado)) break;
        const n = inmersiones(x.pDestinoFinal, reglas);
        if (n < 1) break;
        cargas.push({ n: cargas.length + 1, pFinal: x.pDestinoFinal, inmersiones: n, completa: x.estado === "alcanzado" });
        total += n;
        presiones = x.nodrizasFinal;
      }
      // Volver a llenar cada nodriza en el centro.
      let coste = 0, faltaPrecio = null;
      const detalle = nodrizas.map((n, i) => {
        const r = costeCarga({ centro: d.centro, botella: n, modo: modoNod, pDesde: presiones[i], pHasta: n.p });
        if (r.error) { faltaPrecio = faltaPrecio || r.error; return { nombre: n.nombre, pFinal: presiones[i] }; }
        coste += r.coste;
        return { nombre: n.nombre, pFinal: presiones[i], coste: r.coste, litros: r.litros };
      });
      casa = { cargas, inmersiones: total, nodrizas: detalle };
      if (faltaPrecio) casa.error = faltaPrecio;
      else {
        casa.coste = coste;
        if (total > 0) casa.porInmersion = coste / total;
      }
    }

    // --- Comparación ---
    let comparacion = null;
    if (casa && casa.inmersiones > 0 && nCentro > 0) {
      comparacion = { cargasEquivalentes: casa.inmersiones / nCentro };
      if (esNum(centro.coste) && esNum(casa.coste)) {
        comparacion.costeCentro = comparacion.cargasEquivalentes * centro.coste;
        comparacion.ahorro = comparacion.costeCentro - casa.coste;
      }
    }
    return { reglas, centro, casa, comparacion };
  }

  const api = { reglasOriginales, validarReglas, inmersiones, guardarCentro, borrarCentro, litros, costeCarga, comparar };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  return api;
})();
