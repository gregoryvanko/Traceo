// Étapes d'une randonnée (lot 7, A-40 à A-45), sans DOM : partagé par le navigateur et le serveur,
// testé par node:test.
//
// Une coupure d'étape EST un point de passage qui porte un arrêt (décision de Gregory, 15/12/2026) :
// waypoint.stop = 'bivouac' (le point est un bivouac) ou 'end' (fin d'étape sans attribut : refuge,
// gîte, retour au véhicule… A-41) ; null pour un point simple.
//   - Seuls les arrêts des points du MILIEU coupent la randonnée. Un arrêt sur le dernier point dit
//     comment finit la dernière étape ; sur le départ, d'où l'on part (bivouac de la veille).
//   - Une randonnée sans coupure a une seule étape (A-45).
//   - Le nom et la note d'une étape (A-43) sont portés par le point qui la termine (stageName,
//     stageNote) ; ceux de la dernière étape, si le dernier point n'a pas d'arrêt, par finalStage.

import { buildProfile, profileStats } from './track-stats.js';

export const STOPS = Object.freeze(['bivouac', 'end']);

const isCut = (waypoints, i) => i > 0 && i < waypoints.length - 1 && Boolean(waypoints[i].stop);

// Indices des points qui terminent chaque étape (le dernier point termine la dernière).
export function stageEnds(waypoints) {
  const ends = [];
  waypoints.forEach((_, i) => {
    if (isCut(waypoints, i)) ends.push(i);
  });
  if (waypoints.length) ends.push(waypoints.length - 1);
  return ends;
}

// Nombre d'étapes : au moins une (A-45).
export function stageCount(waypoints) {
  return Math.max(1, stageEnds(waypoints ?? []).length);
}

// Nom et note de l'étape qui finit au point endIndex.
function stageMeta(track, endIndex) {
  const w = track.waypoints[endIndex];
  const last = endIndex === track.waypoints.length - 1;
  if (last && !w.stop) return { name: track.finalStage?.name ?? '', note: track.finalStage?.note ?? '' };
  return { name: w.stageName ?? '', note: w.stageNote ?? '' };
}

// Étapes : [{ index, startWaypoint, endWaypoint, stop, bivouac, name, note }].
export function listStages(track) {
  const wps = track.waypoints ?? [];
  if (wps.length < 2) return [];
  let start = 0;
  return stageEnds(wps).map((end, index) => {
    const w = wps[end];
    const stage = { index, startWaypoint: start, endWaypoint: end, stop: w.stop ?? null, bivouac: w.bivouac ?? null, ...stageMeta(track, end) };
    start = end;
    return stage;
  });
}

// Étapes avec leurs statistiques (A-44) et la portion du profil qu'elles couvrent (from, to).
export function stagesWithStats(track, profile = buildProfile(track.segments)) {
  return listStages(track).map((stage) => {
    const first = profile.segmentRanges[stage.startWaypoint];
    const last = profile.segmentRanges[stage.endWaypoint - 1];
    const from = first ? first.from : 0;
    const to = last ? last.to : 0;
    return { ...stage, from, to, stats: profileStats(profile, from, to) };
  });
}
