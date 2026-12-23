// Modèle d'édition de la trace (lot 5), sans DOM ni Leaflet : testable avec node:test.
//
// Une trace = des points de passage { lat, lon } et, entre deux points consécutifs, un segment
// { mode, status, coordinates } (coordonnées [lon, lat, altitude?], ordre GeoJSON, comme l'API).
//   - mode 'routed' (A-12) : géométrie calculée par BRouter, via l'API Traceo ;
//   - mode 'free' (A-13) : ligne droite entre les deux points.
//   - mode 'jump' : SAUT (transport…), ligne droite qui ne compte ni dans la distance ni dans le
//     D+ / D- (décision de Gregory, 18/12/2026) ; créé en supprimant une étape du milieu.
//   - status 'computed' : géométrie à jour ; 'pending' : segment routé en attente de calcul, tracé
//     provisoirement en ligne droite (calcul en cours, ou BRouter ne répond pas, T-09) ;
//     'not_found' : BRouter n'a trouvé aucun chemin, le segment est passé en mode libre (A-21).
//
// Chaque opération d'édition renvoie un NOUVEL état (les états ne sont jamais modifiés) : c'est ce
// qui rend l'annulation simple (A-18). Les géométries routées sont des tableaux partagés entre
// états, jamais modifiés non plus.

import { haversine } from './track-stats.js';

export const MODES = Object.freeze(['routed', 'free']); // mode par défaut des nouveaux segments
export const JUMP = 'jump';
// Modes qu'un segment existant peut prendre par ses menus (le saut se choisit à la main, Gregory,
// 18/12/2026).
export const SEGMENT_MODES = Object.freeze(['routed', 'free', JUMP]);

// Lot 7 : un point de passage peut porter un arrêt (voir stages.js) :
//   { lat, lon, stop: null | 'bivouac' | 'end', bivouac: clé du bivouac (id, ou clé temporaire tant
//     qu'il n'est pas créé), stageName, stageNote }
// Le nom et la note de la dernière étape, quand le dernier point n'a pas d'arrêt : track.finalStage.
export const STOPS = Object.freeze(['bivouac', 'end']);
const EMPTY_STAGE = Object.freeze({ name: '', note: '' });

const plainPoint = ({ lat, lon }) => ({ lat, lon, stop: null, bivouac: null, stageName: '', stageNote: '' });
const withPoint = (w) => ({ stop: null, bivouac: null, stageName: '', stageNote: '', ...w });
const keep = (track, waypoints, segments) => ({ ...track, waypoints, segments });

const samePoint = (a, b) => a.lat === b.lat && a.lon === b.lon;
const straight = (from, to) => [[from.lon, from.lat], [to.lon, to.lat]];

// Point hors sentier : BRouter s'arrête au point de sentier le plus proche ; le segment routé est
// alors prolongé en ligne droite, la plus courte possible, jusqu'au point, et le suivant repart de
// lui par la même ligne (aller et retour, comptés dans la distance). Pour tout point de passage
// (demande de Gregory, 23/12/2026) ; d'abord réservé aux arrêts (15/12/2026).
// En dessous de ce seuil, rien n'est ajouté : un point posé sur un sentier n'est jamais pile dessus,
// et chacun ajouterait sinon un petit aller-retour (50 m du temps où seuls les arrêts étaient reliés).
export const LINK_MIN_METERS = 10;
const pointCoord = (w) => [w.lon, w.lat];

function linkEnds(coordinates, from, to) {
  let out = coordinates;
  if (haversine(pointCoord(from), out[0]) > LINK_MIN_METERS) out = [pointCoord(from), ...out];
  if (haversine(out[out.length - 1], pointCoord(to)) > LINK_MIN_METERS) out = [...out, pointCoord(to)];
  return out;
}

