// Análisis de costes de carga: centro de buceo vs. trasvase en casa desde nodrizas. Sin interfaz.
// Fracciones de gas de 0 a 1, presiones en bar, volúmenes en litros, precios en euros.
//
// Cómo cobra el centro (lo que se ha acordado):
//  - Aire: precio fijo por carga (de tu botella, o de cada nodriza).
//  - O2 y He: por litros (€ por 1000 L).  Una mezcla en el centro = carga de aire + O2 y He por litros.
// En casa:
//  - El aire sale de las nodrizas: su coste es lo que cuesta cargarlas en el centro, repartido entre
//    todas las cargas (e inmersiones) que dan hasta que ya no llenan lo suficiente.
//  - El O2 y el He se pagan por litros igual que en el centro.

const Costes = (() => {
  const G = typeof GasCalc !== "undefined" ? GasCalc : require("./gas.js");
  const M = typeof Mezclas !== "undefined" ? Mezclas : require("./mezclas.js");
  const esNum = (n) => typeof n === "number" && isFinite(n);
  const AIRE = { o2: 0.209, he: 0 };
  const MAX_CARGAS = 60;

  const esAire = (o2, he) => he < 0.001 && Math.abs(o2 - 0.209) < 0.006;

  /**
   * Gas que se gasta en una inmersión.
   *  { modo: "bar", bar }                   → bar por inmersión (directo)
   *  { modo: "perfil", sac, prof, min }     → SAC (L/min en superficie) × presión absoluta media × minutos
   * @returns { bar, litros } o { error }
   */
  function gastoInmersion(c, vBotella) {
    if (!c) return { error: "Indica cuánto gas gastas por inmersión." };
    if (c.modo === "perfil") {
      if (!esNum(c.sac) || c.sac <= 0) return { error: "Pon tu consumo en superficie (L/min)." };
      if (!esNum(c.prof) || c.prof < 0) return { error: "Pon la profundidad media." };
      if (!esNum(c.min) || c.min <= 0) return { error: "Pon los minutos de inmersión." };
      const litros = c.sac * (1 + c.prof / 10) * c.min;
      return { litros, bar: litros / vBotella };
    }
    if (!esNum(c.bar) || c.bar <= 0) return { error: "Pon los bar que gastas por inmersión." };
    return { bar: c.bar, litros: c.bar * vBotella };
  }

  /** Inmersiones completas que da una botella cargada a pCarga, guardando la reserva. */
  const inmersiones = (pCarga, reserva, bar) => Math.max(0, Math.floor((pCarga - reserva) / bar + 1e-9));

  /**
   * Cargas sucesivas de aire desde las nodrizas (en cascada), buceando entre carga y carga.
   * La botella llega a cada carga con lo que le sobró de la anterior.
   * Se para cuando una carga no da para ninguna inmersión.
   */
  function simularCasa(d, bar) {
    let presiones = Array.from({ length: d.nodriza.cantidad }, () => d.nodriza.p);
    let pBotella = d.reserva;
    const cargas = [];
    let litros = 0, total = 0;
    while (cargas.length < MAX_CARGAS) {
      const x = G.cascada({
        nodrizas: presiones.map((p) => ({ p, v: d.nodriza.v })),
        pDestino: pBotella, vDestino: d.vBotella, pObjetivo: d.pCarga, modelo: d.modelo,
      });
      if (x.error || !["alcanzado", "noAlcanzado", "igualado"].includes(x.estado)) break;
      const n = inmersiones(x.pDestinoFinal, d.reserva, bar);
      if (n < 1) break;
      cargas.push({ n: cargas.length + 1, pAntes: pBotella, pFinal: x.pDestinoFinal, inmersiones: n,
                    completa: x.estado === "alcanzado" });
      litros += x.litros;
      total += n;
      presiones = x.nodrizasFinal;
      pBotella = x.pDestinoFinal - n * bar;
    }
    return { cargas, inmersiones: total, litros, nodrizasFinal: presiones };
  }

  /**
   * Análisis completo.
   * d: { vBotella, pCarga, reserva, consumo, o2, he, modelo,
   *      precios: { cargaAire, o2, he, cargaNodriza },   (cargaAire/cargaNodriza: € por carga; o2/he: € por 1000 L)
   *      nodriza: { v, p, cantidad } | null }
   * @returns { gasto, inmersionesCarga, mezcla, centro, casa, ahorro } o { error }
   */
  function analizar(d) {
    if (!esNum(d.vBotella) || d.vBotella <= 0) return { error: "Pon el volumen de tu botella." };
    if (!esNum(d.pCarga) || d.pCarga <= 0) return { error: "Pon la presión a la que cargas tu botella." };
    if (!esNum(d.reserva) || d.reserva < 0) return { error: "Pon la reserva (presión con la que terminas)." };
    if (d.reserva >= d.pCarga) return { error: "La reserva tiene que ser menor que la presión de carga." };
    const o2 = esNum(d.o2) ? d.o2 : AIRE.o2, he = esNum(d.he) ? d.he : 0;
    const gasto = gastoInmersion(d.consumo, d.vBotella);
    if (gasto.error) return gasto;
    const N = inmersiones(d.pCarga, d.reserva, gasto.bar);
    if (N < 1) return { error: `Con una carga a ${Math.round(d.pCarga)} bar no te llega para una inmersión (gastas ${Math.round(gasto.bar)} bar y guardas ${Math.round(d.reserva)} de reserva).`, gasto };

    const p = d.precios || {};
    const aire = esAire(o2, he);
    const avisos = [];

    // Gases que hay que añadir para volver a cargar la mezcla (la botella llega con lo que sobra).
    let litros = { o2: 0, he: 0, aire: 0 };
    const pSobra = d.pCarga - N * gasto.bar;
    if (!aire) {
      const plan = M.planificar({ vTanque: d.vBotella, pInicial: pSobra, o2Inicial: o2, heInicial: he,
                                  pFinal: d.pCarga, o2Final: o2, heFinal: he, modelo: d.modelo });
      if (plan.error) return { error: plan.error };
      for (const paso of plan.pasos) litros[paso.gas] += paso.litros;
    }
    const precioGases = (l) => (l.o2 / 1000) * (p.o2 || 0) + (l.he / 1000) * (p.he || 0);
    if (!aire && litros.o2 > 0 && !esNum(p.o2)) avisos.push("Falta el precio del O₂: no se ha contado.");
    if (!aire && litros.he > 0 && !esNum(p.he)) avisos.push("Falta el precio del He: no se ha contado.");

    // --- Centro ---
    let centro = null;
    if (esNum(p.cargaAire)) {
      const coste = p.cargaAire + (aire ? 0 : precioGases(litros));
      centro = { coste, inmersiones: N, porInmersion: coste / N };
    }

    // --- Casa (nodrizas) ---
    let casa = null;
    const nz = d.nodriza;
    if (nz && esNum(nz.v) && nz.v > 0 && esNum(nz.p) && nz.p > 0 && esNum(nz.cantidad) && nz.cantidad >= 1) {
      const sim = simularCasa({ ...d, nodriza: { ...nz, cantidad: Math.floor(nz.cantidad) } }, gasto.bar);
      const costeNodrizas = esNum(p.cargaNodriza) ? p.cargaNodriza * Math.floor(nz.cantidad) : null;
      if (!sim.cargas.length) {
        casa = { cargas: [], inmersiones: 0, sinCargas: true };
      } else {
        const eurosLitro = costeNodrizas !== null && sim.litros > 0 ? costeNodrizas / sim.litros : null;
        casa = { ...sim, costeNodrizas, eurosMilLitros: eurosLitro !== null ? eurosLitro * 1000 : null };
        if (eurosLitro !== null) {
          if (aire) {
            casa.porInmersion = costeNodrizas / sim.inmersiones;
          } else {
            // Mezcla: el aire de relleno sale de las nodrizas (a su coste por litro); O2 y He por litros.
            casa.costeCarga = litros.aire * eurosLitro + precioGases(litros);
            casa.porInmersion = casa.costeCarga / N;
          }
        }
      }
    }

    const ahorro = centro && casa && esNum(casa.porInmersion)
      ? { porInmersion: centro.porInmersion - casa.porInmersion,
          porciento: (1 - casa.porInmersion / centro.porInmersion) * 100 }
      : null;

    return { gasto, inmersionesCarga: N, pSobra, aire, litros, centro, casa, ahorro, avisos };
  }

  const api = { gastoInmersion, inmersiones, simularCasa, analizar, esAire };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  return api;
})();
