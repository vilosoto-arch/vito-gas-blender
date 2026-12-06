// Pruebas de la lógica: ejecutar con  node --test tests/gas.test.js
const test = require("node:test");
const assert = require("node:assert");
const G = require("../gas.js");

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

test("no se alcanza el objetivo: queda en equilibrio", () => {
  const x = G.trasvaseSimple({ pNodriza: 200, vNodriza: 50, pDestino: 50, vDestino: 12, pObjetivo: 200 });
  assert.equal(x.estado, "noAlcanzado");
  near(x.pEquilibrio, (200 * 50 + 50 * 12) / 62);
  near(x.pDestinoFinal, x.pNodrizaFinal);
  near(x.faltan, 200 - x.pEquilibrio);
});

test("se alcanza el objetivo y se corta antes del equilibrio", () => {
  const x = G.trasvaseSimple({ pNodriza: 230, vNodriza: 50, pDestino: 50, vDestino: 12, pObjetivo: 150 });
  assert.equal(x.estado, "alcanzado");
  near(x.litros, 1200);
  near(x.pNodrizaFinal, 230 - 1200 / 50); // 206
});

test("el gas total se conserva", () => {
  const x = G.trasvaseSimple({ pNodriza: 180, vNodriza: 15, pDestino: 30, vDestino: 15, pObjetivo: 200 });
  near(180 * 15 + 30 * 15, x.pNodrizaFinal * 15 + x.pDestinoFinal * 15);
  near(x.pDestinoFinal, 105);
});

test("destino con más presión que la nodriza", () => {
  assert.equal(G.trasvaseSimple({ pNodriza: 40, vNodriza: 50, pDestino: 60, vDestino: 12, pObjetivo: 200 }).estado, "sinTrasvase");
});

test("destino ya lleno", () => {
  assert.equal(G.trasvaseSimple({ pNodriza: 200, vNodriza: 50, pDestino: 210, vDestino: 12, pObjetivo: 200 }).estado, "yaLleno");
});

test("errores y avisos", () => {
  assert.ok(G.trasvaseSimple({ pNodriza: NaN, vNodriza: 50, pDestino: 0, vDestino: 12, pObjetivo: 200 }).error);
  assert.ok(G.trasvaseSimple({ pNodriza: 200, vNodriza: 0, pDestino: 0, vDestino: 12, pObjetivo: 200 }).error);
  const x = G.trasvaseSimple({ pNodriza: 300, vNodriza: 50, pDestino: 0, vDestino: 12, pObjetivo: 250, pTrabajo: 232 });
  assert.equal(x.avisos.length, 1);
});

test("tabla de cargas: nodriza grande llena varias botellas y luego parciales", () => {
  const t = G.tablaCargas({ pNodriza: 230, vNodriza: 50, pDestino: 50, vDestino: 12, pObjetivo: 200 });
  assert.ok(t.filas.length >= 2);
  // 1ª carga: equilibrio (230·50 + 50·12)/62 ≈ 195,2 → no llega a 200
  assert.equal(t.filas[0].completa, false);
  near(t.filas[0].pDestinoFinal, (230 * 50 + 50 * 12) / 62);
  // cada carga parte de lo que dejó la anterior
  for (let i = 1; i < t.filas.length; i++) near(t.filas[i].pNodrizaAntes, t.filas[i - 1].pNodrizaFinal);
  // la última carga aporta al menos 10 bar
  assert.ok(t.filas.at(-1).pDestinoFinal - 50 >= 10);
});

test("tabla de cargas: cuenta botellas completas", () => {
  const t = G.tablaCargas({ pNodriza: 300, vNodriza: 50, pDestino: 0, vDestino: 12, pObjetivo: 100 });
  // cada carga gasta 1200 L → 24 bar de nodriza; completas mientras la nodriza aguante
  assert.equal(t.filas[0].completa, true);
  near(t.filas[0].pNodrizaFinal, 276);
  assert.ok(t.completas >= 5);
  assert.equal(t.filas.slice(0, t.completas).every((f) => f.completa), true);
});

test("tabla de cargas: sin trasvase posible da tabla vacía", () => {
  const t = G.tablaCargas({ pNodriza: 40, vNodriza: 50, pDestino: 60, vDestino: 12, pObjetivo: 200 });
  assert.equal(t.filas.length, 0);
});

