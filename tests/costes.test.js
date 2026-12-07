const test = require("node:test");
const assert = require("node:assert");
const C = require("../costes.js");

const reglas = C.reglasOriginales();     // 180 o más → 3, 150 o más → 2, 120 o más → 1
const centro = { id: "c1", nombre: "Centro A", precios: { b3: 6, nod50: 20 }, o2: 0.015, he: 0.04 };   // €/litro
const b3 = { id: "b3", nombre: "Botella 3", v: 3, pCarga: 200 };
const nod50 = { id: "nod50", nombre: "Nodriza 50", v: 50, p: 200 };

test("inmersiones por carga según la tabla", () => {
  assert.equal(C.inmersiones(200, reglas), 3);
  assert.equal(C.inmersiones(180, reglas), 3);
  assert.equal(C.inmersiones(179.6, reglas), 3, "se redondea como el manómetro");
  assert.equal(C.inmersiones(179.4, reglas), 2);
  assert.equal(C.inmersiones(150, reglas), 2, "150 justos ya son 2");
  assert.equal(C.inmersiones(149, reglas), 1);
  assert.equal(C.inmersiones(120, reglas), 1, "120 justos ya es 1");
  assert.equal(C.inmersiones(119, reglas), 0);
});

test("la tabla se valida y se ordena", () => {
  assert.deepEqual(C.validarReglas([{ desde: 80, inm: 1 }, { desde: 180, inm: 3 }]).lista.map((r) => r.desde), [180, 80]);
  assert.ok(C.validarReglas([]).error);
  assert.ok(C.validarReglas([{ desde: 100, inm: 1.5 }]).error);
  assert.ok(C.validarReglas([{ desde: 100, inm: 2 }, { desde: 150, inm: 1 }]).error, "más presión debe dar más inmersiones");
  assert.ok(C.validarReglas([{ desde: 100, inm: 2 }, { desde: 100, inm: 1 }]).error);
});

test("centros: guardar y borrar", () => {
  const r = C.guardarCentro([], { nombre: " Centro A ", precios: { b3: 6, x: NaN }, o2: 0.015 });
  assert.equal(r.centro.nombre, "Centro A");
  assert.deepEqual(r.centro.precios, { b3: 6 });
  assert.equal(r.centro.he, null);
  const r2 = C.guardarCentro(r.lista, { ...r.centro, nombre: "Centro B" });
  assert.equal(r2.lista.length, 1);
  assert.equal(r2.lista[0].nombre, "Centro B");
  assert.ok(C.guardarCentro([], { nombre: "" }).error);
  assert.ok(C.guardarCentro([], { nombre: "X", o2: -1 }).error);
  assert.equal(C.borrarCentro(r.lista, r.centro.id).length, 0);
});

test("coste de una carga: por carga o por litros", () => {
  assert.equal(C.costeCarga({ centro, botella: b3, modo: "carga", pHasta: 200 }).coste, 6);
  const o2 = C.costeCarga({ centro, botella: b3, modo: "o2", pHasta: 200 });
  assert.equal(o2.litros, 600);                 // 3 L × 200 bar
  assert.ok(Math.abs(o2.coste - 9) < 1e-9);    // 600 L × 0,015 €/L
  const conResto = C.costeCarga({ centro, botella: b3, modo: "o2", pDesde: 50, pHasta: 200 });
  assert.equal(conResto.litros, 450);
  assert.ok(C.costeCarga({ centro, botella: { id: "otra", v: 12 }, modo: "carga" }).error);
  assert.ok(C.costeCarga({ centro: { ...centro, he: null }, botella: b3, modo: "he", pHasta: 200 }).error);
  assert.ok(C.costeCarga({ centro, botella: b3, modo: "o2", pDesde: 200, pHasta: 200 }).error);
});

test("centro vs. casa por carga fija", () => {
  const r = C.comparar({ centro, botella: b3, modo: "carga", pLlega: 30, reglas, modelo: "ideal", nodrizas: [nod50] });
  assert.ok(!r.error, r.error);
  assert.equal(r.centro.inmersiones, 3);
  assert.equal(r.centro.porInmersion, 2);
  const c = r.casa;
  assert.ok(c.cargas.length > 5);
  assert.equal(c.inmersiones, c.cargas.reduce((s, k) => s + k.inmersiones, 0));
  assert.ok(c.cargas.every((k) => k.inmersiones >= 1));
  assert.ok(c.cargas.at(-1).pFinal >= 119.5, "la última carga aún da una inmersión");
  // Las cargas van bajando de presión y las inmersiones nunca suben.
  assert.ok(c.cargas.every((k, i) => i === 0 || (k.pFinal <= c.cargas[i - 1].pFinal + 1e-9 && k.inmersiones <= c.cargas[i - 1].inmersiones)));
  assert.equal(c.coste, 20);
  assert.equal(c.porInmersion, 20 / c.inmersiones);
  assert.equal(r.comparacion.cargasEquivalentes, c.inmersiones / 3);
  assert.ok(Math.abs(r.comparacion.ahorro - (c.inmersiones / 3 * 6 - 20)) < 1e-9);
});

test("centro vs. casa por litros de O2: la nodriza se rellena solo lo que le falta", () => {
  const r = C.comparar({ centro, botella: b3, modo: "o2", pLlega: 30, reglas, modelo: "ideal", nodrizas: [nod50] });
  assert.ok(Math.abs(r.centro.coste - 3 * 170 * 0.015) < 1e-9);
  const n = r.casa.nodrizas[0];
  assert.ok(Math.abs(n.litros - 50 * (200 - n.pFinal)) < 1e-6);
  assert.ok(Math.abs(r.casa.coste - n.litros * 0.015) < 1e-9);
});

test("sin precio en el centro o sin nodrizas no rompe", () => {
  const sin = { id: "c2", nombre: "Centro B", precios: {} };
  const r = C.comparar({ centro: sin, botella: b3, modo: "carga", pLlega: 30, reglas, nodrizas: [nod50] });
  assert.ok(r.centro.error && r.casa.error);
  assert.ok(r.casa.inmersiones > 0, "las inmersiones se calculan aunque falten precios");
  assert.equal(r.comparacion.ahorro, undefined);
  assert.equal(C.comparar({ centro, botella: b3, modo: "carga", pLlega: 30, reglas, nodrizas: [] }).casa, null);
  assert.ok(C.comparar({ centro, botella: b3, modo: "carga", pLlega: 250, reglas }).error);
});

test("cobro distinto: tu botella por carga y las nodrizas por litros de O2", () => {
  const r = C.comparar({ centro, botella: b3, modo: "carga", modoNodrizas: "o2", pLlega: 30, reglas, modelo: "ideal", nodrizas: [nod50] });
  assert.equal(r.centro.coste, 6, "la botella, a precio fijo");
  const n = r.casa.nodrizas[0];
  assert.ok(Math.abs(n.coste - 50 * (200 - n.pFinal) * 0.015) < 1e-9, "la nodriza, por litros");
  const r2 = C.comparar({ centro, botella: b3, modo: "o2", modoNodrizas: "carga", pLlega: 30, reglas, modelo: "ideal", nodrizas: [nod50] });
  assert.ok(Math.abs(r2.centro.coste - 3 * 170 * 0.015) < 1e-9);
  assert.equal(r2.casa.coste, 20);
});
