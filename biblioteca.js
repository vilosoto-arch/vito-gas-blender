// Biblioteca de botellas (sin interfaz).
// Cada botella: { id, nombre, tipo: "nodriza" | "carga", volumen (L), pTrabajo (bar, opcional),
//                 precio (€ por carga de aire en el centro, opcional) }

const Biblioteca = {
  TIPOS: ["nodriza", "carga"],

  /** Devuelve un mensaje de error, o null si la botella es válida. */
  validar({ nombre, tipo, volumen, pTrabajo, precio }) {
    if (!String(nombre ?? "").trim()) return "Ponle un nombre a la botella.";
    if (!this.TIPOS.includes(tipo)) return "Elige si es nodriza o botella de carga.";
    if (!(typeof volumen === "number" && isFinite(volumen) && volumen > 0)) return "El volumen debe ser mayor que 0.";
    if (pTrabajo !== undefined && pTrabajo !== null && !Number.isNaN(pTrabajo) &&
        !(isFinite(pTrabajo) && pTrabajo > 0)) return "La presión de trabajo debe ser mayor que 0 (o dejarla vacía).";
    if (precio !== undefined && precio !== null && !Number.isNaN(precio) &&
        !(isFinite(precio) && precio >= 0)) return "El precio no puede ser negativo (o déjalo vacío).";
    return null;
  },

  /** Añade (sin id) o modifica (con id) una botella. Devuelve { lista } o { error }. */
  guardar(lista, botella) {
    const error = this.validar(botella);
    if (error) return { error };
    const limpia = {
      id: botella.id || nuevoId(),
      nombre: String(botella.nombre).trim(),
      tipo: botella.tipo,
      volumen: botella.volumen,
      pTrabajo: Number.isFinite(botella.pTrabajo) ? botella.pTrabajo : null,
      precio: Number.isFinite(botella.precio) ? botella.precio : null,
    };
    const existe = lista.some((b) => b.id === limpia.id);
    return { lista: existe ? lista.map((b) => (b.id === limpia.id ? limpia : b)) : [...lista, limpia], botella: limpia };
  },

  borrar(lista, id) { return lista.filter((b) => b.id !== id); },

  buscar(lista, id) { return id ? lista.find((b) => b.id === id) || null : null; },

  /** Botellas de un tipo, ordenadas por nombre. */
  deTipo(lista, tipo) {
    return lista.filter((b) => b.tipo === tipo).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  },
};

function nuevoId() { return "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

if (typeof module !== "undefined") module.exports = Biblioteca;
