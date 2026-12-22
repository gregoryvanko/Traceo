// Note moyenne, nombre et date des avis (lot B5), recalculés sur le contenu visé après chaque changement.

import { Review } from '../models/review.js';
import { Hike } from '../models/hike.js';
import { Bivouac } from '../models/bivouac.js';

const MODELS = { hike: Hike, bivouac: Bivouac };

async function compute(kind, target) {
  const [row] = await Review.aggregate([
    { $match: { kind, target } },
    { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 }, lastAt: { $max: '$updatedAt' } } },
  ]);
  const stats = row
    ? { average: Math.round(row.average * 10) / 10, count: row.count, lastAt: row.lastAt }
    : { average: null, count: 0, lastAt: null };
  // Un avis n'est pas une modification du contenu : updatedAt ne bouge pas.
  await MODELS[kind].updateOne({ _id: target }, { $set: { reviewStats: stats } }, { timestamps: false });
  return stats;
}

// Un calcul à la fois : deux avis simultanés ne laissent jamais une moyenne périmée.
let queue = Promise.resolve();
export function refreshReviewStats(kind, target) {
  const result = queue.then(() => compute(kind, target));
  queue = result.catch(() => {});
  return result;
}

// Contenus supprimés : leurs avis aussi.
export const deleteReviewsOf = (targets) => Review.deleteMany({ target: { $in: targets } });

// Compte supprimé (T-07) : ses avis disparaissent et les moyennes sont recalculées. Renvoie leur nombre.
export async function deleteReviewsBy(author) {
  const reviews = await Review.find({ author }).select('kind target');
  await Review.deleteMany({ author });
  for (const { kind, target } of reviews) await refreshReviewStats(kind, target);
  return reviews.length;
}
