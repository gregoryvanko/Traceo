// Filtres d'une randonnée par étapes, distance et D+ (B-11), communs à la recherche (search.js) et aux
// randonnées de la zone visible (hikes.js) : stages, distance, ascent = <min>,<max>, bornes comprises,
// chacune facultative (« 2,4 », « 2, », « ,4 ») ; distance et ascent en mètres.
// Erreur : 400 INVALID_FILTER.

import { ApiError } from '../middleware/errors.js';

const FIELDS = Object.freeze({ stages: 'stats.stageCount', distance: 'stats.distance', ascent: 'stats.ascent' });

const invalid = (message) => new ApiError(400, 'INVALID_FILTER', message);

function readRange(value, name) {
  const match = typeof value === 'string' && /^(\d{1,9}(?:\.\d+)?)?,(\d{1,9}(?:\.\d+)?)?$/.exec(value);
  if (!match) throw invalid(`${name} attendu : min,max`);
  const [min, max] = [match[1], match[2]].map((v) => (v === undefined ? null : Number(v)));
  if (min !== null && max !== null && min > max) throw invalid(`${name} : le minimum dépasse le maximum`);
  if (min === null && max === null) return null;
  return { ...(min === null ? {} : { $gte: min }), ...(max === null ? {} : { $lte: max }) };
}

// Paramètres de la requête → filtre MongoDB.
export function readHikeRanges(query) {
  const filter = {};
  for (const [name, field] of Object.entries(FIELDS)) {
    const range = query[name] === undefined ? null : readRange(query[name], name);
    if (range) filter[field] = range;
  }
  return filter;
}
