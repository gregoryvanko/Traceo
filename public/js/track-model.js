// Modèle d'édition de la trace (lot 5), sans DOM ni Leaflet : testable avec node:test.
//
// Une trace = des points de passage { lat, lon } et, entre deux points consécutifs, un segment
// { mode, status, coordinates } (coordonnées [lon, lat, altitude?], ordre GeoJSON, comme l'API).
//   - mode 'routed' (A-12) : géométrie calculée par BRouter, via l'API Traceo ;
//   - mode 'free' (A-13) : ligne droite entre les deux points.
//   - status 'computed' : géométrie à jour ; 'pending' : segment routé en attente de calcul, tracé
//     provisoirement en ligne droite (calcul en cours, ou BRouter ne répond pas, T-09) ;
//     'not_found' : BRouter n'a trouvé aucun chemin, le segment est passé en mode libre (A-21).
//
// Chaque opération d'édition renvoie un NOUVEL état (les états ne sont jamais modifiés) : c'est ce
// qui rend l'annulation simple (A-18). Les géométries routées sont des tableaux partagés entre
// états, jamais modifiés non plus.

export const MODES = Object.freeze(['routed', 'free']);

const samePoint = (a, b) => a.lat === b.lat && a.lon === b.lon;
const straight = (from, to) => [[from.lon, from.lat], [to.lon, to.lat]];

// Segment neuf entre deux points : ligne droite tout de suite ; s'il est routé, il attend son calcul.
export function newSegment(from, to, mode) {
  return { mode, status: mode === 'routed' ? 'pending' : 'computed', coordinates: straight(from, to) };
}

export function emptyTrack() {
  return { waypoints: [], segments: [] };
}

// État reçu de l'API (forme complète d'une randonnée).
export function fromHike(hike) {
  return {
    waypoints: (hike.waypoints ?? []).map(({ lat, lon }) => ({ lat, lon })),
    segments: (hike.segments ?? []).map(({ mode, status, coordinates }) => ({ mode, status, coordinates })),
  };
}

// Corps de PUT /api/hikes/:id/track.
export function toPayload(track) {
  return { waypoints: track.waypoints, segments: track.segments };
}

// A-11 : ajouter un point à la fin (le premier est le départ).
export function addPoint(track, point, mode) {
  const waypoints = [...track.waypoints, point];
  if (track.waypoints.length === 0) return { waypoints, segments: [] };
  const last = track.waypoints[track.waypoints.length - 1];
  return { waypoints, segments: [...track.segments, newSegment(last, point, mode)] };
}

// A-15 : déplacer un point ; les segments adjacents gardent leur mode et sont recalculés.
export function movePoint(track, index, point) {
  const waypoints = track.waypoints.map((w, i) => (i === index ? point : w));
  const segments = track.segments.map((s, i) => (i === index - 1 || i === index ? newSegment(waypoints[i], waypoints[i + 1], s.mode) : s));
  return { waypoints, segments };
}

// A-16 : insérer un point au milieu du segment segIndex ; les deux moitiés gardent son mode.
export function insertPoint(track, segIndex, point) {
  const { waypoints: wps, segments: segs } = track;
  const mode = segs[segIndex].mode;
  const waypoints = [...wps.slice(0, segIndex + 1), point, ...wps.slice(segIndex + 1)];
  const segments = [
    ...segs.slice(0, segIndex),
    newSegment(wps[segIndex], point, mode),
    newSegment(point, wps[segIndex + 1], mode),
    ...segs.slice(segIndex + 1),
  ];
  return { waypoints, segments };
}

// A-17 : supprimer un point. Au milieu, les deux segments fusionnent en un seul, qui prend le mode
// du segment qui arrivait au point (hypothèse du lot 5), et il est recalculé.
export function removePoint(track, index) {
  const { waypoints: wps, segments: segs } = track;
  const waypoints = wps.filter((_, i) => i !== index);
  if (index === 0) return { waypoints, segments: segs.slice(1) };
  if (index === wps.length - 1) return { waypoints, segments: segs.slice(0, -1) };
  const merged = newSegment(wps[index - 1], wps[index + 1], segs[index - 1].mode);
  return { waypoints, segments: [...segs.slice(0, index - 1), merged, ...segs.slice(index + 1)] };
}

// A-14 : changer le mode d'un segment existant.
export function setSegmentMode(track, segIndex, mode) {
  const segments = track.segments.map((s, i) => (i === segIndex ? newSegment(track.waypoints[i], track.waypoints[i + 1], mode) : s));
  return { waypoints: track.waypoints, segments };
}

