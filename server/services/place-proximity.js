// Règle des doublons (décisions de Gregory, 18/12/2026) : un bivouac ou un POI ne peut pas être créé
// (ou déplacé) à moins de PLACE_MIN_DISTANCE_M d'un autre point du MÊME TYPE. Hors édition, c'est
// refusé (409 PLACE_TOO_CLOSE) ; en traçant une randonnée ou à l'import GPX, le bivouac existant est
// utilisé d'office, sans question.
// TOUS les points sont comparés, y compris ceux encore cachés des autres (dans leurs 24 h) : le refus
// ne dit alors rien du point (ni nom, ni position), seulement qu'un point est en cours de création
// (décision de Gregory, 18/12/2026, N6). En traçant et à l'import, un point caché proche est repris
// quand même (N7).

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
export async function findNearPlace(kind, point, _user, { exceptId = null, meters = PLACE_MIN_DISTANCE_M } = {}) {
  const filter = boxAround(point, meters);
  if (exceptId) filter._id = { $ne: exceptId };
  let docs;
  if (kind === 'bivouac') {
    docs = await Bivouac.find(filter);
  } else {
    filter.type = kind;
    docs = await Poi.find(filter);
  }
  return nearest(docs, point, meters);
}

// user : qui reçoit le refus ; un point qu'il ne voit pas reste anonyme (hidden: true, sans near).
export function tooCloseError(doc, user) {
  const kind = doc.type ?? 'bivouac';
  if (user && !doc.canView(user)) {
    return new ApiError(409, 'PLACE_TOO_CLOSE', `Un point du même type est en cours de création à moins de ${PLACE_MIN_DISTANCE_M} m`, { hidden: true });
  }
  return new ApiError(409, 'PLACE_TOO_CLOSE', `Un point du même type existe déjà à moins de ${PLACE_MIN_DISTANCE_M} m`, {
    near: { id: doc._id.toString(), kind, name: doc.name, lat: doc.lat, lon: doc.lon },
  });
}

// Refuse si un point du même type est trop proche.
export async function assertNotTooClose(kind, point, user, options) {
  const near = await findNearPlace(kind, point, user, options);
  if (near) throw tooCloseError(near, user);
}
