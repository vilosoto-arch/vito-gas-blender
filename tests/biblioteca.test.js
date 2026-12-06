// Pruebas de la biblioteca: ejecutar con  node --test tests/biblioteca.test.js
const test = require("node:test");
const assert = require("node:assert");
const B = require("../biblioteca.js");

test("añadir botellas válidas", () => {
  let r = B.guardar([], { nombre: "Nodriza 50 L", tipo: "nodriza", volumen: 50, pTrabajo: 300 });
  assert.equal(r.error, undefined);
  r = B.guardar(r.lista, { nombre: "  Bibotella 2x12 ", tipo: "carga", volumen: 24, pTrabajo: NaN });
  assert.equal(r.lista.length, 2);
  assert.equal(r.botella.nombre, "Bibotella 2x12");
  assert.equal(r.botella.pTrabajo, null);
  assert.notEqual(r.lista[0].id, r.lista[1].id);
});

test("modificar una botella existente", () => {
  const { lista } = B.guardar([], { nombre: "S80", tipo: "carga", volumen: 11.1, pTrabajo: 207 });
  const id = lista[0].id;
  const r = B.guardar(lista, { id, nombre: "S80 alu", tipo: "carga", volumen: 11.1, pTrabajo: 207 });
  assert.equal(r.lista.length, 1);
  assert.equal(B.buscar(r.lista, id).nombre, "S80 alu");
});

test("validaciones", () => {
  assert.ok(B.guardar([], { nombre: "", tipo: "carga", volumen: 12 }).error);
  assert.ok(B.guardar([], { nombre: "X", tipo: "otro", volumen: 12 }).error);
  assert.ok(B.guardar([], { nombre: "X", tipo: "carga", volumen: 0 }).error);
  assert.ok(B.guardar([], { nombre: "X", tipo: "carga", volumen: NaN }).error);
  assert.ok(B.guardar([], { nombre: "X", tipo: "carga", volumen: 12, pTrabajo: -5 }).error);
});

test("borrar, buscar y filtrar por tipo ordenado", () => {
  let l = [];
  for (const [nombre, tipo] of [["Zeta", "nodriza"], ["Alfa", "nodriza"], ["Doce", "carga"]]) {
    l = B.guardar(l, { nombre, tipo, volumen: 10 }).lista;
  }
  assert.deepEqual(B.deTipo(l, "nodriza").map((b) => b.nombre), ["Alfa", "Zeta"]);
  const id = B.deTipo(l, "carga")[0].id;
  l = B.borrar(l, id);
  assert.equal(B.buscar(l, id), null);
  assert.equal(B.buscar(l, ""), null);
  assert.equal(l.length, 2);
});

test("precio de carga opcional", () => {
  const r = B.guardar([], { nombre: "Nodriza 50", tipo: "nodriza", volumen: 50, pTrabajo: 200, precio: 20 });
  assert.equal(r.botella.precio, 20);
  assert.equal(B.guardar([], { nombre: "X", tipo: "carga", volumen: 12, precio: NaN }).botella.precio, null);
  assert.ok(B.guardar([], { nombre: "X", tipo: "carga", volumen: 12, precio: -1 }).error);
});