// Relie les points hors sentier à leurs segments routés déjà calculés (randonnée enregistrée avant
// cette règle). Renvoie le même état si rien ne change.
export function linkPoints(track) {
  let changed = false;
  const segments = track.segments.map((s, i) => {
    if (s.mode !== 'routed' || s.status !== 'computed') return s;
    const coordinates = linkEnds(s.coordinates, track.waypoints[i], track.waypoints[i + 1]);
    if (coordinates === s.coordinates) return s;
    changed = true;
    return { ...s, coordinates };
  });
  return changed ? keep(track, track.waypoints, segments) : track;
}

// Segment neuf entre deux points : ligne droite tout de suite ; s'il est routé, il attend son calcul.
export function newSegment(from, to, mode) {
  return { mode, status: mode === 'routed' ? 'pending' : 'computed', coordinates: straight(from, to) };
}

export function emptyTrack() {
  return { waypoints: [], segments: [], finalStage: EMPTY_STAGE };
}

// État reçu de l'API (forme complète d'une randonnée).
export function fromHike(hike) {
  return {
    waypoints: (hike.waypoints ?? []).map((w) => withPoint({
      lat: w.lat,
      lon: w.lon,
      stop: w.stop ?? null,
      bivouac: w.bivouac ?? null,
      stageName: w.stageName ?? '',
      stageNote: w.stageNote ?? '',
    })),
    segments: (hike.segments ?? []).map(({ mode, status, coordinates }) => ({ mode, status, coordinates })),
    finalStage: { name: hike.finalStage?.name ?? '', note: hike.finalStage?.note ?? '' },
  };
}

// Corps de PUT /api/hikes/:id/track. resolve(clé) : identifiant connu d'un bivouac créé entre-temps
// (une clé temporaire devient un id après l'enregistrement qui l'a créé).
export function toPayload(track, resolve = (key) => key) {
  return {
    waypoints: track.waypoints.map((w) => {
      const out = { lat: w.lat, lon: w.lon, stop: w.stop ?? null, stageName: w.stageName ?? '', stageNote: w.stageNote ?? '' };
      if (w.stop === 'bivouac') out.bivouac = resolve(w.bivouac);
      return out;
    }),
    segments: track.segments,
    finalStage: track.finalStage ?? EMPTY_STAGE,
  };
}

// A-11 : ajouter un point à la fin (le premier est le départ). point peut porter un arrêt (bivouac
// existant choisi sur la carte, lot 7).
export function addPoint(track, point, mode) {
  const p = withPoint(point);
  const waypoints = [...track.waypoints, p];
  if (track.waypoints.length === 0) return keep(track, waypoints, []);
  const last = track.waypoints[track.waypoints.length - 1];
  return keep(track, waypoints, [...track.segments, newSegment(last, p, mode)]);
}

// A-15 : déplacer un point ; les segments adjacents gardent leur mode et sont recalculés. Le point
// garde son arrêt (lot 7).
export function movePoint(track, index, point) {
  const waypoints = track.waypoints.map((w, i) => (i === index ? { ...w, lat: point.lat, lon: point.lon } : w));
  const segments = track.segments.map((s, i) => (i === index - 1 || i === index ? newSegment(waypoints[i], waypoints[i + 1], s.mode) : s));
  return keep(track, waypoints, segments);
}

// A-16 : insérer un point au milieu du segment segIndex ; les deux moitiés gardent son mode.
export function insertPoint(track, segIndex, point) {
  const { waypoints: wps, segments: segs } = track;
  const mode = segs[segIndex].mode;
  point = plainPoint(point);
  const waypoints = [...wps.slice(0, segIndex + 1), point, ...wps.slice(segIndex + 1)];
  const segments = [
    ...segs.slice(0, segIndex),
    newSegment(wps[segIndex], point, mode),
    newSegment(point, wps[segIndex + 1], mode),
    ...segs.slice(segIndex + 1),
  ];
  return keep(track, waypoints, segments);
}

