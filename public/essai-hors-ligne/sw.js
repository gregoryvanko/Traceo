// Service worker de l'essai C1-0 : garde la page et ses bibliothèques, et les sert depuis l'appareil.
// Sa portée se limite à /essai-hors-ligne/ : il ne touche pas à l'application Traceo.
const CACHE = 'essai-hors-ligne-1';
const FILES = [
  './', 'essai.css', 'essai.js', 'zone.js', 'style.js', 'manifest.webmanifest', 'data/trace.json',
  '/vendor/leaflet/leaflet.css', '/vendor/leaflet/leaflet.js',
  '/vendor/protomaps-leaflet/protomaps-leaflet.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys
      .filter((key) => key.startsWith('essai-hors-ligne-') && key !== CACHE)
      .map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  // La carte (OpenFreeMap) n'est pas gardée ici, mais tuile par tuile dans IndexedDB.
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(caches.open(CACHE)
    .then((cache) => cache.match(event.request, { ignoreSearch: true }))
    .then((hit) => hit ?? fetch(event.request)));
});
