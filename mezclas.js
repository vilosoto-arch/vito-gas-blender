// Mezclas de gases (Nitrox / Trimix) por presiones parciales. Sin interfaz.
// Fracciones de 0 a 1, presiones en bar, volúmenes en litros, temperatura en °C.
//
// Se trabaja con el CONTENIDO de cada gas (litros de gas por litro de botella, ver gas.js),
// así el cálculo vale igual con gas ideal o con gas real (factor Z de NIST).
//
// Opciones comunes: modelo ("ideal" | "real"), tAmb (°C, por defecto 20).

const Mezclas = (() => {
  const G = typeof GasCalc !== "undefined" ? GasCalc : require("./gas.js");

  const GASES = {
    aire: { o2: 0.209, he: 0, n2: 0.791 },
    o2: { o2: 1, he: 0, n2: 0 },
    he: { o2: 0, he: 1, n2: 0 },
  };
  const NOMBRES = { he: "Helio", o2: "Oxígeno", aire: "Aire" };
  const EPS = 1e-9;

  const esNum = (n) => typeof n === "number" && isFinite(n);
  const mezcla = (o2, he = 0) => ({ o2, he, n2: Math.max(0, 1 - o2 - he) });
  const opciones = (d) => ({ modelo: d.modelo === "real" ? "real" : "ideal", t: esNum(d.tAmb) ? d.tAmb : 20 });
  const cont = (P, m, op) => G.contenido(P, op.t, op.modelo, m);
  function presion(c, m, op) {
    if (c <= 0) return 0;
    let a = 0, b = 2000;
    for (let k = 0; k < 80; k++) { const x = (a + b) / 2; if (cont(x, m, op) > c) b = x; else a = x; }
    return (a + b) / 2;
  }

  // Contenido del tanque separado por gas.
  const tanque = (P, m, op) => { const c = cont(P, m, op); return { o2: m.o2 * c, he: m.he * c, n2: m.n2 * c }; };
  const total = (n) => n.o2 + n.he + n.n2;
  const comp = (n) => { const t = total(n); return t > 0 ? { o2: n.o2 / t, he: n.he / t, n2: n.n2 / t } : { ...GASES.aire }; };
  const pTanque = (n, op) => presion(total(n), comp(n), op);
  const sumar = (n, gas, a) => ({ o2: n.o2 + gas.o2 * a, he: n.he + gas.he * a, n2: n.n2 + gas.n2 * a });

  /** Pasa gas de UNA botella fuente al tanque por igualación, hasta aObjetivo como mucho. */
  function igualar(n, vt, gas, fuente, aObjetivo, op) {
    const c0 = cont(fuente.p, gas, op) * fuente.v;
    const pFuente = (a) => presion((c0 - a * vt) / fuente.v, gas, op);
    const dif = (a) => pTanque(sumar(n, gas, a), op) - pFuente(a); // creciente con a
    let a;
    if (dif(aObjetivo) <= 0) a = aObjetivo;
    else if (dif(0) >= 0) a = 0;
    else {
      let lo = 0, hi = aObjetivo;
      for (let k = 0; k < 70; k++) { const m = (lo + hi) / 2; if (dif(m) > 0) hi = m; else lo = m; }
      a = lo;
    }
    return { a, pFuenteFinal: pFuente(a) };
  }

  /** Añade gas desde una fuente: booster/compresor (sin límite) o botellas por igualación (cascada). */
  function anadirDesde(n, vt, gasKey, fuente, aObjetivo, op) {
    const gas = GASES[gasKey];
    const botellas = (fuente && fuente.botellas) || [];
    const ps = botellas.map((b) => b.p);
    if (aObjetivo <= EPS) return { n, a: 0, completo: true, botellasFinal: ps };
    if (!fuente || fuente.modo !== "botellas") return { n: sumar(n, gas, aObjetivo), a: aObjetivo, completo: true, botellasFinal: ps };

    let falta = aObjetivo, nn = n;
    const orden = botellas.map((b, i) => i).sort((i, j) => botellas[i].p - botellas[j].p);
    const usos = [];
    for (const i of orden) {
      if (falta <= EPS) break;
      const r = igualar(nn, vt, gas, { p: ps[i], v: botellas[i].v }, falta, op);
      if (r.a > EPS) {
        usos.push({ botella: i, pAntes: ps[i], pDespues: r.pFuenteFinal, pTanque: pTanque(sumar(nn, gas, r.a), op) });
        nn = sumar(nn, gas, r.a); falta -= r.a; ps[i] = r.pFuenteFinal;
      }
    }
    return { n: nn, a: aObjetivo - falta, completo: falta <= aObjetivo * 1e-7 + EPS, botellasFinal: ps, usos };
  }

  function validarMezcla(o2, he, que) {
    if (!esNum(o2) || o2 < 0 || o2 > 1) return `El % de O₂ ${que} debe estar entre 0 y 100.`;
    if (!esNum(he) || he < 0 || he > 1) return `El % de He ${que} debe estar entre 0 y 100.`;
    if (o2 + he > 1 + EPS) return `O₂ + He ${que} no pueden sumar más de 100 %.`;
    return null;
  }

  /** Profundidad máxima operativa (m) para una ppO2 dada. */
  const mod = (fO2, ppO2) => (fO2 > 0 ? (ppO2 / fO2 - 1) * 10 : Infinity);

  /** Presión absoluta (bar) a una profundidad en metros de agua de mar (10 m = 1 bar). */
  const pAbs = (D) => D / 10 + 1;

  /**
   * EAD (profundidad equivalente en aire, para la descompresión): a qué profundidad el aire
   * tendría la misma presión parcial de N2.  EAD = (D + 10)·fN2 / 0,79 − 10
   */
  const ead = (m, D) => (D + 10) * m.n2 / 0.79 - 10;

  /**
   * END (profundidad narcótica equivalente).
   *  - O2 narcótico (convención habitual hoy: GUE, TDI…): END = (D + 10)·(1 − fHe) − 10
   *  - O2 no narcótico (solo cuenta el N2):                END = (D + 10)·fN2 / 0,79 − 10
   */
  const end = (m, D, o2Narcotico = true) =>
    o2Narcotico ? (D + 10) * (1 - m.he) - 10 : ead(m, D);

  /** Profundidad máxima para no pasar de una END dada. */
  const profundidadParaEND = (m, endMax, o2Narcotico = true) => {
    const factor = o2Narcotico ? 1 - m.he : m.n2 / 0.79;
    return factor > 0 ? (endMax + 10) / factor - 10 : Infinity;
  };

  /**
   * Densidad del gas respirado (g/L). Densidades en superficie de cada gas a 0 °C y 1 atm
   * (las de las tablas habituales; algo conservadoras con agua más templada):
   * O2 1,429 · N2 1,251 · He 0,1786.  Densidad = densidad en superficie × presión absoluta.
   * Referencia (Anthony y Mitchell, 2016): recomendado ≤ 5,2 g/L; máximo 6,2 g/L.
   */
  const DENSIDAD_SUP = { o2: 1.429, n2: 1.251, he: 0.1786 };
  const DENSIDAD_RECOMENDADA = 5.2, DENSIDAD_MAXIMA = 6.2;
  const densidadSuperficie = (m) => m.o2 * DENSIDAD_SUP.o2 + m.n2 * DENSIDAD_SUP.n2 + m.he * DENSIDAD_SUP.he;
  const densidad = (m, D) => densidadSuperficie(m) * pAbs(D);
  /** Profundidad a la que la mezcla alcanza una densidad dada. */
  const profundidadParaDensidad = (m, rho) => (rho / densidadSuperficie(m) - 1) * 10;
  /** "ok" | "ojo" (más de lo recomendado) | "mal" (por encima del máximo). Redondeado a décimas, como se lee. */
  const nivelDensidad = (rho, recomendada = DENSIDAD_RECOMENDADA, maxima = DENSIDAD_MAXIMA) => {
    const r = Math.round(rho * 10) / 10;
    return r > maxima ? "mal" : r > recomendada ? "ojo" : "ok";
  };

  /**
   * Mezcla sugerida («best mix») para una profundidad.
   * d: { prof (m), ppO2, endMax (m), densidad (g/L), o2Narcotico }
   *  - O2: el máximo que permite la ppO2 a esa profundidad (redondeado hacia abajo, en %).
   *  - He: el mínimo que cumple a la vez la END y la densidad (redondeado hacia arriba, en %).
   *  - N2: el resto.
   * Devuelve { o2, he, n2 (fracciones), heLimita: "end" | "densidad" | null, end, densidad, ppO2,
   *            hipoxica } o { error }.
   */
  function mejorMezcla({ prof, ppO2, endMax, densidad: dMax, o2Narcotico = true }) {
    if (!esNum(prof) || prof <= 0) return { error: "Pon la profundidad." };
    if (!esNum(ppO2) || ppO2 <= 0) return { error: "Pon la ppO₂." };
    if (!esNum(endMax) || endMax <= 0) return { error: "Pon la END máxima." };
    if (!esNum(dMax) || dMax <= 0) return { error: "Pon la densidad." };
    const P = pAbs(prof);
    const abajo = (x) => Math.floor(x * 100 + 1e-9) / 100, arriba = (x) => Math.ceil(x * 100 - 1e-9) / 100;
    const o2 = Math.min(1, abajo(ppO2 / P));
    if (o2 <= 0) return { error: "Con esa ppO₂ y esa profundidad no cabe oxígeno." };
    const heEnd = o2Narcotico ? 1 - (endMax + 10) / (prof + 10) : 1 - o2 - 0.79 * (endMax + 10) / (prof + 10);
    const S = DENSIDAD_SUP;
    const heDens = (o2 * S.o2 + (1 - o2) * S.n2 - dMax / P) / (S.n2 - S.he);
    let he = Math.max(0, arriba(heEnd), arriba(heDens));
    const heLimita = he <= 0 ? null : arriba(heDens) >= arriba(heEnd) ? "densidad" : "end";
    if (o2 + he > 1 + 1e-9) {
      return { error: "No hay mezcla que cumpla todo a esa profundidad: sube la END o la densidad, o baja la profundidad." };
    }
    he = Math.round(he * 100) / 100;
    const m = { o2, he, n2: Math.max(0, Math.round((1 - o2 - he) * 100) / 100) };
    return { ...m, heLimita, ppO2: o2 * P, end: end(m, prof, o2Narcotico), densidad: densidad(m, prof),
             hipoxica: o2 < 0.18 };
  }

  /** Datos de buceo de una mezcla a una profundidad. */
  const aProfundidad = (m, D, o2Narcotico = true) => ({
    ppO2: m.o2 * pAbs(D), ppN2: m.n2 * pAbs(D), ppHe: m.he * pAbs(D),
    end: end(m, D, o2Narcotico), ead: ead(m, D), densidad: densidad(m, D),
  });

  // ---------- Mezclas rápidas (botones configurables). Porcentajes 0–100. ----------
  const PRESETS_ORIGINALES = [
    { nombre: "Aire", o2: 21, he: 0 }, { nombre: "EAN32", o2: 32, he: 0 }, { nombre: "EAN36", o2: 36, he: 0 },
    { nombre: "EAN50", o2: 50, he: 0 }, { nombre: "O₂", o2: 100, he: 0 }, { nombre: "21/35", o2: 21, he: 35 },
    { nombre: "18/45", o2: 18, he: 45 }, { nombre: "15/55", o2: 15, he: 55 }, { nombre: "10/70", o2: 10, he: 70 },
  ];
  /** Nombre corto automático: "Aire", "O₂", "EAN32", "21/35". */
  const nombreCorto = (o2, he) => {
    const n = (x) => String(Math.round(x * 10) / 10).replace(".", ",");
    if (he > 0) return `${n(o2)}/${n(he)}`;
    if (Math.abs(o2 - 21) < 0.5) return "Aire";
    if (o2 >= 99.5) return "O₂";
    return `EAN${n(o2)}`;
  };
  const presets = {
    originales: () => PRESETS_ORIGINALES.map((p) => ({ ...p })),
    nombreCorto,
    /** Añade una mezcla rápida. Devuelve { lista } o { error }. */
    anadir(lista, { nombre, o2, he }) {
      he = esNum(he) ? he : 0;
      if (!esNum(o2) || o2 <= 0 || o2 > 100) return { error: "El O₂ debe estar entre 1 y 100 %." };
      if (he < 0 || he > 100) return { error: "El He debe estar entre 0 y 100 %." };
      if (o2 + he > 100 + EPS) return { error: "O₂ + He no pueden sumar más de 100 %." };
      if (lista.some((p) => Math.abs(p.o2 - o2) < 0.05 && Math.abs(p.he - he) < 0.05)) return { error: "Esa mezcla ya está en la lista." };
      const limpio = String(nombre ?? "").trim().slice(0, 16);
      return { lista: [...lista, { nombre: limpio || nombreCorto(o2, he), o2, he }] };
    },
    borrar: (lista, i) => lista.filter((p, k) => k !== i),
    /** Mueve una mezcla una posición (dir = -1 arriba, +1 abajo). */
    mover(lista, i, dir) {
      const j = i + dir;
      if (j < 0 || j >= lista.length) return lista;
      const l = [...lista];
      [l[i], l[j]] = [l[j], l[i]];
      return l;
    },
  };

  return {
    GASES, NOMBRES, mod, ead, end, profundidadParaEND, aProfundidad, presets,
    densidad, profundidadParaDensidad, nivelDensidad, DENSIDAD_RECOMENDADA, DENSIDAD_MAXIMA, mejorMezcla,

    /**
     * Planifica una mezcla por presiones parciales.
     * datos: { vTanque, pInicial, o2Inicial, heInicial, pFinal, o2Final, heFinal,
     *          orden: "he-o2" (defecto) | "o2-he", pTrabajo?, modelo?, tAmb?,
     *          fuentes: { he: { modo: "booster" | "botellas", botellas: [{p, v}] }, o2: {...},
     *                     aire: { modo: "compresor" | "botellas", botellas: [...] } } }
     * @returns { ok, vaciar, pasos, mezclaResultante, pResultante, avisos } o { error }
     */
    planificar(d) {
      if (!esNum(d.vTanque) || d.vTanque <= 0) return { error: "Pon el volumen de la botella." };
      if (!esNum(d.pInicial) || d.pInicial < 0) return { error: "Pon la presión actual de la botella (0 si está vacía)." };
      if (!esNum(d.pFinal) || d.pFinal <= 0) return { error: "Pon la presión final que quieres." };
      const e1 = validarMezcla(d.o2Inicial, d.heInicial || 0, "actual"); if (e1) return { error: e1 };
      const e2 = validarMezcla(d.o2Final, d.heFinal || 0, "objetivo"); if (e2) return { error: e2 };
      if (d.o2Final <= 0) return { error: "La mezcla objetivo necesita algo de O₂." };

      const op = opciones(d);
      const mi = mezcla(d.o2Inicial, d.heInicial || 0), mf = mezcla(d.o2Final, d.heFinal || 0);
      const cf = tanque(d.pFinal, mf, op);
      const necesidades = (P0) => {
        const n0 = tanque(P0, mi, op);
        const aire = (cf.n2 - n0.n2) / GASES.aire.n2;
        return { n0, he: cf.he - n0.he, aire, o2: cf.o2 - n0.o2 - GASES.aire.o2 * aire };
      };
      const valido = (x) => x.he >= -1e-9 && x.o2 >= -1e-9 && x.aire >= -1e-9;

      let pInicio = d.pInicial, nec = necesidades(pInicio), vaciar = null;
      if (!valido(nec)) {
        if (!valido(necesidades(0))) {
          return { error: "Con aire como relleno no se puede hacer esta mezcla: lleva poco O₂ para el nitrógeno que tiene. Sube el % de He o el de O₂." };
        }
        let a = 0, b = pInicio;
        for (let k = 0; k < 60; k++) { const m = (a + b) / 2; if (valido(necesidades(m))) a = m; else b = m; }
        pInicio = Math.floor(a);      // redondeo hacia abajo: siempre del lado seguro
        nec = necesidades(pInicio);
        vaciar = pInicio;
      }
      for (const g of ["he", "o2", "aire"]) nec[g] = Math.max(0, nec[g]);

      const orden = d.orden === "o2-he" ? ["o2", "he", "aire"] : ["he", "o2", "aire"];
      const fuentes = d.fuentes || {};
      let n = nec.n0, ok = true;
      const pasos = [];
      for (const g of orden) {
        const aObj = nec[g];
        if (aObj <= 1e-6) continue;
        const pAntes = pTanque(n, op);
        const fuente = fuentes[g] || { modo: g === "aire" ? "compresor" : "booster" };
        const r = anadirDesde(n, d.vTanque, g, fuente, aObj, op);
        n = r.n;
        const paso = { gas: g, pAntes, pDespues: pTanque(n, op), litros: r.a * d.vTanque, completo: r.completo,
                       modo: fuente.modo || "booster", botellasFinal: r.botellasFinal, usos: r.usos || [],
                       faltanLitros: (aObj - r.a) * d.vTanque };
        if (!r.completo) {
          // ¿A qué presión tendría que estar la botella fuente más llena para conseguirlo?
          const bs = fuente.botellas;
          const k = bs.reduce((m, b, i) => (b.p > bs[m].p ? i : m), 0);
          const nAntes = sumar(n, GASES[g], -r.a);
          const llega = (p) => anadirDesde(nAntes, d.vTanque, g, { ...fuente, botellas: bs.map((b, i) => (i === k ? { ...b, p } : b)) }, aObj, op).completo;
          if (llega(450)) {
            let lo = bs[k].p, hi = 450;
            for (let it = 0; it < 50; it++) { const m = (lo + hi) / 2; if (llega(m)) hi = m; else lo = m; }
            paso.pNecesaria = { botella: k, p: hi };
          } else paso.pNecesaria = { botella: k, imposible: true };
          paso.pObjetivo = pTanque(sumar(nAntes, GASES[g], aObj), op);
          ok = false;
          pasos.push(paso);
          break;
        }
        pasos.push(paso);
      }

      const mezclaResultante = comp(n);
      const avisos = [];
      if (d.pTrabajo > 0 && d.pFinal > d.pTrabajo) avisos.push(`La presión final (${Math.round(d.pFinal)} bar) supera la presión de trabajo de la botella (${Math.round(d.pTrabajo)} bar).`);
      const o2Paso = pasos.find((p) => p.gas === "o2");
      if (o2Paso && mezclaResultante.o2 > 0.4) avisos.push("Mezcla con más de 40 % de O₂: la botella y la grifería deben estar limpias para oxígeno.");
      if (d.o2Final < 0.18) avisos.push(`Mezcla hipóxica (${Math.round(d.o2Final * 100)} % O₂): no respirable en superficie.`);
      return { ok, vaciar, pasos, mezclaResultante, pResultante: pTanque(n, op), avisos,
               mod14: mod(mf.o2, 1.4), mod16: mod(mf.o2, 1.6) };
    },

    /**
     * ¿Qué mezcla me sale? Partiendo de lo que hay en la botella, se añaden gases hasta ciertas presiones.
     * datos: { pInicial, o2Inicial, heInicial, adiciones: [{ o2, he, hasta }], modelo?, tAmb? }
     * @returns { etapas: [{ pDespues, mezcla }], mezcla, mod14, mod16 } o { error }
     */
    resultado(d) {
      if (!esNum(d.pInicial) || d.pInicial < 0) return { error: "Pon la presión actual de la botella (0 si está vacía)." };
      const e1 = validarMezcla(d.o2Inicial, d.heInicial || 0, "actual"); if (e1) return { error: e1 };
      const op = opciones(d);
      let n = tanque(d.pInicial, mezcla(d.o2Inicial, d.heInicial || 0), op);
      const etapas = [];
      for (const [i, ad] of (d.adiciones || []).entries()) {
        const e = validarMezcla(ad.o2, ad.he || 0, `del gas ${i + 1}`); if (e) return { error: e };
        const p0 = pTanque(n, op);
        if (!esNum(ad.hasta) || ad.hasta <= p0 + 1e-6) return { error: `El paso ${i + 1} debe subir la presión por encima de ${Math.round(p0 * 10) / 10} bar.` };
        const gas = mezcla(ad.o2, ad.he || 0);
        let lo = 0, hi = cont(ad.hasta, GASES.he, op) * 3 + 10;
        for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (pTanque(sumar(n, gas, m), op) > ad.hasta) hi = m; else lo = m; }
        n = sumar(n, gas, (lo + hi) / 2);
        etapas.push({ pDespues: ad.hasta, mezcla: comp(n) });
      }
      if (!etapas.length) return { error: "Añade al menos un gas." };
      const m = comp(n);
      return { etapas, mezcla: m, mod14: mod(m.o2, 1.4), mod16: mod(m.o2, 1.6) };
    },
  };
})();

if (typeof module !== "undefined") module.exports = Mezclas;
