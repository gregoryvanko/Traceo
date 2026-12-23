// Randonnée suivie, gardée sur l'appareil (lot C1-4, C-20) : une application fermée par iOS en pleine
// marche la rouvre au lancement suivant. Oubliée quand on quitte le suivi ou qu'on se déconnecte.
// { user, id, distance } : distance = dernière place connue sur la trace, en mètres depuis le départ
// (C-13), jamais la position GPS.

const KEY = 'traceo.follow';
// Place réécrite seulement après ce déplacement : la position change chaque seconde.
const STEP_METERS = 50;

export function readFollow() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY));
    return typeof value?.id === 'string' && typeof value.user === 'string' ? value : null;
  } catch {
    return null;
  }
}

export function writeFollow(value) {
  try {
    if (value) localStorage.setItem(KEY, JSON.stringify(value));
    else localStorage.removeItem(KEY);
  } catch {
    // Stockage indisponible : le suivi vaut jusqu'à la fermeture de l'application.
  }
}

export function writeFollowDistance(id, distance) {
  const value = readFollow();
  if (value?.id !== id || Math.abs((value.distance ?? -Infinity) - distance) < STEP_METERS) return;
  writeFollow({ ...value, distance: Math.round(distance) });
}
