// Bivouacs et POI créés sans réseau (demande de Gregory, 24/12/2026, C-24, docs/hors-ligne.md) : gardés sur
// l'appareil, puis envoyés au serveur dès que Traceo répond. Sans DOM, testé par node:test.
//
// Une entrée : { clientId, user, kind ('bivouac' ou type de POI), lat, lon, body (champs de la fiche), hikeId
// (randonnée suivie à la création), createdAt, rev (change à chaque modification), edited, error }.
//   - clientId : un envoi rejoué après une réponse perdue rend le point déjà créé (known), pas un doublon ;
//   - error : { code, near?, hidden? }, refus du serveur ; plus renvoyée tant qu'elle n'est pas modifiée.
// Une entrée n'est effacée que créée sur le serveur, supprimée par l'utilisateur, ou par clear().
// localStorage, et pas la base des copies de randonnées : celle-ci s'efface quand un autre compte se connecte,
// alors que ces points n'existent encore nulle part ailleurs.

import { haversine } from './track-stats.js';

const KEY = 'traceo.pendingPlaces';
const TIMEOUT_MS = 30_000;
const RETRY_MS = 60_000;
export const MIN_DISTANCE_M = 50; // PLACE_MIN_DISTANCE_M du serveur

export function newClientId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const pathOf = (kind) => (kind === 'bivouac' ? 'bivouacs' : 'pois');
const placeOf = (res) => res.data?.bivouac ?? res.data?.poi ?? null;

// Pas de réponse claire de Traceo (coupure, panne, portail Wi-Fi, session expirée, trop d'appels) : à renvoyer
// plus tard. Le reste est un refus.
export function isTemporary(res) {
  if (res.ok) return !placeOf(res);
  return !res.status || res.status === 401 || res.status === 408 || res.status === 429 || res.status >= 500 || res.code === 'UNKNOWN';
}

// Point du même type à moins de 50 m parmi ceux que l'appareil connaît : même refus que le serveur (COM-09).
export function findNear(point, places) {
  return places.find((p) => p.kind === point.kind && haversine([p.lon, p.lat], [point.lon, point.lat]) <= MIN_DISTANCE_M) ?? null;
}

// api(method, path, body, options) : api.js. getUserId() : compte de l'appareil, ou null. isOnline() : Traceo répond.
// onChange() : liste changée. onSent(entry, place) : créée sur le serveur. onRejected(entry) : refusée.
export function createPendingPlaces({ api, storage, getUserId, isOnline = () => true, onChange = () => {}, onSent = () => {}, onRejected = () => {}, retryMs = RETRY_MS }) {
  let running = null;
  let again = false;
  let timer = null;

  function readAll() {
    try {
      const all = JSON.parse(storage().getItem(KEY));
      return Array.isArray(all) ? all : [];
    } catch {
      return [];
    }
  }
  // Lève une erreur si l'appareil refuse d'écrire : rien ne doit être dit « gardé » sans l'être.
  function writeAll(all) {
    if (all.length) storage().setItem(KEY, JSON.stringify(all));
    else storage().removeItem(KEY);
  }

  const list = () => {
    const user = getUserId();
    return user ? readAll().filter((p) => p.user === user) : [];
  };
  const find = (clientId) => list().find((p) => p.clientId === clientId) ?? null;

  function patch(clientId, change) {
    writeAll(readAll().map((p) => (p.clientId === clientId ? { ...p, ...change } : p)));
    onChange();
  }
  function remove(clientId) {
    writeAll(readAll().filter((p) => p.clientId !== clientId));
    onChange();
  }

  function add({ clientId = newClientId(), kind, lat, lon, body, hikeId = null }) {
    const entry = { clientId, user: getUserId(), kind, lat, lon, body, hikeId, createdAt: Date.now(), rev: 1, edited: false, error: null };
    writeAll([...readAll(), entry]);
    onChange();
    return entry;
  }

  // Fiche modifiée ou point déplacé avant l'envoi : une nouvelle chance après un refus.
  function update(clientId, { kind, lat, lon, body }) {
    const entry = find(clientId);
    if (!entry) return null;
    patch(clientId, {
      kind: kind ?? entry.kind, lat: lat ?? entry.lat, lon: lon ?? entry.lon, body: { ...entry.body, ...body },
      rev: entry.rev + 1, edited: true, error: null,
    });
    return find(clientId);
  }

  const send = (method, path, body) => api(method, path, body, { timeout: TIMEOUT_MS });
  function reject(entry, res) {
    // Modifiée pendant l'envoi : le refus ne la concerne plus.
    if (find(entry.clientId)?.rev !== entry.rev) return;
    const { near, hidden } = res.data?.error ?? {};
    patch(entry.clientId, { error: { code: res.code, ...(near ? { near } : {}), ...(hidden ? { hidden } : {}) } });
    onRejected(find(entry.clientId));
  }

  // Envoie une entrée. Faux : Traceo ne répond pas, inutile d'essayer les suivantes.
  async function sendOne(entry) {
    const fields = { ...entry.body, lat: entry.lat, lon: entry.lon };
    const res = await send('POST', `/${pathOf(entry.kind)}`, { ...fields, clientId: entry.clientId });
    if (isTemporary(res)) return false;
    if (!res.ok) {
      reject(entry, res);
      return true;
    }
    let place = placeOf(res);
    // Déjà créée par un envoi dont la réponse s'est perdue, puis modifiée ici : la modification suit.
    if (res.data.known && entry.edited) {
      const patched = await send('PATCH', `/${pathOf(entry.kind)}/${encodeURIComponent(place.id)}`, fields);
      if (isTemporary(patched)) return false;
      if (!patched.ok) {
        reject(entry, patched);
        return true;
      }
      place = placeOf(patched);
    }
    // Modifiée pendant l'envoi : gardée, le prochain tour envoie la modification.
    const latest = find(entry.clientId);
    if (latest && latest.rev !== entry.rev) {
      again = true;
      return true;
    }
    if (latest) remove(entry.clientId);
    onSent(entry, place);
    return true;
  }

  async function run() {
    clearTimeout(timer);
    do {
      again = false;
      for (const { clientId } of list().filter((p) => !p.error)) {
        if (!isOnline()) return;
        const entry = find(clientId); // peut avoir changé pendant l'envoi des précédentes
        if (entry && !entry.error && !(await sendOne(entry))) {
          // Traceo semble en ligne mais ne répond pas bien : nouvel essai plus tard.
          timer = setTimeout(sync, retryMs);
          timer.unref?.();
          return;
        }
      }
    } while (again);
  }

  // Un seul envoi à la fois ; une demande arrivée pendant l'envoi relance un tour.
  function sync() {
    if (running) {
      again = true;
      return running;
    }
    if (!isOnline() || !list().some((p) => !p.error)) return Promise.resolve();
    running = run().finally(() => { running = null; });
    return running;
  }

  return {
    list,
    find,
    add,
    update,
    remove,
    sync,
    // Déconnexion confirmée, ou compte supprimé : les points non envoyés de ce compte sont perdus.
    clear() {
      const user = getUserId();
      writeAll(readAll().filter((p) => p.user !== user));
      onChange();
    },
  };
}
