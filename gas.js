// Lógica de cálculo de Vitorio Gas Blender App (sin interfaz).
// Presiones en bar, volúmenes en litros, temperaturas en °C.
//
// Opciones comunes que aceptan todas las funciones de trasvase (dentro de los datos):
//   modelo:    "ideal" (por defecto) o "real" (corrige con el factor de compresibilidad Z)
//   tAmb:      temperatura ambiente / de las botellas en reposo (°C, por defecto 20)
//   tBotella:  temperatura de la botella destino al cerrar el grifo (°C, opcional).
//              Si se da, la botella se llena "en caliente" y al enfriarse a tAmb pierde presión.
//   mezcla:    fracciones { o2, n2, he } del gas (por defecto aire)
//
// Idea clave: lo que se conserva no es la presión sino la CANTIDAD de gas. Se mide como
// "contenido" = litros de gas por litro de botella (equivale a la presión en un gas ideal a 20 °C).

// ---------- Factor de compresibilidad Z (datos de NIST WebBook) ----------
// Z de cada gas puro a 0, 20 y 40 °C, de 0 a 350 bar cada 25 bar.
const TABLAS_Z = {
  temps: [0, 20, 40],
  paso: 25,
  o2: [
    [1.0000, 0.9768, 0.9557, 0.9372, 0.9221, 0.9109, 0.9040, 0.9016, 0.9037, 0.9100, 0.9201, 0.9336, 0.9499, 0.9686, 0.9892],
    [1.0000, 0.9834, 0.9687, 0.9562, 0.9465, 0.9397, 0.9362, 0.9360, 0.9391, 0.9453, 0.9544, 0.9661, 0.9802, 0.9963, 1.0140],
    [1.0000, 0.9884, 0.9784, 0.9704, 0.9646, 0.9612, 0.9602, 0.9618, 0.9659, 0.9724, 0.9812, 0.9920, 1.0048, 1.0191, 1.0350]],
  n2: [
    [1.0000, 0.9904, 0.9845, 0.9826, 0.9848, 0.9913, 1.0019, 1.0162, 1.0338, 1.0545, 1.0776, 1.1028, 1.1298, 1.1582, 1.1878],
    [1.0000, 0.9954, 0.9940, 0.9957, 1.0008, 1.0091, 1.0205, 1.0348, 1.0518, 1.0711, 1.0924, 1.1155, 1.1401, 1.1659, 1.1927],
    [1.0000, 0.9992, 1.0010, 1.0055, 1.0125, 1.0222, 1.0343, 1.0487, 1.0652, 1.0835, 1.1036, 1.1250, 1.1478, 1.1716, 1.1963]],
  he: [
    [1.0000, 1.0131, 1.0261, 1.0391, 1.0520, 1.0648, 1.0775, 1.0902, 1.1028, 1.1153, 1.1278, 1.1402, 1.1526, 1.1649, 1.1771],
    [1.0000, 1.0121, 1.0242, 1.0362, 1.0481, 1.0600, 1.0718, 1.0835, 1.0952, 1.1068, 1.1183, 1.1298, 1.1413, 1.1527, 1.1640],
    [1.0000, 1.0113, 1.0225, 1.0337, 1.0447, 1.0558, 1.0667, 1.0777, 1.0885, 1.0993, 1.1101, 1.1208, 1.1314, 1.1420, 1.1526]],
};
const AIRE = { o2: 0.209, n2: 0.791, he: 0 };
const T_REF = 20;      // °C: a esta temperatura, en gas ideal, contenido = presión
const P_MAX = 2000;    // bar: límite de búsqueda

/** Z de un gas puro: interpolación lineal en presión y temperatura (extrapola fuera de tabla). */
function zPuro(gas, P, T) {
  const tabla = TABLAS_Z[gas], paso = TABLAS_Z.paso, n = tabla[0].length;
  const i = Math.min(Math.max(Math.floor(P / paso), 0), n - 2);
  const fp = P / paso - i;
  const enFila = (fila) => fila[i] + (fila[i + 1] - fila[i]) * fp;
  const j = T <= TABLAS_Z.temps[1] ? 0 : 1;
  const ft = (T - TABLAS_Z.temps[j]) / (TABLAS_Z.temps[j + 1] - TABLAS_Z.temps[j]);
  const z0 = enFila(tabla[j]), z1 = enFila(tabla[j + 1]);
  return z0 + (z1 - z0) * ft;
}

/** Contenido de gas por litro de botella (litros de gas "libre" a 1 bar y 20 °C, aprox.). */
function contenido(P, T, modelo, mezcla) {
  if (P <= 0) return 0;
  const z = modelo === "real" ? GasCalc.Z(P, T, mezcla) : 1;
  return (P / z) * (T_REF + 273.15) / (T + 273.15);
}

