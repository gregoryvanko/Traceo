// Étapes d'une randonnée (lot 7, A-40 à A-45), sans DOM : partagé par le navigateur et le serveur,
// testé par node:test.
//
// Une coupure d'étape EST un point de passage qui porte un arrêt (décision de Gregory, 15/12/2026) :
// waypoint.stop = 'bivouac' (le point est un bivouac) ou 'end' (fin d'étape sans attribut : refuge,
// gîte, retour au véhicule… A-41) ; null pour un point simple.
//   - Seuls les arrêts des points du MILIEU coupent la randonnée. Un arrêt sur le dernier point dit
//     comment finit la dernière étape ; sur le départ, d'où l'on part (bivouac de la veille).
//   - Une randonnée sans coupure a une seule étape (A-45).
//   - Un SAUT (segment de mode 'gap') coupe aussi la randonnée : la nouvelle étape commence ailleurs
//     que là où finit la précédente (demande de Gregory, 15/12/2026 : la trace n'est pas continue).
//     L'étape finit au point avant le saut et la suivante commence au point après (un arrêt sur ce
//     point ne coupe pas : c'est un départ).
//   - Le nom et la note d'une étape (A-43) sont portés par le point qui la termine (stageName,
//     stageNote) ; ceux de la dernière étape, si le dernier point n'a pas d'arrêt, par finalStage.

import { buildProfile, profileStats } from './track-stats.js';

export const STOPS = Object.freeze(['bivouac', 'end']);

export const isGap = (segment) => segment?.mode === 'gap';

// Un arrêt juste après un saut est au départ d'une étape (comme sur le départ) : il ne coupe pas.
const isCut = (waypoints, segments, i) => i < waypoints.length - 1
  && (isGap(segments[i]) || (i > 0 && Boolean(waypoints[i].stop) && !isGap(segments[i - 1])));

// Indices des points qui terminent chaque étape (le dernier point termine la dernière).
export function stageEnds(waypoints, segments = []) {
  const ends = [];
  waypoints.forEach((_, i) => {
    if (isCut(waypoints, segments ?? [], i)) ends.push(i);
  });
  if (waypoints.length) ends.push(waypoints.length - 1);
  return ends;
}

// Nombre d'étapes : au moins une (A-45).
export function stageCount(waypoints, segments = []) {
  return Math.max(1, stageEnds(waypoints ?? [], segments).length);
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
  const segs = track.segments ?? [];
  if (wps.length < 2) return [];
  let start = 0;
  return stageEnds(wps, segs).map((end, index) => {
    const w = wps[end];
    const stage = { index, startWaypoint: start, endWaypoint: end, stop: w.stop ?? null, bivouac: w.bivouac ?? null, ...stageMeta(track, end) };
    // Après un saut, l'étape suivante part du point d'après.
    start = isGap(segs[end]) ? end + 1 : end;
    return stage;
  });
}

// Étapes avec leurs statistiques (A-44) et la portion du profil qu'elles couvrent (from, to).
export function stagesWithStats(track, profile = buildProfile(track.segments)) {
  return listStages(track).map((stage) => {
    // Étape d'un seul point (entre deux sauts) : sa position dans le profil, distance nulle.
    const first = profile.segmentRanges[stage.startWaypoint];
    const last = profile.segmentRanges[stage.endWaypoint - 1];
    const lone = stage.startWaypoint === stage.endWaypoint;
    const from = lone ? (profile.segmentRanges[stage.startWaypoint - 1]?.to ?? first?.from ?? 0) : (first ? first.from : 0);
    const to = lone ? from : (last ? last.to : 0);
    return { ...stage, from, to, stats: profileStats(profile, from, to) };
  });
}
