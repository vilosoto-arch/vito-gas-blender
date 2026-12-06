const test = require("node:test");
const assert = require("node:assert");
const Copia = require("../copia.js");

const almacen = {
  "gasblender.biblioteca": JSON.stringify([{ id: "a", nombre: "Botella 12", tipo: "carga", volumen: 12, pTrabajo: 232 }]),
  "gasblender.modelo": JSON.stringify("real"),
  "otra.app": "x",
};

test("crear guarda solo los datos de la app", () => {
  const c = Copia.crear(almacen, new Date("2026-12-06T10:00:00Z"));
  assert.deepStrictEqual(Object.keys(c.datos), ["gasblender.biblioteca", "gasblender.modelo"]);
  assert.strictEqual(c.formato, "vito-gas-blender");
});

test("una copia se lee de vuelta igual", () => {
  const texto = JSON.stringify(Copia.crear(almacen));
  const r = Copia.leer(texto);
  assert.ok(!r.error);
  assert.strictEqual(r.botellas, 1);
  assert.strictEqual(r.datos["gasblender.modelo"], almacen["gasblender.modelo"]);
});

test("rechaza archivos que no son copias o están dañados", () => {
  assert.ok(Copia.leer("hola").error);
  assert.ok(Copia.leer(JSON.stringify({ a: 1 })).error);
  assert.ok(Copia.leer(JSON.stringify({ formato: "vito-gas-blender", version: 1, datos: { "malo": "1" } })).error);
  assert.ok(Copia.leer(JSON.stringify({ formato: "vito-gas-blender", version: 1, datos: { "gasblender.x": "{roto" } })).error);
  assert.ok(Copia.leer(JSON.stringify({ formato: "vito-gas-blender", version: 1, datos: {} })).error);
  assert.match(Copia.leer(JSON.stringify({ formato: "vito-gas-blender", version: 2, datos: {} })).error, /nueva/);
});

test("nombre de archivo con la fecha", () => {
  assert.strictEqual(Copia.nombreArchivo(new Date(2026, 11, 6)), "VitoGasBlender-copia-2026-12-06.json");
});