/** Busca por bisección el x en [a, b] con f(x) = 0, siendo f creciente. */
function biseccion(f, a, b) {
  for (let k = 0; k < 80; k++) {
    const m = (a + b) / 2;
    if (f(m) > 0) b = m; else a = m;
  }
  return (a + b) / 2;
}

/** Prepara las funciones de contenido según las opciones de los datos. */
function preparar(d) {
  const modelo = d.modelo === "real" ? "real" : "ideal";
  const mezcla = d.mezcla || AIRE;
  const tAmb = esNumero(d.tAmb) ? d.tAmb : T_REF;
  const tBot = esNumero(d.tBotella) ? d.tBotella : tAmb;
  const cA = (p) => contenido(p, tAmb, modelo, mezcla);   // botella a temperatura ambiente
  const cB = (p) => contenido(p, tBot, modelo, mezcla);   // botella destino al cerrar (caliente)
  return {
    cA, cB, tAmb, tBot,
    invA: (c) => (c <= 0 ? 0 : biseccion((p) => cA(p) - c, 0, P_MAX)),
    invB: (c) => (c <= 0 ? 0 : biseccion((p) => cB(p) - c, 0, P_MAX)),
    opciones: { modelo, mezcla, tAmb: d.tAmb, tBotella: d.tBotella },
  };
}

