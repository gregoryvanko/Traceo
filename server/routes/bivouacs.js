// API des bivouacs (lot 7), réservée aux utilisateurs connectés. Les bivouacs sont créés, déplacés et
// supprimés avec la trace (PUT /api/hikes/:id/track) ; l'écran « Mes bivouacs », les attributs et le
// bivouac isolé arrivent au lot 8.
//
//   GET   /api/bivouacs?bbox=ouest,sud,est,nord   MES bivouacs de la zone visible (couche de l'éditeur ;
//                                                  les miens seulement, admin compris : décision de
//                                                  Gregory, 15/12/2026, A-53) → { bivouacs, truncated }
//   PATCH /api/bivouacs/:id                        renommer { name } : propriétaire ou administrateur
//
// Erreurs : 400 INVALID_BBOX, INVALID_NAME ; 404 BIVOUAC_NOT_FOUND.

import { Router } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Bivouac } from '../models/bivouac.js';

// Au-delà, la réponse est tronquée (truncated: true) : zone trop large, il faut zoomer.
export const BBOX_LIMIT = 500;
export const NAME_MAX_LENGTH = 120;

function readBbox(value) {
  const parts = typeof value === 'string' ? value.split(',').map(Number) : [];
  const [west, south, east, north] = parts;
  const ok = parts.length === 4 && parts.every(Number.isFinite)
    && south >= -90 && north <= 90 && south <= north && west >= -180 && east <= 180 && west <= east;
  if (!ok) throw new ApiError(400, 'INVALID_BBOX', 'bbox attendu : ouest,sud,est,nord');
  return { west, south, east, north };
}

export function bivouacsRouter({ logger }) {
  const router = Router();

  router.get('/', async (req, res) => {
    const { west, south, east, north } = readBbox(req.query.bbox);
    const docs = await Bivouac.find({
      owner: req.user.id,
      lat: { $gte: south, $lte: north },
      lon: { $gte: west, $lte: east },
    }).limit(BBOX_LIMIT + 1);
    res.json({ bivouacs: docs.slice(0, BBOX_LIMIT).map((b) => b.toSummaryJSON()), truncated: docs.length > BBOX_LIMIT });
  });

  router.patch('/:id', async (req, res) => {
    const notFound = new ApiError(404, 'BIVOUAC_NOT_FOUND', 'Bivouac introuvable');
    if (!mongoose.isValidObjectId(req.params.id)) throw notFound;
    const bivouac = await Bivouac.findById(req.params.id);
    if (!bivouac || !bivouac.canEdit(req.user)) throw notFound;
    const name = req.body?.name;
    if (typeof name !== 'string' || name.trim().length > NAME_MAX_LENGTH) {
      throw new ApiError(400, 'INVALID_NAME', `Nom de ${NAME_MAX_LENGTH} caractères au plus`);
    }
    bivouac.name = name.trim();
    await bivouac.save();
    logger.activity(ACTIVITIES.UPDATE, { req, details: { object: 'bivouac', bivouacId: bivouac._id.toString() } });
    res.json({ bivouac: bivouac.toSummaryJSON() });
  });

  return router;
}
