// API des POI (lot 8, A-54) : point d'eau, point de vue, danger. Sans compte (lot B7) :
// lecture seule (GET : zone, fiche, photos) des POI communautaires. Un POI est
// indépendant des randonnées. Son NOM est OBLIGATOIRE ; mêmes règles que les bivouacs (décisions de
// Gregory, 18/12/2026, models/place-rights.js) : 24 h visible de son créateur seul, puis
// communautaire ; toute modification, tout déplacement, toute suppression se demande alors à
// l'administrateur.
//
//   GET    /api/pois?bbox=ouest,sud,est,nord   POI de la zone visible (carte et liste) → { pois, truncated },
//                                               creator { id, login }
//   GET    /api/pois/:id                        fiche → { poi } (voir place-sheet.js)
//   POST   /api/pois                            { type, lat, lon, name, remarks? } → 201 { poi } ;
//                                               { …, clientId } : envoi rejoué sans doublon
//                                               (services/client-id.js) → 200 { poi, known: true }
//   PATCH  /api/pois/:id                        { type?, name?, remarks?, elevation?, lat?, lon? } → { poi }
//                                               (canEdit)
//   DELETE /api/pois/:id                        → 204 (canDelete ; ses photos sont supprimées avec lui)
//   …/:id/favorite                                favoris (B-41) : voir routes/favorites.js
//   …/:id/photos…                               photos (lot 9) : voir routes/photos.js
//   …/:id/requests…                             demandes à l'admin : voir routes/place-requests.js
// L'altitude est demandée à BRouter à la création et à chaque déplacement, comme pour un bivouac.
// Un point de même type à moins de 50 m : 409 PLACE_TOO_CLOSE (création, déplacement, changement de type).
// Erreurs : 400 INVALID_BBOX, INVALID_POSITION, INVALID_POI_TYPE, NAME_REQUIRED, INVALID_NAME,
//           INVALID_TEXT, INVALID_CLIENT_ID ; 403 PLACE_LOCKED ; 404 POI_NOT_FOUND ; 409 PLACE_TOO_CLOSE.

import { Router } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Poi, POI_TYPES, POI_NAME_MAX_LENGTH, POI_REMARKS_MAX_LENGTH } from '../models/poi.js';
import { visibleFilter } from '../models/place-rights.js';
import { assertNotTooClose } from '../services/place-proximity.js';
import { createOnce, readClientId } from '../services/client-id.js';
import { assertPlaceQuota } from '../services/quotas.js';
import { movePlace, deletePlace, loginsOf } from '../services/place-actions.js';
import { mountPhotoRoutes } from './photos.js';
import { mountFavoriteRoutes, canFavoritePlace } from './favorites.js';
import { mountRequestRoutes } from './place-requests.js';
import { placeSheet } from './place-sheet.js';
import { BBOX_LIMIT, readBbox, bboxFilter, readPosition, readText, readElevation, placeLocked } from './place-fields.js';

function readType(value) {
  if (!POI_TYPES.includes(value)) throw new ApiError(400, 'INVALID_POI_TYPE', `type attendu : ${POI_TYPES.join(', ')}`);
  return value;
}

// Nom obligatoire (décision de Gregory, 18/12/2026).
function readName(value) {
  const name = readText(value, POI_NAME_MAX_LENGTH, 'INVALID_NAME', 'nom');
  if (!name) throw new ApiError(400, 'NAME_REQUIRED', 'Nom obligatoire');
  return name;
}

// Champs de la fiche (sans la position), aussi appliqués par une demande de modification acceptée.
export const POI_SHEET_FIELDS = Object.freeze(['type', 'name', 'remarks', 'elevation']);
export function applyPoiSheet(doc, body) {
  if (body.type !== undefined) doc.type = readType(body.type);
  if (body.name !== undefined || !doc.name) doc.name = readName(body.name);
  if (body.remarks !== undefined) doc.remarks = readText(body.remarks, POI_REMARKS_MAX_LENGTH, 'INVALID_TEXT', 'remarques');
  if (body.elevation !== undefined) doc.elevation = readElevation(body.elevation);
}