// ---------- Cascada ----------
const base = { pDestino: 50, vDestino: 12, pObjetivo: 200 };

test("cascada con una nodriza = trasvase simple", () => {
  const c = G.cascada({ ...base, nodrizas: [{ p: 230, v: 50 }] });
  const s = G.trasvaseSimple({ ...base, pNodriza: 230, vNodriza: 50 });
  assert.equal(c.estado, s.estado);
  near(c.pDestinoFinal, s.pDestinoFinal);
  near(c.nodrizasFinal[0], s.pNodrizaFinal);
});

test("cascada usa las nodrizas de menor a mayor presión", () => {
  const c = G.cascada({ ...base, nodrizas: [{ p: 250, v: 50 }, { p: 150, v: 50 }] });
  assert.deepEqual(c.pasos.map((p) => p.nodriza), [1, 0]);
  near(c.pasos[1].pDestinoAntes, c.pasos[0].pDestinoFinal);
});

test("cascada llega más alto que usar solo la nodriza más llena", () => {
  const sola = G.cascada({ ...base, pObjetivo: 300, nodrizas: [{ p: 250, v: 50 }] });
  const dos = G.cascada({ ...base, pObjetivo: 300, nodrizas: [{ p: 250, v: 50 }, { p: 150, v: 50 }] });
  assert.ok(dos.pDestinoFinal > sola.pDestinoFinal);
});

test("cascada se para al alcanzar el objetivo y no toca la siguiente nodriza", () => {
  const c = G.cascada({ ...base, pObjetivo: 120, nodrizas: [{ p: 250, v: 50 }, { p: 200, v: 50 }] });
  assert.equal(c.estado, "alcanzado");
  assert.equal(c.pasos.length, 1);
  near(c.pDestinoFinal, 120);
  near(c.nodrizasFinal[0], 250);
});

test("cascada se salta nodrizas con menos presión que el destino", () => {
  const c = G.cascada({ ...base, nodrizas: [{ p: 40, v: 50 }, { p: 230, v: 50 }] });
  assert.deepEqual(c.pasos.map((p) => p.nodriza), [1]);
  near(c.nodrizasFinal[0], 40);
});

test("cascada conserva el gas total", () => {
  const ns = [{ p: 120, v: 50 }, { p: 180, v: 40 }, { p: 250, v: 50 }];
  const c = G.cascada({ ...base, pObjetivo: 400, nodrizas: ns });
  const antes = ns.reduce((s, n) => s + n.p * n.v, 0) + 50 * 12;
  const despues = ns.reduce((s, n, i) => s + c.nodrizasFinal[i] * n.v, 0) + c.pDestinoFinal * 12;
  near(antes, despues);
});

test("tabla en cascada: cada fila parte de las presiones que dejó la anterior", () => {
  const t = G.tablaCascada({ ...base, pObjetivo: 150, nodrizas: [{ p: 230, v: 50 }, { p: 150, v: 50 }] });
  assert.ok(t.completas >= 2);
  const sola = G.tablaCargas({ ...base, pObjetivo: 150, pNodriza: 230, vNodriza: 50 });
  assert.ok(t.completas > sola.completas);
});

// ---------- Sin presión objetivo ----------
test("sin objetivo: trasvase simple deja igualar", () => {
  const x = G.trasvaseSimple({ pNodriza: 200, vNodriza: 50, pDestino: 50, vDestino: 12, pObjetivo: NaN });
  assert.equal(x.error, undefined);
  assert.equal(x.estado, "igualado");
  near(x.pDestinoFinal, (200 * 50 + 50 * 12) / 62);
  assert.equal(x.faltan, 0);
});

test("sin objetivo: la cascada usa todas las nodrizas útiles", () => {
  const c = G.cascada({ pDestino: 50, vDestino: 12, pObjetivo: undefined,
                        nodrizas: [{ p: 230, v: 50 }, { p: 150, v: 50 }] });
  assert.equal(c.estado, "igualado");
  assert.equal(c.pasos.length, 2);
  near(c.nodrizasFinal[0], c.pDestinoFinal);
});

test("sin objetivo: avisa si se pasaría de la presión de trabajo", () => {
  const c = G.cascada({ pDestino: 100, vDestino: 12, pObjetivo: NaN, pTrabajo: 200,
                        nodrizas: [{ p: 300, v: 50 }] });
  assert.equal(c.avisos.length, 1);
});