// A-14, depuis le menu d'un point : les segments qui touchent ce point (entrant et sortant) et ne
// sont pas encore dans le mode demandé passent dans ce mode ; les autres ne changent pas.
export function segmentsAroundToChange(track, index, mode) {
  return [index - 1, index].filter((i) => track.segments[i] && track.segments[i].mode !== mode);
}

export function setModeAroundPoint(track, index, mode) {
  const targets = segmentsAroundToChange(track, index, mode);
  if (!targets.length) return track;
  const segments = track.segments.map((s, i) => (targets.includes(i) ? newSegment(track.waypoints[i], track.waypoints[i + 1], mode) : s));
  return { waypoints: track.waypoints, segments };
}

// A-19 : inverser le sens. Les géométries sont retournées telles quelles, sans nouveau calcul
// (hypothèse du lot 5 : BRouter pourrait proposer un autre chemin dans l'autre sens).
export function reverse(track) {
  return {
    waypoints: [...track.waypoints].reverse(),
    segments: [...track.segments].reverse().map((s) => ({ ...s, coordinates: [...s.coordinates].reverse() })),
  };
}

// A-20 : boucler = ajouter le départ comme nouveau point d'arrivée. Sans effet si la trace a moins
// de deux points ou finit déjà au départ.
export function closeLoop(track, mode) {
  const { waypoints: wps } = track;
  if (wps.length < 2 || samePoint(wps[0], wps[wps.length - 1])) return track;
  return addPoint(track, { ...wps[0] }, mode);
}

export function canLoop(track) {
  const { waypoints: wps } = track;
  return wps.length >= 2 && !samePoint(wps[0], wps[wps.length - 1]);
}

// ---- Calcul des segments routés ------------------------------------------------------------

// Clé d'un segment à calculer : ses deux extrémités. Un résultat de BRouter n'est appliqué qu'aux
// segments qui ont encore exactement ces extrémités (l'utilisateur a pu bouger un point entre-temps).
export function segmentKey(track, segIndex) {
  const a = track.waypoints[segIndex];
  const b = track.waypoints[segIndex + 1];
  return `${a.lat},${a.lon}|${b.lat},${b.lon}`;
}

// Segments routés en attente de calcul : [{ index, key, from, to }].
export function pendingSegments(track) {
  const out = [];
  track.segments.forEach((s, i) => {
    if (s.mode === 'routed' && s.status === 'pending') {
      out.push({ index: i, key: segmentKey(track, i), from: track.waypoints[i], to: track.waypoints[i + 1] });
    }
  });
  return out;
}

// Applique un résultat de calcul aux segments routés en attente qui ont cette clé.
// result : { coordinates } (trouvé) ou { notFound: true } (A-21 : passage en mode libre, signalé).
// Renvoie le même état si rien ne change.
export function applyRoute(track, key, result) {
  let changed = false;
  const segments = track.segments.map((s, i) => {
    if (s.mode !== 'routed' || s.status !== 'pending' || segmentKey(track, i) !== key) return s;
    changed = true;
    if (result.notFound) return { mode: 'free', status: 'not_found', coordinates: straight(track.waypoints[i], track.waypoints[i + 1]) };
    return { mode: 'routed', status: 'computed', coordinates: result.coordinates };
  });
  return changed ? { waypoints: track.waypoints, segments } : track;
}

// ---- Historique (A-18) ------------------------------------------------------------------------

// Annuler / rétablir pendant la session d'édition seulement (décision 13 du plan) : rien n'est
// enregistré côté serveur. limit : nombre d'états gardés pour annuler.
export function createHistory(initial, limit = 100) {
  let past = [];
  let present = initial;
  let future = [];
  return {
    get current() {
      return present;
    },
    // Nouvelle modification de l'utilisateur : elle peut être annulée.
    push(state) {
      if (state === present) return;
      past = [...past, present].slice(-limit);
      present = state;
      future = [];
    },
    // Changement qui n'est pas une action de l'utilisateur (résultat d'un calcul) : remplace
    // l'état présent sans créer d'étape d'annulation.
    replace(state) {
      present = state;
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    undo() {
      if (!past.length) return present;
      future = [present, ...future];
      present = past[past.length - 1];
      past = past.slice(0, -1);
      return present;
    },
    redo() {
      if (!future.length) return present;
      past = [...past, present];
      present = future[0];
      future = future.slice(1);
      return present;
    },
  };
}
