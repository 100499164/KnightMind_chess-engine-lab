// Service worker de KnightMind: guarda la web entera (incluidos los motores WebAssembly y sus redes)
// para que se pueda instalar y jugar sin conexión. La lista de ficheros y la versión las inyecta el
// plugin `serviceWorker` de vite.config.ts al compilar.
const VERSION = '__VERSION__';
const PRECACHE = self.__PRECACHE__;
const CACHE = `knightmind-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

// Al activarse una versión nueva se borran las cachés de las anteriores
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('knightmind-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  // Páginas: primero la red (para recibir versiones nuevas) y, sin conexión, la copia guardada
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('./', copy));
          return response;
        })
        .catch(() => caches.match('./', { ignoreVary: true })),
    );
    return;
  }

  // Recursos: llevan un hash en el nombre, así que la copia guardada siempre es válida. Se ignora
  // `Vary`: los módulos se piden con cabecera Origin y la copia se guardó sin ella.
  event.respondWith(
    caches.match(request, { ignoreVary: true }).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
