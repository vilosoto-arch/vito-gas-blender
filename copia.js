// Copia de seguridad: guarda todos los datos de la app (botellas, historial, ajustes...)
// en un archivo de texto, y los recupera desde ese archivo.
(function (raiz) {
  const FORMATO = "vito-gas-blender";
  const PREFIJO = "gasblender.";

  // almacen: objeto { clave: textoGuardado } con lo que hay en el teléfono.
  function crear(almacen, fecha) {
    const datos = {};
    Object.keys(almacen).filter((k) => k.startsWith(PREFIJO)).sort().forEach((k) => { datos[k] = almacen[k]; });
    return { formato: FORMATO, version: 1, fecha: (fecha || new Date()).toISOString(), datos };
  }

  // Devuelve { datos, fecha, botellas } si el archivo es válido, o { error }.
  function leer(texto) {
    let o;
    try { o = JSON.parse(texto); } catch (e) { return { error: "El archivo no es una copia de seguridad de la app." }; }
    if (!o || o.formato !== FORMATO || typeof o.datos !== "object" || o.datos === null)
      return { error: "El archivo no es una copia de seguridad de la app." };
    if (o.version !== 1) return { error: "La copia es de una versión de la app más nueva. Actualiza la app." };
    const datos = {};
    for (const [k, v] of Object.entries(o.datos)) {
      if (!k.startsWith(PREFIJO) || typeof v !== "string") return { error: "La copia está dañada." };
      try { JSON.parse(v); } catch (e) { return { error: "La copia está dañada." }; }
      datos[k] = v;
    }
    if (!Object.keys(datos).length) return { error: "La copia está vacía." };
    let botellas = 0;
    try { const b = JSON.parse(datos["gasblender.biblioteca"] || "[]"); botellas = Array.isArray(b) ? b.length : 0; } catch (e) {}
    return { datos, fecha: o.fecha || null, botellas };
  }

  function nombreArchivo(fecha) {
    const d = fecha || new Date();
    const dos = (n) => String(n).padStart(2, "0");
    return `VitoGasBlender-copia-${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}.json`;
  }

  const Copia = { crear, leer, nombreArchivo, PREFIJO };
  if (typeof module !== "undefined" && module.exports) module.exports = Copia;
  else raiz.Copia = Copia;
})(this);