// Modifie la fiche ; renvoie la nouvelle position demandée, ou null.
function applyBody(doc, body) {
  applyPoiSheet(doc, body);
  if (body.lat === undefined && body.lon === undefined) return null;
  const { lat, lon } = readPosition(body);
  if (lat === doc.lat && lon === doc.lon) return null;
  return { lat, lon };
}

// maxPhotos : MAX_PHOTOS (lot 9).
export function poisRouter({ logger, elevationOf = async () => null, maxPhotos = 3 }) {
  const fullJSON = (doc, user) => placeSheet(doc, user, { maxPhotos });
  const router = Router();
  const notFound = () => new ApiError(404, 'POI_NOT_FOUND', 'POI introuvable');
  const activity = (req, action, doc, extra = {}) =>
    logger.activity(action, { req, details: { object: 'poi', poiId: doc._id.toString(), ...extra } });

  async function load(req) {
    if (!mongoose.isValidObjectId(req.params.id)) throw notFound();
    const doc = await Poi.findById(req.params.id);
    if (!doc || !doc.canView(req.user)) throw notFound();
    return doc;
  }

  router.get('/', async (req, res) => {
    const filter = { ...bboxFilter(readBbox(req.query.bbox)), ...visibleFilter(req.user) };
    const docs = await Poi.find(filter).sort({ updatedAt: -1 }).limit(BBOX_LIMIT + 1);
    const logins = await loginsOf(docs.map((p) => p.creator));
    res.json({
      pois: docs.slice(0, BBOX_LIMIT).map((p) => ({ ...p.toSummaryJSON(), creator: p.creatorJSON(logins), updatedAt: p.updatedAt })),
      truncated: docs.length > BBOX_LIMIT,
    });
  });

  router.get('/:id', async (req, res) => {
    res.json({ poi: await fullJSON(await load(req), req.user) });
  });

  router.post('/', async (req, res) => {
    const body = req.body ?? {};
    const position = readPosition(body);
    const clientId = readClientId(body.clientId);
    const doc = new Poi({ creator: req.user.id, clientId, type: readType(body.type), ...position });
    applyBody(doc, body);
    const saved = await createOnce(Poi, { creator: req.user.id, clientId }, async () => {
      await assertPlaceQuota(req.user);
      await assertNotTooClose(doc.type, position, req.user);
      doc.elevation = body.elevation === undefined ? await elevationOf(position, req) : doc.elevation;
      return doc.save();
    });
    if (saved.known) return res.json({ poi: await fullJSON(saved.doc, req.user), known: true });
    activity(req, ACTIVITIES.CREATE, doc);
    return res.status(201).json({ poi: await fullJSON(doc, req.user) });
  });

  router.patch('/:id', async (req, res) => {
    const doc = await load(req);
    // Après 24 h, toute modification se demande à l'administrateur (N2).
    if (!doc.canActDirectly(req.user)) throw placeLocked();
    const previousType = doc.type;
    const position = applyBody(doc, req.body ?? {});
    if (position || doc.type !== previousType) {
      await assertNotTooClose(doc.type, position ?? doc, req.user, { exceptId: doc._id });
    }
    if (position) await movePlace('poi', doc, position, { elevationOf, req });
    else await doc.save();
    activity(req, ACTIVITIES.UPDATE, doc, position ? { moved: true } : {});
    res.json({ poi: await fullJSON(doc, req.user) });
  });

  router.delete('/:id', async (req, res) => {
    const doc = await load(req);
    if (!doc.canActDirectly(req.user)) throw placeLocked();
    await deletePlace('poi', doc);
    activity(req, ACTIVITIES.DELETE, doc);
    res.status(204).end();
  });

  mountPhotoRoutes(router, { kind: 'poi', load, logger, maxPhotos });
  mountFavoriteRoutes(router, { kind: 'poi', load, allowed: canFavoritePlace, notFound, activity });
  mountRequestRoutes(router, { kind: 'poi', load, logger, applySheet: applyPoiSheet, sheetFields: POI_SHEET_FIELDS });

  return router;
}
