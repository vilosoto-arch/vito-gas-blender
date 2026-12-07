// Service worker: guarda la app en el teléfono para que funcione SIN CONEXIÓN.
// IMPORTANTE: cada vez que se publique una versión nueva, cambiar VERSION (si no, los
// teléfonos seguirán usando la copia guardada).
const VERSION = "2026-12-07-0954";
const CACHE = `vito-gas-blender-${VERSION}`;
const ARCHIVOS = [
  "./",
  "index.html",
  "gas.js",
  "biblioteca.js",
  "mezclas.js",
  "mezclas-ui.js",
  "costes.js",
  "costes-ui.js",
  "copia.js",
  "manifest.webmanifest",
  "icon.svg",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

// Al instalar: descargar y guardar todos los archivos de la app.
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

// Al activar: borrar las copias de versiones anteriores.
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k.startsWith("vito-gas-blender-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Al pedir un archivo: primero la copia guardada (funciona sin cobertura); si no está, internet.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((guardado) => guardado || fetch(e.request))
  );
});
