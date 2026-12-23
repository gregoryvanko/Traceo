// État de la connexion à Traceo (lot C1-1, C-15). « Hors ligne » : pas de réseau, ou serveur
// injoignable. Le navigateur annonce vite une coupure franche, mais croit parfois être en ligne sans
// l'être : un appel d'API sans réponse est donc vérifié par la sonde publique GET /api/health, qui
// n'est pas journalisée. Hors ligne, la sonde est rappelée régulièrement tant que l'écran est visible.

const PROBE_TIMEOUT_MS = 8000;
const PROBE_INTERVAL_MS = 15000;

// Dépendances injectables pour les tests.
export function createConnection({ probe, browserOnline = () => true, isVisible = () => true, intervalMs = PROBE_INTERVAL_MS }) {
  let online = browserOnline();
  let probing = null;
  let timer = null;
  const listeners = new Set();

  function set(next) {
    if (next !== online) {
      online = next;
      for (const listener of listeners) listener(online);
    }
    clearInterval(timer);
    timer = online ? null : setInterval(() => { if (isVisible()) check(); }, intervalMs);
  }

  // Interroge le serveur ; plusieurs demandes en même temps partagent le même appel.
  function check() {
    if (!browserOnline()) {
      set(false);
      return Promise.resolve(false);
    }
    probing ??= probe().catch(() => false).then((ok) => {
      probing = null;
      set(ok);
      return ok;
    });
    return probing;
  }

  return {
    isOnline: () => online,
    onChange(listener) { listeners.add(listener); },
    check,
    lost: () => set(false),
    // Une réponse partie avant la coupure peut arriver juste après : le navigateur a le dernier mot.
    answered: () => { if (!online && browserOnline()) set(true); },
  };
}

async function probeHealth() {
  const response = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
  // Le portail d'un Wi-Fi public répond aussi, mais pas ce JSON.
  return response.ok && (await response.json()).status === 'ok';
}

export const connection = createConnection({
  probe: probeHealth,
  browserOnline: () => navigator.onLine !== false,
  isVisible: () => document.visibilityState === 'visible',
});

export function watchConnection() {
  window.addEventListener('offline', () => connection.lost());
  window.addEventListener('online', () => connection.check());
  // Retour à l'écran (iPhone rallumé) : l'état a pu changer pendant la pause.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && (!connection.isOnline() || navigator.onLine === false)) connection.check();
  });
}
