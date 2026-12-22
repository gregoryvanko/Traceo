// Favoris (B-41), mêmes routes pour une randonnée, un bivouac et un POI :
//   PUT    …/:id/favorite   ajouter à mes favoris → { favorite: true } ; sans effet s'il y est déjà
//   DELETE …/:id/favorite   retirer → 204, même s'il n'y est pas ou n'est plus visible
// Erreurs : 400 FAVORITE_NOT_ALLOWED (le mien, une randonnée privée, un point de moins de 24 h).
// Liste : GET /api/account/favorites.

import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Favorite } from '../models/favorite.js';

// Point que l'utilisateur peut mettre en favori : communautaire et créé par un autre.
export const canFavoritePlace = (doc, user) => doc.isCommunity && doc.creator?.toString() !== user.id;

// load(req) : contenu que l'utilisateur peut lire, sinon 404 ; allowed(doc, user) ; activity(req, action, doc).
export function mountFavoriteRoutes(router, { kind, load, allowed, notFound, activity }) {
  router.put('/:id/favorite', async (req, res) => {
    const doc = await load(req);
    if (!allowed(doc, req.user)) {
      throw new ApiError(400, 'FAVORITE_NOT_ALLOWED', 'Seul un contenu public ou communautaire d\'un autre peut être un favori');
    }
    const key = { user: req.user.id, target: doc._id };
    const result = await Favorite.updateOne(key, { $setOnInsert: { ...key, kind } }, { upsert: true });
    if (result.upsertedCount) activity(req, ACTIVITIES.FAVORITE, doc);
    res.json({ favorite: true });
  });

  router.delete('/:id/favorite', async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw notFound();
    const target = new mongoose.Types.ObjectId(req.params.id);
    const { deletedCount } = await Favorite.deleteOne({ user: req.user.id, kind, target });
    if (deletedCount) activity(req, ACTIVITIES.UNFAVORITE, { _id: target });
    res.status(204).end();
  });
}
