// Pruebas de mezclas: ejecutar con  node --test tests/mezclas.test.js
const test = require("node:test");
const assert = require("node:assert");
const M = require("../mezclas.js");

const cerca = (a, b, tol, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
const base = { vTanque: 12, pInicial: 0, o2Inicial: 0.209, heInicial: 0 };

test("nitrox 32 a 200 bar desde vacía (gas ideal): fórmula clásica", () => {
  const r = M.planificar({ ...base, pFinal: 200, o2Final: 0.32, heFinal: 0 });
  assert.ok(r.ok);
  assert.deepEqual(r.pasos.map((p) => p.gas), ["o2", "aire"]);
  cerca(r.pasos[0].pDespues, 200 * (0.32 - 0.209) / (1 - 0.209), 1e-6, "O2");
  cerca(r.pasos[1].pDespues, 200, 1e-6);
  cerca(r.mezclaResultante.o2, 0.32, 1e-9);
});

test("trimix 21/35 a 200 bar desde vacía (gas ideal)", () => {
  const r = M.planificar({ ...base, pFinal: 200, o2Final: 0.21, heFinal: 0.35 });
  assert.deepEqual(r.pasos.map((p) => p.gas), ["he", "o2", "aire"]);
  cerca(r.pasos[0].pDespues, 70, 1e-6, "He");
  cerca(r.pasos[1].pDespues, 70 + (42 - 0.209 * 88 / 0.791), 1e-6, "O2");
  cerca(r.mezclaResultante.he, 0.35, 1e-9);
  cerca(r.mezclaResultante.o2, 0.21, 1e-9);
});

test("orden O2 primero", () => {
  const r = M.planificar({ ...base, pFinal: 200, o2Final: 0.21, heFinal: 0.35, orden: "o2-he" });
  assert.deepEqual(r.pasos.map((p) => p.gas), ["o2", "he", "aire"]);
  cerca(r.mezclaResultante.he, 0.35, 1e-9);
});

test("gas real: la mezcla final sale exacta y las presiones difieren de las ideales", () => {
  const d = { ...base, pFinal: 230, o2Final: 0.18, heFinal: 0.45, modelo: "real" };
  const r = M.planificar(d);
  assert.ok(r.ok);
  cerca(r.pResultante, 230, 1e-6);
  cerca(r.mezclaResultante.he, 0.45, 1e-9);
  cerca(r.mezclaResultante.o2, 0.18, 1e-9);
  const ideal = M.planificar({ ...d, modelo: "ideal" });
  assert.ok(Math.abs(r.pasos[0].pDespues - ideal.pasos[0].pDespues) > 1, "el He real cambia la presión de corte");
});

test("partiendo de una botella con restos de la misma mezcla", () => {
  const r = M.planificar({ vTanque: 12, pInicial: 50, o2Inicial: 0.21, heInicial: 0.35, pFinal: 200, o2Final: 0.21, heFinal: 0.35, modelo: "real" });
  assert.ok(r.ok);
  assert.equal(r.vaciar, null);
  cerca(r.pasos[0].pAntes, 50, 1e-6);
  cerca(r.mezclaResultante.he, 0.35, 1e-9);
});

test("hay que vaciar: de EAN50 a EAN32", () => {
  const r = M.planificar({ vTanque: 12, pInicial: 100, o2Inicial: 0.5, heInicial: 0, pFinal: 200, o2Final: 0.32, heFinal: 0 });
  assert.ok(r.vaciar !== null && r.vaciar < 100);
  cerca(r.mezclaResultante.o2, 0.32, 1e-9);
  // Ideal: vaciando a P, O2 final = 0,5·P + 0,209·(136 − 0,5·P)/0,791 = 64  →  P = 76,3 → se redondea abajo a 76
  assert.equal(r.vaciar, 76);
  // A 76 bar sobra muy poco O2: solo hay que añadir una pizca de O2 antes del aire
  const o2 = r.pasos.find((p) => p.gas === "o2");
  assert.ok(!o2 || o2.pDespues - o2.pAntes < 1);
});

test("mezcla imposible con aire de relleno", () => {
  const r = M.planificar({ ...base, pFinal: 200, o2Final: 0.10, heFinal: 0.5 });
  assert.ok(r.error);
});

test("validaciones", () => {
  assert.ok(M.planificar({ ...base, pFinal: 200, o2Final: 0.6, heFinal: 0.5 }).error);
  assert.ok(M.planificar({ ...base, vTanque: 0, pFinal: 200, o2Final: 0.32 }).error);
  assert.ok(M.planificar({ ...base, pFinal: NaN, o2Final: 0.32 }).error);
  assert.ok(M.planificar({ ...base, pFinal: 200, o2Final: 0 }).error);
});

test("helio desde botella por igualación (suficiente)", () => {
  const r = M.planificar({ vTanque: 24, pInicial: 0, o2Inicial: 0.209, heInicial: 0, pFinal: 200, o2Final: 0.21, heFinal: 0.35,
    fuentes: { he: { modo: "botellas", botellas: [{ p: 200, v: 50 }] } } });
  assert.ok(r.ok);
  const he = r.pasos[0];
  // Ideal: 50·200 − 24·70 = 8320 → 166,4 bar
  cerca(he.botellasFinal[0], 166.4, 1e-6);
});

test("helio desde botella insuficiente: avisa y dice qué presión haría falta", () => {
  const d = { vTanque: 24, pInicial: 0, o2Inicial: 0.209, heInicial: 0, pFinal: 200, o2Final: 0.21, heFinal: 0.35,
    fuentes: { he: { modo: "botellas", botellas: [{ p: 80, v: 20 }] } } };
  const r = M.planificar(d);
  assert.equal(r.ok, false);
  const he = r.pasos[0];
  assert.equal(he.completo, false);
  assert.ok(he.pDespues < 70);
  cerca(he.botellasFinal[0], he.pDespues, 1e-4, "al igualar, mismas presiones");
  // con la presión necesaria sí llega (gas ideal: 70·24/20 + 70 = 154)
  cerca(he.pNecesaria.p, 154, 0.01);
  const r2 = M.planificar({ ...d, fuentes: { he: { modo: "botellas", botellas: [{ p: 154.01, v: 20 }] } } });
  assert.ok(r2.ok);
});

test("oxígeno desde dos botellas en cascada y aire desde nodrizas", () => {
  const r = M.planificar({ vTanque: 12, pInicial: 0, o2Inicial: 0.209, heInicial: 0, pFinal: 200, o2Final: 0.5, heFinal: 0, modelo: "real",
    fuentes: { o2: { modo: "botellas", botellas: [{ p: 150, v: 10 }, { p: 60, v: 10 }] },
               aire: { modo: "botellas", botellas: [{ p: 250, v: 50 }] } } });
  assert.ok(r.ok, JSON.stringify(r.pasos.map((p) => [p.gas, p.completo])));
  const o2 = r.pasos.find((p) => p.gas === "o2");
  assert.equal(o2.usos[0].botella, 1, "primero la de menos presión");
  cerca(r.mezclaResultante.o2, 0.5, 1e-7);
  assert.ok(r.avisos.some((a) => a.includes("40 %")));
});

test("aire desde nodriza insuficiente", () => {
  const r = M.planificar({ ...base, pFinal: 230, o2Final: 0.32, heFinal: 0,
    fuentes: { aire: { modo: "botellas", botellas: [{ p: 200, v: 50 }] } } });
  assert.equal(r.ok, false);
  assert.equal(r.pasos.at(-1).gas, "aire");
  assert.ok(r.pasos.at(-1).pNecesaria.p > 230);
});

test("mezcla resultante: coincide con el plan", () => {
  const plan = M.planificar({ ...base, pFinal: 220, o2Final: 0.18, heFinal: 0.45, modelo: "real" });
  const r = M.resultado({ pInicial: 0, o2Inicial: 0.209, heInicial: 0, modelo: "real",
    adiciones: plan.pasos.map((p) => ({ ...{ he: { o2: 0, he: 1 }, o2: { o2: 1, he: 0 }, aire: { o2: 0.209, he: 0 } }[p.gas], hasta: p.pDespues })) });
  cerca(r.mezcla.o2, 0.18, 1e-6);
  cerca(r.mezcla.he, 0.45, 1e-6);
  assert.equal(r.etapas.length, 3);
});

test("mezcla resultante: nitrox con aire y errores", () => {
  const r = M.resultado({ pInicial: 0, o2Inicial: 0.209, adiciones: [{ o2: 1, hasta: 28.07 }, { o2: 0.209, hasta: 200 }] });
  cerca(r.mezcla.o2, 0.32, 0.001);
  cerca(r.mod14, (1.4 / r.mezcla.o2 - 1) * 10, 1e-9);
  assert.ok(M.resultado({ pInicial: 100, o2Inicial: 0.21, adiciones: [{ o2: 1, hasta: 50 }] }).error);
  assert.ok(M.resultado({ pInicial: 0, o2Inicial: 0.21, adiciones: [] }).error);
});

test("MOD", () => {
  cerca(M.mod(0.32, 1.4), 33.75, 1e-9);
  cerca(M.mod(0.21, 1.4), 56.67, 0.01);
});

// ---------- END / EAD ----------
const mz = (o2, he) => ({ o2, he, n2: 1 - o2 - he });

test("EAD de nitrox (fórmula clásica)", () => {
  // EAN32 a 30 m: (40)·0,68/0,79 − 10 = 24,43 m
  cerca(M.ead(mz(0.32, 0), 30), 40 * 0.68 / 0.79 - 10, 1e-9);
  // con aire, EAD = profundidad real
  cerca(M.ead(mz(0.21, 0), 40), 40, 1e-9);
});

test("END de trimix: O2 narcótico y no narcótico", () => {
  // 21/35 a 60 m, O2 narcótico: 70·0,65 − 10 = 35,5 m
  cerca(M.end(mz(0.21, 0.35), 60), 35.5, 1e-9);
  cerca(M.end(mz(0.21, 0.35), 60, true), 35.5, 1e-9);
  // O2 no narcótico: 70·0,44/0,79 − 10 = 28,99 m
  cerca(M.end(mz(0.21, 0.35), 60, false), 70 * 0.44 / 0.79 - 10, 1e-9);
  // nitrox con O2 narcótico: END = profundidad real
  cerca(M.end(mz(0.32, 0), 30), 30, 1e-9);
});

test("profundidad máxima para una END dada", () => {
  // 18/45, END 30 m, O2 narcótico: 40/0,55 − 10 = 62,73 m
  cerca(M.profundidadParaEND(mz(0.18, 0.45), 30), 40 / 0.55 - 10, 1e-9);
  const D = M.profundidadParaEND(mz(0.18, 0.45), 30, false);
  cerca(M.end(mz(0.18, 0.45), D, false), 30, 1e-9);
});

test("datos a profundidad", () => {
  const r = M.aProfundidad(mz(0.21, 0.35), 50);
  cerca(r.ppO2, 0.21 * 6, 1e-9);
  cerca(r.ppHe, 0.35 * 6, 1e-9);
  cerca(r.end, 60 * 0.65 - 10, 1e-9);
});

// ---------- Mezclas rápidas configurables ----------
const P = M.presets;

test("mezclas rápidas: lista original y nombres automáticos", () => {
  const l = P.originales();
  assert.equal(l.length, 9);
  l[0].nombre = "cambiado";
  assert.equal(P.originales()[0].nombre, "Aire", "devuelve una copia nueva cada vez");
  assert.equal(P.nombreCorto(21, 0), "Aire");
  assert.equal(P.nombreCorto(100, 0), "O₂");
  assert.equal(P.nombreCorto(40, 0), "EAN40");
  assert.equal(P.nombreCorto(30, 30), "30/30");
  assert.equal(P.nombreCorto(32.5, 0), "EAN32,5");
});

test("mezclas rápidas: añadir, validar y evitar duplicados", () => {
  let r = P.anadir(P.originales(), { nombre: "", o2: 30, he: 30 });
  assert.equal(r.lista.at(-1).nombre, "30/30");
  r = P.anadir(r.lista, { nombre: "  Travel  ", o2: 35, he: 25 });
  assert.equal(r.lista.at(-1).nombre, "Travel");
  assert.ok(P.anadir(r.lista, { o2: 30, he: 30 }).error, "duplicada");
  assert.ok(P.anadir([], { o2: 0, he: 0 }).error);
  assert.ok(P.anadir([], { o2: 60, he: 50 }).error);
  assert.ok(P.anadir([], { o2: NaN }).error);
  assert.equal(P.anadir([], { o2: 40, he: NaN }).lista[0].he, 0);
});

test("mezclas rápidas: borrar y mover", () => {
  const l = P.originales();
  assert.deepEqual(P.mover(l, 1, -1).slice(0, 2).map((p) => p.nombre), ["EAN32", "Aire"]);
  assert.equal(P.mover(l, 0, -1), l, "no se sale por arriba");
  assert.equal(P.mover(l, 8, 1), l, "no se sale por abajo");
  assert.equal(P.borrar(l, 0)[0].nombre, "EAN32");
  assert.equal(l.length, 9, "no modifica la lista original");
});

test("densidad del gas", () => {
  const aire = { o2: 0.21, n2: 0.79, he: 0 };
  assert.ok(Math.abs(M.densidad(aire, 0) - 1.288) < 0.001, "aire en superficie ≈ 1,29 g/L");
  assert.ok(Math.abs(M.densidad(aire, 30) - 5.15) < 0.01, "aire a 30 m ≈ 5,15 g/L");
  assert.ok(Math.abs(M.profundidadParaDensidad(aire, 6.2) - 38.1) < 0.1, "aire llega a 6,2 g/L hacia 38 m");
  const trimix = { o2: 0.21, he: 0.35, n2: 0.44 };
  assert.ok(M.densidad(trimix, 50) < M.densidad(aire, 50) * 0.75, "el helio baja mucho la densidad");
  assert.equal(M.aProfundidad(aire, 30).densidad, M.densidad(aire, 30));
  assert.equal(M.nivelDensidad(5.2), "ok");
  assert.equal(M.nivelDensidad(5.24), "ok", "se compara redondeado a décimas");
  assert.equal(M.nivelDensidad(5.3), "ojo");
  assert.equal(M.nivelDensidad(6.2), "ojo");
  assert.equal(M.nivelDensidad(6.3), "mal");
});

test("mezcla sugerida para una profundidad", () => {
  const base = { ppO2: 1.4, endMax: 30, densidad: 5.2, o2Narcotico: true };
  // 25 m: nitrox 40, sin helio
  const a = M.mejorMezcla({ ...base, prof: 25 });
  assert.equal(a.o2, 0.4); assert.equal(a.he, 0); assert.equal(a.heLimita, null);
  // 30 m: EAN35 pasaría un poco de 5,2 g/L → 2 % de helio
  assert.equal(M.mejorMezcla({ ...base, prof: 30 }).he, 0.02);
  // 60 m: O2 20 %; la END pide He ≥ 43 %, la densidad algo más
  const b = M.mejorMezcla({ ...base, prof: 60 });
  assert.equal(b.o2, 0.2);
  assert.ok(b.he >= 0.43);
  assert.ok(b.end <= 30 + 1e-9);
  assert.ok(b.densidad <= 5.2 + 1e-9);
  assert.ok(b.ppO2 <= 1.4 + 1e-9);
  assert.ok(Math.abs(b.o2 + b.he + b.n2 - 1) < 1e-9);
  // 100 m: hipóxica
  const c = M.mejorMezcla({ ...base, prof: 100 });
  assert.ok(c.hipoxica); assert.equal(c.o2, 0.12);
  assert.ok(c.end <= 30 + 1e-9 && c.densidad <= 5.2 + 1e-9);
  // Si solo cuenta el N2, hace falta menos helio para la END
  const d = M.mejorMezcla({ ...base, prof: 60, densidad: 9, o2Narcotico: false });
  const e = M.mejorMezcla({ ...base, prof: 60, densidad: 9 });
  assert.ok(d.he < e.he); assert.equal(e.heLimita, "end");
  // Una densidad muy baja manda sobre la END
  assert.equal(M.mejorMezcla({ ...base, prof: 40, densidad: 4 }).heLimita, "densidad");
  assert.ok(M.mejorMezcla({ ...base, prof: 0 }).error);
  assert.ok(M.mejorMezcla({ ...base, prof: 300, densidad: 1 }).error);
});
