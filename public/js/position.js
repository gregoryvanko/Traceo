// Position GPS de l'appareil (lot C1-4, C-10), suivie tant que la page est visible. Elle n'est jamais
// envoyée au serveur ni enregistrée.
//
// Écran éteint ou application en arrière-plan, le navigateur ne donne plus de position (limite du web) :
// le suivi s'arrête, et reprend seul au retour. La dernière position reste montrée, marquée « ancienne »
// jusqu'à la suivante.

const OPTIONS = { enableHighAccuracy: true, timeout: 30000, maximumAge: 5000 };

// geolocation, permissions : API du navigateur ; doc : document. Injectables pour les tests.
// onChange() : position, ancienneté ou état changés. onError(code) : 1 refusée, 2 indisponible,
// 3 trop longue.
export function createPositionWatch({ geolocation = navigator.geolocation, permissions = navigator.permissions, doc = document, onChange, onError }) {
  let wanted = false; // suivi demandé
  let watchId = null;
  let position = null; // { lat, lon, accuracy, stale }

  function clear() {
    if (watchId !== null) geolocation.clearWatch(watchId);
    watchId = null;
  }

  function setStale() {
    if (!position || position.stale) return;
    position = { ...position, stale: true };
    onChange();
  }

  function run() {
    if (!wanted || watchId !== null || doc.visibilityState !== 'visible') return;
    watchId = geolocation.watchPosition(({ coords }) => {
      if (!wanted) return;
      position = { lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy, stale: false };
      onChange();
    }, ({ code }) => {
      if (!wanted) return;
      if (code === 1) stop(); // refusée : plus rien à attendre
      else setStale();
      onError(code);
    }, OPTIONS);
  }

  function start() {
    if (!geolocation) {
      onError(2);
      return;
    }
    wanted = true;
    clear(); // redemandée : le navigateur redonne une position tout de suite, même immobile
    run();
  }

  function stop() {
    wanted = false;
    clear();
    if (!position) return;
    position = null;
    onChange();
  }

  doc.addEventListener('visibilitychange', () => {
    if (!wanted) return;
    if (doc.visibilityState === 'visible') run();
    else {
      clear();
      setStale();
    }
  });

  return {
    // Demande l'autorisation si elle n'a pas encore été donnée.
    start,
    // Sans rien demander à l'utilisateur : seulement si l'autorisation est déjà donnée.
    async startIfGranted(isStillWanted = () => true) {
      const status = await permissions?.query({ name: 'geolocation' }).catch(() => null);
      if (status?.state === 'granted' && isStillWanted()) start();
    },
    stop,
    get current() { return position; },
    get active() { return wanted; },
  };
}
