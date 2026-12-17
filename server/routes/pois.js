// API des POI (lot 8, A-54) : point d'eau, point de vue, danger. Réservée aux connectés. Un POI est
// indépendant des randonnées et privé en phase A (décisions de Gregory, 15/12/2026) : chacun ne voit
// que les siens ; l'administrateur voit sur la carte ceux de TOUS (décision de Gregory, 17/12/2026),
// mais sa liste ne montre que les siens ; il peut ouvrir et modifier tout POI (ADM-09).
//
//   GET    /api/pois?bbox=ouest,sud,est,nord   POI de la zone visible : les miens, ceux de tous pour
//                                               l'admin → { pois, truncated }
//   GET    /api/pois                            tous MES POI (liste « Mes bivouacs ») → { pois, truncated }
//   GET    /api/pois/:id                        fiche → { poi }
//   POST   /api/pois                            { type, lat, lon, name?, remarks? } → 201 { poi }
//   PATCH  /api/pois/:id                        { type?, name?, remarks?, lat?, lon? } → { poi }
//   DELETE /api/pois/:id                        → 204 (ses photos sont supprimées avec lui)
//   …/:id/photos…                               photos (lot 9) : voir routes/photos.js
// L'altitude est demandée à BRouter à la création et à chaque déplacement, comme pour un bivouac.
// Erreurs : 400 INVALID_BBOX, INVALID_POSITION, INVALID_POI_TYPE, INVALID_NAME, INVALID_TEXT ;
//           404 POI_NOT_FOUND.

import { Router } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Poi, POI_TYPES, POI_NAME_MAX_LENGTH, POI_REMARKS_MAX_LENGTH } from '../models/poi.js';
import { deletePhotosOf, photosOf } from '../models/photo.js';
import { mountPhotoRoutes } from './photos.js';
import { BBOX_LIMIT, LIST_LIMIT, readBbox, bboxFilter, readPosition, readText, readElevation } from './place-fields.js';

function readType(value) {
  if (!POI_TYPES.includes(value)) throw new ApiError(400, 'INVALID_POI_TYPE', `type attendu : ${POI_TYPES.join(', ')}`);
  return value;
}

// Renvoie true si la position a changé.
function applyBody(doc, body) {
  if (body.type !== undefined) doc.type = readType(body.type);
  if (body.name !== undefined) doc.name = readText(body.name, POI_NAME_MAX_LENGTH, 'INVALID_NAME', 'nom');
  if (body.remarks !== undefined) doc.remarks = readText(body.remarks, POI_REMARKS_MAX_LENGTH, 'INVALID_TEXT', 'remarques');
  if (body.elevation !== undefined) doc.elevation = readElevation(body.elevation);
  if (body.lat === undefined && body.lon === undefined) return false;
  const { lat, lon } = readPosition(body);
  if (lat === doc.lat && lon === doc.lon) return false;
  doc.lat = lat;
  doc.lon = lon;
  return true;
}

// maxPhotos : MAX_PHOTOS (lot 9).
export function poisRouter({ logger, elevationOf = async () => null, maxPhotos = 3 }) {
  // Fiche : avec la liste de ses photos (lot 9), sans les images.
  const fullJSON = async (doc) => ({ ...doc.toFullJSON(), photos: await photosOf(doc._id), photoLimit: maxPhotos });
  const router = Router();
  const notFound = () => new ApiError(404, 'POI_NOT_FOUND', 'POI introuvable');
  const activity = (req, action, doc, extra = {}) =>
    logger.activity(action, { req, details: { object: 'poi', poiId: doc._id.toString(), ...extra } });

  async function load(req) {
    if (!mongoose.isValidObjectId(req.params.id)) throw notFound();
    const doc = await Poi.findById(req.params.id);
    if (!doc || !doc.canEdit(req.user)) throw notFound();
    return doc;
  }

  router.get('/', async (req, res) => {
    const bbox = req.query.bbox !== undefined;
    // Carte : l'admin voit ceux de tous ; la liste reste « les miens » pour tous.
    const filter = bbox && req.user.role === 'admin' ? {} : { owner: req.user.id };
    if (bbox) Object.assign(filter, bboxFilter(readBbox(req.query.bbox)));
    const limit = bbox ? BBOX_LIMIT : LIST_LIMIT;
    const docs = await Poi.find(filter).sort({ updatedAt: -1 }).limit(limit + 1);
    res.json({
      pois: docs.slice(0, limit).map((p) => (bbox ? p.toSummaryJSON() : { ...p.toSummaryJSON(), updatedAt: p.updatedAt })),
      truncated: docs.length > limit,
    });
  });

  router.get('/:id', async (req, res) => {
    res.json({ poi: await fullJSON(await load(req)) });
  });

  router.post('/', async (req, res) => {
    const body = req.body ?? {};
    const position = readPosition(body);
    const doc = new Poi({ owner: req.user.id, type: readType(body.type), ...position });
    applyBody(doc, body);
    doc.elevation = await elevationOf(position, req);
    await doc.save();
    activity(req, ACTIVITIES.CREATE, doc);
    res.status(201).json({ poi: await fullJSON(doc) });
  });

  router.patch('/:id', async (req, res) => {
    const doc = await load(req);
    const moved = applyBody(doc, req.body ?? {});
    if (moved) doc.elevation = await elevationOf({ lat: doc.lat, lon: doc.lon }, req);
    await doc.save();
    activity(req, ACTIVITIES.UPDATE, doc, moved ? { moved: true } : {});
    res.json({ poi: await fullJSON(doc) });
  });

  router.delete('/:id', async (req, res) => {
    const doc = await load(req);
    await deletePhotosOf(doc._id); // les photos suivent leur contenu (lot 9)
    await doc.deleteOne();
    activity(req, ACTIVITIES.DELETE, doc);
    res.status(204).end();
  });

  mountPhotoRoutes(router, { kind: 'poi', load, logger, maxPhotos });

  return router;
}
