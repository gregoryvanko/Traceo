// Répercute sur les randonnées ce qui arrive à un bivouac partagé (lots 7 et 8).
//
//   - moveInHikes : un bivouac déplacé (par sa fiche, ou par le point d'une de ses randonnées) l'est
//     pour TOUTES les randonnées qui l'utilisent (décision de Gregory, 15/12/2026). Dans chacune, le
//     point suit, et ses deux segments voisins redeviennent une ligne droite : « à calculer » pour un
//     segment sur les sentiers (l'éditeur le recalcule à l'ouverture, comme après une coupure de
//     BRouter), définitive pour un segment libre. Même règle que track-model.js (movePoint).
//   - detachFromHikes : un bivouac supprimé (sa fiche, ou une demande acceptée) alors qu'une randonnée l'utilise
//     encore → son point devient une fin d'étape sans bivouac ; le découpage en étapes, leur nom et
//     leur note restent (décision de Gregory, 15/12/2026).
// Les statistiques des randonnées touchées sont recalculées.

import { Hike } from '../models/hike.js';
import { trackStats } from '../models/track.js';
import { stageCount } from '../../public/js/stages.js';

const sameId = (a, b) => a && b && a.toString() === b.toString();

function straightSegment(segment, from, to) {
  const coordinates = [[from.lon, from.lat], [to.lon, to.lat]];
  if (segment.mode === 'free' || segment.mode === 'jump') return { mode: segment.mode, status: 'computed', coordinates };
  return { mode: 'routed', status: 'pending', coordinates };
}

function refreshStats(hike) {
  hike.stats = { ...trackStats(hike.segments), stageCount: stageCount(hike.waypoints) };
}

// Renvoie le nombre de randonnées modifiées.
export async function moveInHikes(bivouacId, { lat, lon }, { exceptHikeId = null } = {}) {
  const filter = { bivouacs: bivouacId };
  if (exceptHikeId) filter._id = { $ne: exceptHikeId };
  const hikes = await Hike.find(filter);
  let changed = 0;
  for (const hike of hikes) {
    const waypoints = hike.waypoints.map((w) => w.toObject());
    const segments = hike.segments.map((s) => s.toObject());
    let touched = false;
    waypoints.forEach((w, i) => {
      if (w.stop !== 'bivouac' || !sameId(w.bivouac, bivouacId) || (w.lat === lat && w.lon === lon)) return;
      w.lat = lat;
      w.lon = lon;
      touched = true;
      if (i > 0) segments[i - 1] = straightSegment(segments[i - 1], waypoints[i - 1], w);
      if (i < segments.length) segments[i] = straightSegment(segments[i], w, waypoints[i + 1]);
    });
    if (!touched) continue;
    hike.waypoints = waypoints;
    hike.segments = segments;
    refreshStats(hike);
    await hike.save();
    changed += 1;
  }
  return changed;
}

// Renvoie les randonnées modifiées [{ id, title }].
export async function detachFromHikes(bivouacId) {
  const hikes = await Hike.find({ bivouacs: bivouacId });
  for (const hike of hikes) {
    for (const w of hike.waypoints) {
      if (w.stop === 'bivouac' && sameId(w.bivouac, bivouacId)) {
        w.stop = 'end';
        w.bivouac = null;
      }
    }
    hike.bivouacs = hike.bivouacs.filter((id) => !sameId(id, bivouacId));
    refreshStats(hike);
    await hike.save();
  }
  return hikes.map((h) => ({ id: h._id.toString(), title: h.title }));
}

// Randonnées qui utilisent chaque bivouac, pour la fiche : Map(id → [{ id, title }]). user : seules
// les randonnées qu'il voit (les siennes, toutes pour l'admin) : un bivouac communautaire ne révèle
// pas les randonnées privées des autres (choix de Claude, à valider). Sans user : toutes.
export async function hikesUsing(bivouacIds, user = null) {
  if (!bivouacIds.length) return new Map();
  const filter = { bivouacs: { $in: bivouacIds } };
  if (user && user.role !== 'admin') filter.owner = user.id;
  const hikes = await Hike.find(filter).select('title bivouacs').sort({ title: 1 });
  const map = new Map();
  for (const h of hikes) {
    for (const id of h.bivouacs) {
      const key = id.toString();
      if (!map.has(key)) map.set(key, []);
      map.get(key).push({ id: h._id.toString(), title: h.title });
    }
  }
  return map;
}