// A-17 : supprimer un point. Au milieu, les deux segments fusionnent en un seul, qui prend le mode
// du segment qui arrivait au point (hypothèse du lot 5), et il est recalculé.
export function removePoint(track, index) {
  const { waypoints: wps, segments: segs } = track;
  const waypoints = wps.filter((_, i) => i !== index);
  if (index === 0) return keep(track, waypoints, segs.slice(1));
  if (index === wps.length - 1) return keep(track, waypoints, segs.slice(0, -1));
  const merged = newSegment(wps[index - 1], wps[index + 1], segs[index - 1].mode);
  return keep(track, waypoints, [...segs.slice(0, index - 1), merged, ...segs.slice(index + 1)]);
}

// A-14 : changer le mode d'un segment existant.
export function setSegmentMode(track, segIndex, mode) {
  const segments = track.segments.map((s, i) => (i === segIndex ? newSegment(track.waypoints[i], track.waypoints[i + 1], mode) : s));
  return keep(track, track.waypoints, segments);
}

// A-19 : inverser le sens. Les géométries sont retournées telles quelles, sans nouveau calcul
// (hypothèse du lot 5 : BRouter pourrait proposer un autre chemin dans l'autre sens).
// Lot 7 : les arrêts restent sur leurs points ; les étapes sont parcourues dans l'autre sens, chacune
// garde son nom et sa note (déplacés vers son nouveau point de fin).
export function reverse(track) {
  const metas = stageMetas(track).reverse();
  const waypoints = [...track.waypoints].reverse().map((w) => ({ ...w, stageName: '', stageNote: '' }));
  const segments = [...track.segments].reverse().map((s) => ({ ...s, coordinates: [...s.coordinates].reverse() }));
  return setStageMetas({ ...track, waypoints, segments, finalStage: EMPTY_STAGE }, metas);
}

// A-20 : boucler = ajouter le départ comme nouveau point d'arrivée. Sans effet si la trace a moins
// de deux points ou finit déjà au départ.
export function closeLoop(track, mode) {
  const { waypoints: wps } = track;
  if (wps.length < 2 || samePoint(wps[0], wps[wps.length - 1])) return track;
  return addPoint(track, { lat: wps[0].lat, lon: wps[0].lon }, mode);
}

// ---- Étapes (lot 7) ---------------------------------------------------------------------------

const isLast = (track, index) => index === track.waypoints.length - 1;
const isCut = (track, i) => i > 0 && i < track.waypoints.length - 1 && Boolean(track.waypoints[i].stop);

// Points qui terminent chaque étape (voir stages.js).
function stageEndIndexes(track) {
  const ends = [];
  track.waypoints.forEach((_, i) => {
    if (isCut(track, i)) ends.push(i);
  });
  if (track.waypoints.length) ends.push(track.waypoints.length - 1);
  return ends;
}

// Nom et note de chaque étape, dans l'ordre.
export function stageMetas(track) {
  return stageEndIndexes(track).map((i) => {
    const w = track.waypoints[i];
    if (isLast(track, i) && !w.stop) return { name: track.finalStage?.name ?? '', note: track.finalStage?.note ?? '' };
    return { name: w.stageName ?? '', note: w.stageNote ?? '' };
  });
}

// Pose les noms et notes des étapes (même ordre que stageMetas).
function setStageMetas(track, metas) {
  const ends = stageEndIndexes(track);
  const waypoints = [...track.waypoints];
  let finalStage = track.finalStage ?? EMPTY_STAGE;
  ends.forEach((i, k) => {
    const meta = metas[k] ?? EMPTY_STAGE;
    if (i === waypoints.length - 1 && !waypoints[i].stop) finalStage = { name: meta.name, note: meta.note };
    else waypoints[i] = { ...waypoints[i], stageName: meta.name, stageNote: meta.note };
  });
  return { ...track, waypoints, finalStage };
}

