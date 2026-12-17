// Service worker minimal de Traceo (lot 13, T-01) : il rend l'application installable, sans rien
// garder hors ligne (le hors ligne arrive en phase C1, docs/hors-ligne.md).
// Il n'intercepte aucune requête (pas de gestionnaire « fetch ») : tout passe par le réseau comme
// sans service worker, et une nouvelle version du front est servie dès le rechargement suivant.

self.addEventListener('install', () => {
  // La nouvelle version remplace l'ancienne sans attendre la fermeture des onglets ouverts.
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