const GasCalc = {
  /** Factor de compresibilidad de una mezcla (regla lineal de Amagat). */
  Z(P, T = T_REF, mezcla = AIRE) {
    const total = (mezcla.o2 || 0) + (mezcla.n2 || 0) + (mezcla.he || 0) || 1;
    let z = 0;
    for (const g of ["o2", "n2", "he"]) if (mezcla[g]) z += (mezcla[g] / total) * zPuro(g, P, T);
    return z;
  },

  /** Litros de gas por litro de botella a una presión y temperatura. */
  contenido(P, T = T_REF, modelo = "ideal", mezcla = AIRE) { return contenido(P, T, modelo, mezcla); },

  /**
   * Presión que marcará el manómetro de una botella a otra temperatura (mismo gas dentro).
   * Sirve para: "si la quiero a 200 bar en frío, ¿a cuánto cierro en caliente?".
   */
  presionATemperatura(P, tDesde, tHasta, modelo = "ideal", mezcla = AIRE) {
    const c = contenido(P, tDesde, modelo, mezcla);
    return biseccion((p) => contenido(p, tHasta, modelo, mezcla) - c, 0, P_MAX);
  },

  /**
   * Trasvase simple de una nodriza a una botella destino.
   * pObjetivo es opcional: si no se da (vacío/NaN), se deja igualar del todo (estado "igualado").
   * Presiones de salida "en frío" (a tAmb); pDestinoCaliente es lo que marca el manómetro al cerrar.
   * @returns objeto con el resultado o { error: "mensaje" }
   */
  trasvaseSimple(datos) {
    let { pNodriza, vNodriza, pDestino, vDestino, pObjetivo, pTrabajo } = datos;
    const sinObjetivo = !esNumero(pObjetivo);
    if (sinObjetivo) pObjetivo = Infinity;
    const nums = [pNodriza, vNodriza, pDestino, vDestino];
    if (nums.some((n) => !esNumero(n))) return { error: "Rellena todos los campos." };
    if (vNodriza <= 0 || vDestino <= 0) return { error: "Los volúmenes deben ser mayores que 0." };
    if (pNodriza < 0 || pDestino < 0 || pObjetivo < 0) return { error: "Las presiones no pueden ser negativas." };
    if (esNumero(datos.tAmb) && (datos.tAmb < -30 || datos.tAmb > 60)) return { error: "La temperatura ambiente debe estar entre −30 y 60 °C." };
    if (esNumero(datos.tBotella) && (datos.tBotella < -30 || datos.tBotella > 90)) return { error: "La temperatura de la botella debe estar entre −30 y 90 °C." };

    const avisos = [];
    if (!sinObjetivo && pTrabajo > 0 && pObjetivo > pTrabajo) {
      avisos.push(`El objetivo (${r(pObjetivo)} bar) supera la presión de trabajo de la botella (${r(pTrabajo)} bar).`);
    }

    if (pObjetivo <= pDestino) {
      return { estado: "yaLleno", pDestinoFinal: pDestino, pDestinoCaliente: pDestino, pNodrizaFinal: pNodriza,
               litros: 0, faltan: 0, avisos };
    }
    if (pDestino >= pNodriza) {
      return { estado: "sinTrasvase", pDestinoFinal: pDestino, pDestinoCaliente: pDestino, pNodrizaFinal: pNodriza,
               litros: 0, faltan: sinObjetivo ? 0 : pObjetivo - pDestino, avisos };
    }

    const { cA, cB, invA, invB } = preparar(datos);
    // Igualación: la nodriza está a temperatura ambiente y la botella destino a tBotella.
    const total = vNodriza * cA(pNodriza) + vDestino * cA(pDestino);
    const pEquilibrio = biseccion((p) => vNodriza * cA(p) + vDestino * cB(p) - total, 0, P_MAX);
    const pEquilibrioFrio = invA(cB(pEquilibrio));

    if (pObjetivo <= pEquilibrioFrio + 1e-9) {
      // Se corta el trasvase al llegar al objetivo (en frío).
      const litros = (cA(pObjetivo) - cA(pDestino)) * vDestino;
      return { estado: "alcanzado", pEquilibrio, pDestinoFinal: pObjetivo, pDestinoCaliente: invB(cA(pObjetivo)),
               pNodrizaFinal: invA(cA(pNodriza) - litros / vNodriza), litros, faltan: 0, avisos };
    }
    const litros = (cB(pEquilibrio) - cA(pDestino)) * vDestino;
    return { estado: sinObjetivo ? "igualado" : "noAlcanzado", pEquilibrio,
             pDestinoFinal: pEquilibrioFrio, pDestinoCaliente: pEquilibrio, pNodrizaFinal: pEquilibrio,
             litros, faltan: sinObjetivo ? 0 : pObjetivo - pEquilibrioFrio, avisos };
  },

  /**
   * Cargas sucesivas: con una misma nodriza se llenan, una tras otra, botellas
   * destino iguales (mismo volumen y misma presión inicial).
   * Se para cuando una carga sube el destino menos de `gananciaMinima` bar.
   * @returns { filas: [...], completas } o { error }
   */
  tablaCargas(datos, { gananciaMinima = 10, maxFilas = 30 } = {}) {
    const primera = this.trasvaseSimple(datos);
    if (primera.error) return primera;

    const filas = [];
    let pNodriza = datos.pNodriza;
    while (filas.length < maxFilas) {
      const x = this.trasvaseSimple({ ...datos, pNodriza });
      if (!HAY_TRASVASE.includes(x.estado)) break;
      if (x.pDestinoFinal - datos.pDestino < gananciaMinima) break;
      filas.push({
        n: filas.length + 1,
        pNodrizaAntes: pNodriza,
        pDestinoFinal: x.pDestinoFinal,
        pNodrizaFinal: x.pNodrizaFinal,
        completa: x.estado === "alcanzado",
      });
      pNodriza = x.pNodrizaFinal;
    }
    return { filas, completas: filas.filter((f) => f.completa).length, pNodrizaFinal: pNodriza };
  },

  /**
   * Trasvase en cascada: varias nodrizas, una botella destino.
   * Se usan de MENOR a MAYOR presión (así se aprovecha más gas de cada una);
   * se salta las que no tienen más presión que el destino y se para al llegar al objetivo.
   * Sin objetivo, deja igualar con todas las nodrizas útiles (estado "igualado").
   * @param nodrizas  [{ p, v }]  presión (bar) y volumen (L) de cada nodriza
   * @returns { estado, pasos: [...], nodrizasFinal: [presiones], pDestinoFinal, pDestinoCaliente, litros, faltan, avisos } o { error }
   */
  cascada(datos) {
    let { nodrizas, pDestino, vDestino, pObjetivo, pTrabajo } = datos;
    if (!Array.isArray(nodrizas) || nodrizas.length === 0) return { error: "Añade al menos una nodriza." };
    const opciones = preparar(datos).opciones;
    for (const n of nodrizas) {
      const comp = this.trasvaseSimple({ ...opciones, pNodriza: n.p, vNodriza: n.v, pDestino, vDestino, pObjetivo, pTrabajo });
      if (comp.error) return comp;
    }
    const sinObjetivo = !esNumero(pObjetivo);
    if (sinObjetivo) pObjetivo = Infinity;
    const avisos = this.trasvaseSimple({ ...opciones, pNodriza: nodrizas[0].p, vNodriza: nodrizas[0].v,
                                         pDestino, vDestino, pObjetivo, pTrabajo }).avisos;

    const orden = nodrizas.map((n, i) => i).sort((a, b) => nodrizas[a].p - nodrizas[b].p);
    const nodrizasFinal = nodrizas.map((n) => n.p);
    const pasos = [];
    let pD = pDestino, pDCaliente = pDestino;
    for (const i of orden) {
      if (pD >= pObjetivo) break;
      if (nodrizasFinal[i] <= pD) continue;
      const x = this.trasvaseSimple({ ...opciones, pNodriza: nodrizasFinal[i], vNodriza: nodrizas[i].v,
                                      pDestino: pD, vDestino, pObjetivo });
      if (!HAY_TRASVASE.includes(x.estado)) continue;
      pasos.push({ nodriza: i, pNodrizaAntes: nodrizasFinal[i], pNodrizaFinal: x.pNodrizaFinal,
                   pDestinoAntes: pD, pDestinoFinal: x.pDestinoFinal, pDestinoCaliente: x.pDestinoCaliente,
                   corta: x.estado === "alcanzado" });
      nodrizasFinal[i] = x.pNodrizaFinal;
      pD = x.pDestinoFinal;
      pDCaliente = x.pDestinoCaliente;
    }

    let estado;
    if (pDestino >= pObjetivo) estado = "yaLleno";
    else if (pasos.length === 0) estado = "sinTrasvase";
    else if (sinObjetivo) estado = "igualado";
    else if (pD >= pObjetivo - 1e-9) estado = "alcanzado";
    else estado = "noAlcanzado";

    if (sinObjetivo && pTrabajo > 0 && pD > pTrabajo + 1e-9) {
      avisos.push(`La botella quedaría a ${r(pD)} bar, por encima de su presión de trabajo (${r(pTrabajo)} bar). Cierra antes.`);
    }

    const { cA } = preparar(datos);
    return { estado, pasos, nodrizasFinal, pDestinoFinal: pD, pDestinoCaliente: pDCaliente,
             litros: (cA(pD) - cA(pDestino)) * vDestino,
             faltan: sinObjetivo ? 0 : Math.max(0, pObjetivo - pD), avisos };
  },

  /**
   * Cálculo inverso: si con las nodrizas actuales no se llega al objetivo, ¿a qué presión
   * tendría que estar la nodriza más llena para conseguirlo?
   * @returns null si no aplica, { nodriza, p } con la presión necesaria, o { nodriza, imposible: true }
   */
  presionNecesaria(datos, { pLimite = 450 } = {}) {
    if (!esNumero(datos.pObjetivo)) return null;
    const x = this.cascada(datos);
    if (x.error || x.estado !== "noAlcanzado") return null;
    const k = datos.nodrizas.reduce((m, n, i) => (n.p > datos.nodrizas[m].p ? i : m), 0);
    const llega = (p) => this.cascada({ ...datos, nodrizas: datos.nodrizas.map((n, i) => (i === k ? { ...n, p } : n)) })
                             .estado === "alcanzado";
    if (!llega(pLimite)) return { nodriza: k, imposible: true };
    let a = Math.max(datos.nodrizas[k].p, datos.pDestino), b = pLimite;
    for (let it = 0; it < 60; it++) { const m = (a + b) / 2; if (llega(m)) b = m; else a = m; }
    return { nodriza: k, p: b };
  },

  /**
   * Cargas sucesivas en cascada: botellas destino iguales, una tras otra, con las mismas nodrizas.
   */
  tablaCascada(datos, { gananciaMinima = 10, maxFilas = 30 } = {}) {
    const primera = this.cascada(datos);
    if (primera.error) return primera;

    const filas = [];
    let presiones = datos.nodrizas.map((n) => n.p);
    while (filas.length < maxFilas) {
      const nodrizas = datos.nodrizas.map((n, i) => ({ p: presiones[i], v: n.v }));
      const x = this.cascada({ ...datos, nodrizas });
      if (!HAY_TRASVASE.includes(x.estado)) break;
      if (x.pDestinoFinal - datos.pDestino < gananciaMinima) break;
      filas.push({ n: filas.length + 1, pDestinoFinal: x.pDestinoFinal,
                   nodrizasFinal: x.nodrizasFinal, completa: x.estado === "alcanzado" });
      presiones = x.nodrizasFinal;
    }
    return { filas, completas: filas.filter((f) => f.completa).length, nodrizasFinal: presiones };
  },

  /**
   * Código de colores de una carga según la presión final de la botella.
   * ≥ 150 bar verde · 120–150 amarillo · < 120 rojo.
   */
  UMBRAL_VERDE: 150,
  UMBRAL_AMARILLO: 120,
  colorCarga(p) {
    if (p >= this.UMBRAL_VERDE - 1e-9) return "verde";
    if (p >= this.UMBRAL_AMARILLO - 1e-9) return "amarillo";
    return "rojo";
  },
};

const HAY_TRASVASE = ["alcanzado", "noAlcanzado", "igualado"];
function esNumero(n) { return typeof n === "number" && isFinite(n); }
function r(n) { return Math.round(n * 10) / 10; }

if (typeof module !== "undefined") module.exports = GasCalc;
