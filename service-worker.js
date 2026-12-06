// Cambiar CACHE_NAME en cada deploy para forzar la actualización en las tabletas.
const CACHE_NAME = 'encuesta-nl27-v16';
const ARCHIVOS = [
  './', './index.html', './admin.html', './responder.html', './manifest.webmanifest',
  './css/app.css', './css/admin.css', './css/responder.css',
  './js/config.js', './js/catalogos.js', './js/cuestionario.js', './js/store.js', './js/remote.js',
  './js/boleta.js', './js/geo.js', './js/app.js', './js/admin.js', './js/analisis.js', './js/demo.js', './js/responder.js', './js/cuestionario-auto.js',
  './vendor/supabase.js', './vendor/xlsx.full.min.js', './vendor/leaflet.js', './vendor/leaflet.css',
  './data/secciones_nl.json', './data/colonias_nl.json',
  './icons/icon.svg', './icons/opinion.svg', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Archivos propios: primero red (para recibir cambios), si no hay red, caché.
// Llamadas a Supabase: nunca se cachean.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    // 'no-cache' = siempre pregunta al servidor si hay versión nueva (evita JS viejo tras un deploy)
    fetch(e.request, { cache: 'no-cache' }).then((r) => {
      const copia = r.clone();
      caches.open(CACHE_NAME).then((c) => c.put(e.request, copia));
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
