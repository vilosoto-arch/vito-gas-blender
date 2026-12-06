const test = require("node:test");
const assert = require("node:assert");
const C = require("../costes.js");

const base = {
  vBotella: 12, pCarga: 200, reserva: 50, modelo: "ideal",
  consumo: { modo: "bar", bar: 70 }, o2: 0.21, he: 0,
  precios: { cargaAire: 6, cargaNodriza: 20, o2: 10, he: 40 },
  nodriza: { v: 50, p: 200, cantidad: 2 },
};

test("gasto por inmersión: en bar o por perfil", () => {
  assert.deepEqual(C.gastoInmersion({ modo: "bar", bar: 100 }, 12), { bar: 100, litros: 1200 });
  const g = C.gastoInmersion({ modo: "perfil", sac: 20, prof: 20, min: 50 }, 12);
  assert.equal(g.litros, 3000);       // 20 L/min × 3 bar × 50 min
  assert.equal(g.bar, 250);
  assert.ok(C.gastoInmersion({ modo: "perfil", sac: 20, prof: 20 }, 12).error);
  assert.ok(C.gastoInmersion({ modo: "bar" }, 12).error);
});

test("inmersiones por carga guardando la reserva", () => {
  assert.equal(C.inmersiones(200, 50, 70), 2);
  assert.equal(C.inmersiones(200, 50, 150), 1);
  assert.equal(C.inmersiones(200, 50, 151), 0);
});

test("aire: centro vs casa", () => {
  const r = C.analizar(base);
  assert.ok(!r.error, r.error);
  assert.ok(r.aire);
  assert.equal(r.inmersionesCarga, 2);
  assert.equal(r.centro.coste, 6);
  assert.equal(r.centro.porInmersion, 3);
  // Dos nodrizas de 50 L a 200 bar: dan varias cargas; el coste se reparte entre todas las inmersiones.
  assert.ok(r.casa.cargas.length >= 3);
  assert.equal(r.casa.costeNodrizas, 40);
  assert.equal(r.casa.porInmersion, 40 / r.casa.inmersiones);
  assert.equal(r.casa.inmersiones, r.casa.cargas.reduce((s, c) => s + c.inmersiones, 0));
  // Las cargas van perdiendo presión y cada una da al menos una inmersión.
  const ps = r.casa.cargas.map((c) => c.pFinal);
  assert.ok(ps.every((p, i) => i === 0 || p <= ps[i - 1] + 1e-6));
  assert.ok(r.casa.cargas.every((c) => c.inmersiones >= 1));
  assert.ok(r.ahorro && Math.abs(r.ahorro.porInmersion - (3 - r.casa.porInmersion)) < 1e-9);
});

test("la botella llega a la siguiente carga con lo que le sobró", () => {
  const r = C.analizar({ ...base, consumo: { modo: "bar", bar: 100 } });   // 1 inmersión por carga, sobran 100 bar
  assert.equal(r.casa.cargas[0].pAntes, 50);
  assert.ok(Math.abs(r.casa.cargas[1].pAntes - (r.casa.cargas[0].pFinal - 100)) < 1e-9);
});

test("mezcla: el centro cobra la carga de aire más O2 y He por litros", () => {
  const r = C.analizar({ ...base, o2: 0.21, he: 0.35 });
  assert.ok(!r.error, r.error);
  assert.ok(!r.aire);
  assert.ok(r.litros.he > 0 && r.litros.o2 > 0 && r.litros.aire > 0);
  const gases = r.litros.o2 / 1000 * 10 + r.litros.he / 1000 * 40;
  assert.ok(Math.abs(r.centro.coste - (6 + gases)) < 1e-9);
  assert.ok(Math.abs(r.casa.costeCarga - (r.litros.aire * r.casa.costeNodrizas / r.casa.litros + gases)) < 1e-9);
  assert.ok(r.casa.porInmersion < r.centro.porInmersion);
});

test("sin precios o sin nodrizas no rompe", () => {
  const r = C.analizar({ ...base, precios: {}, nodriza: null });
  assert.ok(!r.error);
  assert.equal(r.centro, null);
  assert.equal(r.casa, null);
  assert.equal(r.ahorro, null);
  const s = C.analizar({ ...base, precios: { cargaAire: 6 } });
  assert.ok(s.casa && s.casa.porInmersion === undefined && s.ahorro === null);
});

test("errores claros", () => {
  assert.match(C.analizar({ ...base, consumo: { modo: "bar", bar: 200 } }).error, /no te llega/);
  assert.ok(C.analizar({ ...base, reserva: 250 }).error);
  assert.ok(C.analizar({ ...base, vBotella: 0 }).error);
});
