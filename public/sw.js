// Service worker de Traceo (lot C1-1, plan C1, Q10) : garde les fichiers de l'application sur
// l'appareil et les sert toujours depuis lui, avec ou sans réseau.
//
// - TRACEO_VERSION et TRACEO_FILES ([adresse, empreinte]) sont ajoutés en tête de ce fichier par le
//   serveur (server/front-version.js) : un fichier du front qui change donne une nouvelle version.
// - Une version est gardée entière ou pas du tout : chaque fichier est vérifié avec son empreinte.
// - Une nouvelle version attend : elle prend la place de l'ancienne quand l'utilisateur accepte de
//   recharger (public/js/app-update.js), ou quand toutes les fenêtres de Traceo ont été fermées.
// - Jamais gardés ici : les appels /api, les fonds de carte, la page /essai-hors-ligne/.

const PREFIX = 'traceo-app-';
const CACHE = PREFIX + self.TRACEO_VERSION;
const FILES = self.TRACEO_FILES;
const PATHS = new Set(FILES.map(([url]) => url));

async function appCaches() {
  return (await caches.keys()).filter((key) => key.startsWith(PREFIX));
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const first = (await appCaches()).every((key) => key === CACHE);
    try {
      const cache = await caches.open(CACHE);
      await cache.addAll(FILES.map(([url, integrity]) => new Request(url, { cache: 'reload', integrity })));
    } catch (error) {
      await caches.delete(CACHE); // incomplète : le navigateur réessaiera
      throw error;
    }
    // Première version gardée : rien à remplacer (l'ancien service worker ne gardait rien).
    if (first) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const old = (await appCaches()).filter((key) => key !== CACHE);
    await Promise.all(old.map((key) => caches.delete(key)));
    await self.clients.claim();
    // Les autres fenêtres ouvertes montrent encore l'ancienne version : elles proposent de recharger.
    if (old.length) for (const client of await self.clients.matchAll()) client.postMessage('traceo-updated');
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'traceo-activate') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = url.pathname === '/index.html' ? '/' : url.pathname;
  if (!PATHS.has(path)) return;
  event.respondWith((async () => {
    const hit = await caches.match(path, { cacheName: CACHE, ignoreVary: true }).catch(() => undefined);
    return hit ?? fetch(event.request);
  })());
});
