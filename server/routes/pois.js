// API des POI (lot 8, A-54) : point d'eau, point de vue, danger. Réservée aux connectés. Un POI est
// indépendant des randonnées et privé en phase A (décisions de Gregory, 15/12/2026) : chacun ne voit
// que les siens, administrateur compris ; l'administrateur peut ouvrir et modifier tout POI par son
// identifiant (ADM-09).
//
//   GET    /api/pois?bbox=ouest,sud,est,nord   MES POI de la zone visible → { pois, truncated }
//   GET    /api/pois                            tous MES POI (liste « Mes bivouacs ») → { pois, truncated }
//   GET    /api/pois/:id                        fiche → { poi }
//   POST   /api/pois                            { type, lat, lon, name?, remarks? } → 201 { poi }
//   PATCH  /api/pois/:id                        { type?, name?, remarks?, lat?, lon? } → { poi }
//   DELETE /api/pois/:id                        → 204
// L'altitude est demandée à BRouter à la création et à chaque déplacement, comme pour un bivouac.
// Erreurs : 400 INVALID_BBOX, INVALID_POSITION, INVALID_POI_TYPE, INVALID_NAME, INVALID_TEXT ;
//           404 POI_NOT_FOUND.

import { Router } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Poi, POI_TYPES, POI_NAME_MAX_LENGTH, POI_REMARKS_MAX_LENGTH } from '../models/poi.js';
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

export function poisRouter({ logger, elevationOf = async () => null }) {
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
    const filter = { owner: req.user.id };
    const bbox = req.query.bbox !== undefined;
    if (bbox) Object.assign(filter, bboxFilter(readBbox(req.query.bbox)));
    const limit = bbox ? BBOX_LIMIT : LIST_LIMIT;
    const docs = await Poi.find(filter).sort({ updatedAt: -1 }).limit(limit + 1);
    res.json({
      pois: docs.slice(0, limit).map((p) => (bbox ? p.toSummaryJSON() : { ...p.toSummaryJSON(), updatedAt: p.updatedAt })),
      truncated: docs.length > limit,
    });
  });

  router.get('/:id', async (req, res) => {
    res.json({ poi: (await load(req)).toFullJSON() });
  });

  router.post('/', async (req, res) => {
    const body = req.body ?? {};
    const position = readPosition(body);
    const doc = new Poi({ owner: req.user.id, type: readType(body.type), ...position });
    applyBody(doc, body);
    doc.elevation = await elevationOf(position, req);
    await doc.save();
    activity(req, ACTIVITIES.CREATE, doc);
    res.status(201).json({ poi: doc.toFullJSON() });
  });

  router.patch('/:id', async (req, res) => {
    const doc = await load(req);
    const moved = applyBody(doc, req.body ?? {});
    if (moved) doc.elevation = await elevationOf({ lat: doc.lat, lon: doc.lon }, req);
    await doc.save();
    activity(req, ACTIVITIES.UPDATE, doc, moved ? { moved: true } : {});
    res.json({ poi: doc.toFullJSON() });
  });

  router.delete('/:id', async (req, res) => {
    const doc = await load(req);
    await doc.deleteOne();
    activity(req, ACTIVITIES.DELETE, doc);
    res.status(204).end();
  });

  return router;
}
