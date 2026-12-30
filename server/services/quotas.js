// Nombre de contenus par compte (audit de sécurité, 30/12/2026) : très au-dessus d'un usage normal, pour
// qu'un seul compte ne remplisse pas la base. L'administrateur n'est pas limité.

import { ApiError } from '../middleware/errors.js';
import { Bivouac } from '../models/bivouac.js';
import { Hike } from '../models/hike.js';
import { Poi } from '../models/poi.js';

export const MAX_HIKES = 1000;
export const MAX_PLACES_PER_DAY = 200; // bivouacs et POI créés en 24 heures
const DAY_MS = 24 * 60 * 60 * 1000;

export async function assertHikeQuota(user, max = MAX_HIKES) {
  if (user.role === 'admin') return;
  if (await Hike.countDocuments({ owner: user.id }) >= max) {
    throw new ApiError(409, 'HIKE_LIMIT_REACHED', `${max} randonnées au plus par compte`);
  }
}

// adding : nombre de points que la demande peut créer.
export async function assertPlaceQuota(user, adding = 1, max = MAX_PLACES_PER_DAY) {
  if (user.role === 'admin' || !adding) return;
  const mine = { creator: user.id, createdAt: { $gt: new Date(Date.now() - DAY_MS) } };
  const [bivouacs, pois] = await Promise.all([Bivouac.countDocuments(mine), Poi.countDocuments(mine)]);
  if (bivouacs + pois + adding > max) {
    throw new ApiError(429, 'PLACE_LIMIT_REACHED', `${max} bivouacs et POI au plus en 24 heures`);
  }
}