// A-41 : le point devient un bivouac (stop 'bivouac', bivouacKey : bivouac existant ou clé
// temporaire), une fin d'étape sans attribut ('end') ou un point simple (null). Sur le dernier
// point, le nom et la note de la dernière étape suivent (finalStage ↔ point).
export function setStop(track, index, stop, bivouacKey = null) {
  const w = track.waypoints[index];
  if (!w) return track;
  const next = { ...w, stop, bivouac: stop === 'bivouac' ? bivouacKey : null };
  let { finalStage = EMPTY_STAGE } = track;
  if (isLast(track, index)) {
    if (!w.stop && stop) {
      Object.assign(next, { stageName: finalStage.name, stageNote: finalStage.note });
      finalStage = EMPTY_STAGE;
    } else if (w.stop && !stop) {
      finalStage = { name: w.stageName ?? '', note: w.stageNote ?? '' };
      Object.assign(next, { stageName: '', stageNote: '' });
    }
  } else if (!stop) {
    // Point du milieu redevenu simple : son étape fusionne avec la suivante (qui garde son nom).
    Object.assign(next, { stageName: '', stageNote: '' });
  }
  const waypoints = track.waypoints.map((p, i) => (i === index ? next : p));
  return { ...track, waypoints, finalStage };
}

// A-43 : nommer une étape et lui ajouter une note.
export function setStageMeta(track, stageIndex, meta) {
  const metas = stageMetas(track);
  if (!metas[stageIndex]) return track;
  metas[stageIndex] = { name: meta.name ?? '', note: meta.note ?? '' };
  return setStageMetas(track, metas);
}

// Supprimer une étape entière (demande de Gregory, 18/12/2026). Sans effet s'il n'y a qu'une étape.
//   - Première étape : ses points disparaissent ; son point de fin devient le départ et garde son
//     bivouac (bivouac de la veille), pas une simple fin d'étape.
//   - Dernière étape : ses points disparaissent ; la fin de l'étape précédente devient l'arrivée,
//     avec son arrêt, son nom et sa note.
//   - Étape du milieu : ses points intermédiaires disparaissent ; la fin de l'étape précédente est
//     reliée par un SAUT (ligne droite en pointillé, hors distance et D+, Gregory 18/12/2026) au
//     point de fin de l'étape supprimée,
//     qui redevient un point simple : l'étape suivante commence donc par cette ligne droite.
export function removeStage(track, stageIndex) {
  const ends = stageEndIndexes(track);
  if (ends.length < 2 || stageIndex < 0 || stageIndex >= ends.length) return track;
  const { waypoints: wps, segments: segs } = track;
  const start = stageIndex === 0 ? 0 : ends[stageIndex - 1];
  const end = ends[stageIndex];
  if (stageIndex === 0) {
    const first = wps[end];
    const departure = { ...first, stop: first.stop === 'bivouac' ? 'bivouac' : null, bivouac: first.stop === 'bivouac' ? first.bivouac : null, stageName: '', stageNote: '' };
    return keep(track, [departure, ...wps.slice(end + 1)], segs.slice(end));
  }
  if (stageIndex === ends.length - 1) {
    return keep(track, wps.slice(0, start + 1), segs.slice(0, start));
  }
  const joint = { ...wps[end], stop: null, bivouac: null, stageName: '', stageNote: '' };
  const link = { mode: JUMP, status: 'computed', coordinates: straight(wps[start], joint) };
  return keep(track, [...wps.slice(0, start + 1), joint, ...wps.slice(end + 1)], [...segs.slice(0, start), link, ...segs.slice(end)]);
}

// Clés de bivouac utilisées par la trace.
export function bivouacKeys(track) {
  return [...new Set(track.waypoints.filter((w) => w.stop === 'bivouac' && w.bivouac).map((w) => w.bivouac))];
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
    return { mode: 'routed', status: 'computed', coordinates: linkEnds(result.coordinates, track.waypoints[i], track.waypoints[i + 1]) };
  });
  return changed ? keep(track, track.waypoints, segments) : track;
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