test("sin objetivo: la tabla de cargas sale igualmente", () => {
  const t = G.tablaCascada({ pDestino: 30, vDestino: 12, pObjetivo: NaN,
                             nodrizas: [{ p: 230, v: 50 }, { p: 200, v: 50 }] });
  assert.ok(t.filas.length > 3);
  assert.equal(t.completas, 0);
  // cada carga queda más baja que la anterior
  for (let i = 1; i < t.filas.length; i++) assert.ok(t.filas[i].pDestinoFinal < t.filas[i - 1].pDestinoFinal);
});

test("código de colores", () => {
  assert.equal(G.colorCarga(200), "verde");
  assert.equal(G.colorCarga(150), "verde");
  assert.equal(G.colorCarga(149.9), "amarillo");
  assert.equal(G.colorCarga(120), "amarillo");
  assert.equal(G.colorCarga(119.9), "rojo");
});

// ---------- Gas real (Z) ----------
const cerca = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ""} ${a} vs ${b}`);

test("Z del aire coincide con los datos de referencia", () => {
  // Valores de NIST (O2/N2) mezclados como aire a 20 °C
  cerca(G.Z(1, 20), 1.0, 0.001);
  cerca(G.Z(200, 20), 0.209 * 0.9391 + 0.791 * 1.0518, 1e-9);
  cerca(G.Z(300, 20), 1.107, 0.002);
  // Interpolación entre puntos de tabla y temperaturas
  cerca(G.Z(212.5, 20, { n2: 1 }), (1.0518 + 1.0711) / 2, 1e-9);
  cerca(G.Z(200, 10, { n2: 1 }), (1.0338 + 1.0518) / 2, 1e-9);
  // Helio: Z > 1 y creciente
  cerca(G.Z(200, 20, { he: 1 }), 1.0952, 1e-9);
});

test("gas real: a 300 bar cabe menos aire del que diría el gas ideal", () => {
  const real = G.contenido(300, 20, "real"), ideal = G.contenido(300, 20, "ideal");
  assert.ok(real < ideal * 0.92);
  cerca(ideal, 300, 1e-9);
});

test("gas real: el trasvase conserva la cantidad de gas (no la presión)", () => {
  const d = { pNodriza: 300, vNodriza: 50, pDestino: 50, vDestino: 12, pObjetivo: NaN, modelo: "real" };
  const x = G.trasvaseSimple(d);
  const c = (p) => G.contenido(p, 20, "real");
  cerca(c(300) * 50 + c(50) * 12, c(x.pNodrizaFinal) * 50 + c(x.pDestinoFinal) * 12, 1e-6);
  near(x.pNodrizaFinal, x.pDestinoFinal);
  // Con gas real la igualación sale algo distinta de la ideal
  const ideal = G.trasvaseSimple({ ...d, modelo: "ideal" });
  assert.ok(Math.abs(x.pDestinoFinal - ideal.pDestinoFinal) > 1);
});

test("gas real: cortar al objetivo deja la nodriza con el gas correcto", () => {
  const x = G.trasvaseSimple({ pNodriza: 300, vNodriza: 50, pDestino: 50, vDestino: 12, pObjetivo: 200, modelo: "real" });
  assert.equal(x.estado, "alcanzado");
  const c = (p) => G.contenido(p, 20, "real");
  cerca(c(300) * 50 + c(50) * 12, c(x.pNodrizaFinal) * 50 + c(200) * 12, 1e-6);
});

// ---------- Temperatura ----------
test("temperatura: sin datos de temperatura, el resultado no cambia", () => {
  const a = G.trasvaseSimple({ pNodriza: 230, vNodriza: 50, pDestino: 50, vDestino: 12, pObjetivo: 150 });
  const b = G.trasvaseSimple({ pNodriza: 230, vNodriza: 50, pDestino: 50, vDestino: 12, pObjetivo: 150, tAmb: 20 });
  near(a.pNodrizaFinal, b.pNodrizaFinal);
  near(a.pDestinoCaliente, 150);
});

test("temperatura: para quedar a 200 bar en frío hay que cerrar más alto en caliente", () => {
  const x = G.trasvaseSimple({ pNodriza: 300, vNodriza: 50, pDestino: 50, vDestino: 12, pObjetivo: 200,
                               tAmb: 20, tBotella: 45 });
  assert.equal(x.estado, "alcanzado");
  near(x.pDestinoFinal, 200);
  // Gas ideal: 200 · (45+273,15)/(20+273,15) ≈ 217,1 bar
  cerca(x.pDestinoCaliente, 200 * 318.15 / 293.15, 1e-6);
  cerca(G.presionATemperatura(200, 20, 45), 217.06, 0.01);
});

test("temperatura: igualando con la botella caliente entra menos gas", () => {
  const base = { pNodriza: 200, vNodriza: 50, pDestino: 50, vDestino: 12, pObjetivo: NaN };
  const frio = G.trasvaseSimple(base);
  const caliente = G.trasvaseSimple({ ...base, tAmb: 20, tBotella: 40 });
  assert.ok(caliente.pDestinoFinal < frio.pDestinoFinal);       // en frío queda más baja
  assert.ok(caliente.pDestinoCaliente > caliente.pDestinoFinal); // el manómetro marca más en caliente
  near(caliente.pNodrizaFinal, caliente.pDestinoCaliente);       // al igualar, mismas presiones en el manómetro
  // Se conserva el gas
  const c = (p, t) => G.contenido(p, t);
  cerca(c(200, 20) * 50 + c(50, 20) * 12, c(caliente.pNodrizaFinal, 20) * 50 + c(caliente.pDestinoCaliente, 40) * 12, 1e-6);
});

test("temperatura: valores fuera de rango dan error", () => {
  assert.ok(G.trasvaseSimple({ pNodriza: 200, vNodriza: 50, pDestino: 50, vDestino: 12, tAmb: 80 }).error);
  assert.ok(G.trasvaseSimple({ pNodriza: 200, vNodriza: 50, pDestino: 50, vDestino: 12, tBotella: 120 }).error);
});

test("cascada con gas real y temperatura conserva el gas total", () => {
  const ns = [{ p: 150, v: 50 }, { p: 280, v: 50 }];
  const d = { nodrizas: ns, pDestino: 40, vDestino: 24, pObjetivo: NaN, modelo: "real", tAmb: 15, tBotella: 35 };
  const x = G.cascada(d);
  assert.equal(x.estado, "igualado");
  const c = (p, t) => G.contenido(p, t, "real");
  const antes = c(150, 15) * 50 + c(280, 15) * 50 + c(40, 15) * 24;
  const despues = c(x.nodrizasFinal[0], 15) * 50 + c(x.nodrizasFinal[1], 15) * 50 + c(x.pDestinoFinal, 15) * 24;
  cerca(antes, despues, 1e-6);
});

// ---------- Cálculo inverso ----------
test("inverso: presión necesaria con una nodriza (gas ideal, fórmula exacta)", () => {
  const d = { nodrizas: [{ p: 200, v: 50 }], pDestino: 50, vDestino: 12, pObjetivo: 220 };
  const r = G.presionNecesaria(d);
  // 220 + (220 − 50)·12/50 = 260,8
  cerca(r.p, 260.8, 0.01);
  assert.equal(r.nodriza, 0);
  assert.equal(G.cascada({ ...d, nodrizas: [{ p: r.p + 0.01, v: 50 }] }).estado, "alcanzado");
});

test("inverso: en cascada sube la nodriza más llena", () => {
  const d = { nodrizas: [{ p: 230, v: 50 }, { p: 150, v: 50 }], pDestino: 50, vDestino: 12, pObjetivo: 232, modelo: "real" };
  const r = G.presionNecesaria(d);
  assert.equal(r.nodriza, 0);
  assert.ok(r.p > 230 && r.p < 300);
});

test("inverso: no aplica si ya se llega o no hay objetivo; imposible si hace falta demasiado", () => {
  assert.equal(G.presionNecesaria({ nodrizas: [{ p: 300, v: 50 }], pDestino: 50, vDestino: 12, pObjetivo: 200 }), null);
  assert.equal(G.presionNecesaria({ nodrizas: [{ p: 100, v: 50 }], pDestino: 50, vDestino: 12, pObjetivo: NaN }), null);
  assert.equal(G.presionNecesaria({ nodrizas: [{ p: 200, v: 5 }], pDestino: 0, vDestino: 50, pObjetivo: 300 }).imposible, true);
});
