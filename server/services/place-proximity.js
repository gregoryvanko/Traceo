// Règle des doublons (décisions de Gregory, 18/12/2026) : un bivouac ou un POI ne peut pas être créé
// (ou déplacé) à moins de PLACE_MIN_DISTANCE_M d'un autre point du MÊME TYPE. Hors édition, c'est
// refusé (409 PLACE_TOO_CLOSE) ; en traçant une randonnée ou à l'import GPX, le bivouac existant est
// utilisé d'office, sans question.
// Les points comparés sont ceux que l'utilisateur voit : tous les points communautaires et ses
// propres bivouacs privés, jamais les bivouacs privés des autres (choix de Claude, à valider) ; même
// règle pour l'administrateur.

import { Bivouac } from '../models/bivouac.js';
import { Poi } from '../models/poi.js';
import { haversine } from '../../public/js/track-stats.js';
import { ApiError } from '../middleware/errors.js';

export const PLACE_MIN_DISTANCE_M = 50;

function boxAround({ lat, lon }, meters) {
  const dLat = meters / 111320;
  const dLon = meters / (111320 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  return { lat: { $gte: lat - dLat, $lte: lat + dLat }, lon: { $gte: lon - dLon, $lte: lon + dLon } };
}

function nearest(docs, point, meters) {
  let best = null;
  let bestDist = meters;
  for (const doc of docs) {
    const d = haversine([doc.lon, doc.lat], [point.lon, point.lat]);
    if (d <= bestDist) {
      best = doc;
      bestDist = d;
    }
  }
  return best;
}

// Point du même type le plus proche à moins de PLACE_MIN_DISTANCE_M, ou null.
//   kind : 'bivouac' ou un type de POI ; exceptId : le point lui-même (déplacement).
export async function findNearPlace(kind, point, user, { exceptId = null, meters = PLACE_MIN_DISTANCE_M } = {}) {
  const filter = boxAround(point, meters);
  if (exceptId) filter._id = { $ne: exceptId };
  let docs;
  if (kind === 'bivouac') {
    filter.$or = [{ communityAt: { $ne: null } }, { creator: user.id }];
    docs = await Bivouac.find(filter);
  } else {
    filter.type = kind;
    docs = await Poi.find(filter);
  }
  return nearest(docs, point, meters);
}

export function tooCloseError(doc) {
  const kind = doc.type ?? 'bivouac';
  return new ApiError(409, 'PLACE_TOO_CLOSE', `Un point du même type existe déjà à moins de ${PLACE_MIN_DISTANCE_M} m`, {
    near: { id: doc._id.toString(), kind, name: doc.name, lat: doc.lat, lon: doc.lon },
  });
}

// Refuse si un point du même type est trop proche.
export async function assertNotTooClose(kind, point, user, options) {
  const near = await findNearPlace(kind, point, user, options);
  if (near) throw tooCloseError(near);
}
