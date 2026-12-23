// Mises à jour de l'application gardée sur l'appareil (lot C1-1, plan C1, Q10). Une nouvelle version se
// télécharge derrière ; onReady est appelé quand elle est prête, apply() recharge la page avec elle.

const CHECK_INTERVAL_MS = 60 * 60 * 1000;

export function setupAppUpdate({ onReady }) {
  const workers = navigator.serviceWorker;
  // Navigation privée, contexte non sécurisé : Traceo marche sans, avec du réseau.
  if (!workers) return { apply: () => window.location.reload(), check() {} };

  let registration = null;
  let checkedAt = Date.now();
  let applying = false;

  // La toute première version s'active d'elle-même juste après son installation : on ne signale que
  // celle qui attend vraiment.
  function signalWaiting() {
    setTimeout(() => { if (registration.waiting && workers.controller) onReady(); }, 1000);
  }

  function follow(worker) {
    worker?.addEventListener('statechange', () => { if (worker.state === 'installed') signalWaiting(); });
  }

  workers.register('/sw.js').then((result) => {
    registration = result;
    if (registration.waiting) signalWaiting();
    follow(registration.installing);
    registration.addEventListener('updatefound', () => follow(registration.installing));
  }).catch(() => {});

  // Version activée depuis une autre fenêtre : celle-ci montre encore l'ancienne.
  workers.addEventListener('message', (event) => {
    if (event.data === 'traceo-updated' && !applying) onReady();
  });
  workers.addEventListener('controllerchange', () => { if (applying) window.location.reload(); });

  // Une application installée reste ouverte des jours : nouvelle version cherchée au retour à
  // l'écran, une fois par heure au plus.
  function check() {
    if (!registration || Date.now() - checkedAt < CHECK_INTERVAL_MS) return;
    checkedAt = Date.now();
    registration.update().catch(() => {});
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });

  return {
    check,
    apply() {
      if (!registration?.waiting) return window.location.reload();
      applying = true;
      registration.waiting.postMessage('traceo-activate');
      return undefined;
    },
  };
}
