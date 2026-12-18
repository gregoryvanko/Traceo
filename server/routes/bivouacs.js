// API des bivouacs (lots 7 et 8), réservée aux utilisateurs connectés. Un bivouac est indépendant des
// randonnées : il est créé en convertissant un point de la trace (PUT /api/hikes/:id/track, lot 7),
// à l'import GPX, ou seul, par le menu (bivouac isolé, A-57).
// Bivouacs COMMUNAUTAIRES (décisions de Gregory, 18/12/2026, règles dans models/place-rights.js) :
// sans nom, il est privé (son créateur seul, et l'admin) ; nommé, il appartient à la communauté,
// définitivement. Tout connecté modifie la fiche d'un bivouac communautaire ; le déplacer ou le
// supprimer est une demande à l'administrateur (sauf créateur pendant 24 h, et l'admin).
//
//   GET    /api/bivouacs?bbox=ouest,sud,est,nord  bivouacs de la zone visible (carte et liste) :
//                                                  communautaires et mes privés ; tous pour l'admin
//                                                  → { bivouacs, truncated }
//   GET    /api/bivouacs/:id                       fiche → { bivouac } (voir place-sheet.js), avec
//                                                  hikes : MES randonnées qui l'utilisent (toutes
//                                                  pour l'admin)
//   POST   /api/bivouacs                           bivouac isolé { lat, lon, name?, description?,
//                                                  attributes?, remarks? } → 201 { bivouac }
//   PATCH  /api/bivouacs/:id                       modifier les mêmes champs ; lat + lon le déplacent,
//                                                  pour toutes ses randonnées (canMove) → { bivouac }
//   DELETE /api/bivouacs/:id                       supprimer (canDelete) → { detached: [{ id, title }] } :
//                                                  dans chaque randonnée qui l'utilisait, son point
//                                                  devient une fin d'étape sans bivouac (décision de
//                                                  Gregory, 15/12/2026) ; ses photos sont supprimées
//   …/:id/photos…                                  photos (lot 9) : voir routes/photos.js
//   …/:id/requests…                                demandes à l'admin : voir routes/place-requests.js
// L'altitude est demandée à BRouter à la création et à chaque déplacement (A-51).
// Un bivouac invisible pour l'utilisateur répond 404 BIVOUAC_NOT_FOUND, comme un bivouac inexistant.
// Erreurs : 400 INVALID_BBOX, INVALID_POSITION, INVALID_NAME, NAME_REQUIRED, INVALID_TEXT,
//           INVALID_ATTRIBUTES ; 403 PLACE_LOCKED ; 404 BIVOUAC_NOT_FOUND ; 409 PLACE_TOO_CLOSE.

import { Router } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Bivouac, TRISTATE, BIVOUAC_NAME_MAX_LENGTH, BIVOUAC_TEXT_MAX_LENGTH, TENT_CAPACITY_MAX } from '../models/bivouac.js';
import { Hike } from '../models/hike.js';
import { visibleFilter } from '../models/place-rights.js';
import { hikesUsing } from '../services/bivouac-hikes.js';
import { assertNotTooClose } from '../services/place-proximity.js';
import { movePlace, deletePlace } from '../services/place-actions.js';
import { mountPhotoRoutes } from './photos.js';
import { mountRequestRoutes } from './place-requests.js';
import { placeSheet } from './place-sheet.js';
import { BBOX_LIMIT, readBbox, bboxFilter, readPosition, readText, readElevation, placeLocked } from './place-fields.js';

export { BBOX_LIMIT };
export const NAME_MAX_LENGTH = BIVOUAC_NAME_MAX_LENGTH;

function readName(value) {
  return readText(value, BIVOUAC_NAME_MAX_LENGTH, 'INVALID_NAME', 'nom');
}

// Attributs (A-51) : eau, abri, terrain plat en oui / non / inconnu ; capacité en tentes, entier ou
// null. Seuls les attributs présents sont modifiés.
function readAttributes(value, current = {}) {
  if (value === undefined) return current;
  const invalid = () => new ApiError(400, 'INVALID_ATTRIBUTES', 'attributs invalides');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const out = { ...current };
  for (const key of ['water', 'shelter', 'flat']) {
    if (value[key] === undefined) continue;
    if (!TRISTATE.includes(value[key])) throw invalid();
    out[key] = value[key];
  }
  if (value.tentCapacity !== undefined) {
    const n = value.tentCapacity;
    if (n !== null && !(Number.isInteger(n) && n >= 0 && n <= TENT_CAPACITY_MAX)) throw invalid();
    out.tentCapacity = n;
  }
  return out;
}

function plainAttributes(doc) {
  const a = doc.attributes ?? {};
  return { water: a.water ?? 'unknown', shelter: a.shelter ?? 'unknown', flat: a.flat ?? 'unknown', tentCapacity: a.tentCapacity ?? null };
}

// Modifie la fiche selon le corps (création ou PATCH). Renvoie la nouvelle position demandée, ou null
// si elle ne change pas : le déplacement est fait à part (droits, règle des 50 m, altitude).
// Un bivouac communautaire garde un nom, définitivement, sauf pour l'administrateur ; il reste alors
// communautaire (décision de Gregory, 18/12/2026, Q1bis).
function applyBody(doc, body, user) {
  if (body.name !== undefined) {
    const name = readName(body.name);
    if (!name && doc.communityAt && user?.role !== 'admin') throw new ApiError(400, 'NAME_REQUIRED', 'Un bivouac communautaire garde son nom');
    doc.name = name;
  }
  if (body.description !== undefined) doc.description = readText(body.description, BIVOUAC_TEXT_MAX_LENGTH, 'INVALID_TEXT', 'description');
  if (body.remarks !== undefined) doc.remarks = readText(body.remarks, BIVOUAC_TEXT_MAX_LENGTH, 'INVALID_TEXT', 'remarques');
  if (body.attributes !== undefined) doc.attributes = readAttributes(body.attributes, plainAttributes(doc));
  if (body.elevation !== undefined) doc.elevation = readElevation(body.elevation);
  if (body.lat === undefined && body.lon === undefined) return null;
  const { lat, lon } = readPosition(body);
  if (lat === doc.lat && lon === doc.lon) return null;
  return { lat, lon };
}

// elevationOf(point, req) : altitude BRouter (services/elevation.js), null si inconnue.
// maxPhotos : MAX_PHOTOS (lot 9).
export function bivouacsRouter({ logger, elevationOf = async () => null, maxPhotos = 3 }) {
  const router = Router();
  const notFound = () => new ApiError(404, 'BIVOUAC_NOT_FOUND', 'Bivouac introuvable');
  const activity = (req, action, doc, extra = {}) =>
    logger.activity(action, { req, details: { object: 'bivouac', bivouacId: doc._id.toString(), ...extra } });

  // Bivouac que l'utilisateur voit (communautaire, ou son bivouac privé), sinon 404.
  async function load(req) {
    if (!mongoose.isValidObjectId(req.params.id)) throw notFound();
    const doc = await Bivouac.findById(req.params.id);
    if (!doc || !doc.canView(req.user)) throw notFound();
    return doc;
  }

  // hikes : MES randonnées qui l'utilisent ; otherHikes : NOMBRE de celles des autres, sans leurs
  // titres (décision de Gregory, 18/12/2026, choix 10 de la PR 64).
  async function fullJSON(doc, user) {
    const [usage, total] = await Promise.all([hikesUsing([doc._id], user), Hike.countDocuments({ bivouacs: doc._id })]);
    const hikes = usage.get(doc._id.toString()) ?? [];
    return placeSheet(doc, user, { maxPhotos, extra: { hikes, otherHikes: Math.max(0, total - hikes.length) } });
  }

  // Nom donné à un bivouac privé : il devient communautaire, sauf si un autre est à moins de 50 m.
  async function checkNaming(doc, wasCommunity, user) {
    if (!wasCommunity && doc.name) await assertNotTooClose('bivouac', doc, user, { exceptId: doc._id });
  }

  // Zone visible (carte et liste, décision de Gregory, 18/12/2026).
  router.get('/', async (req, res) => {
    const filter = { ...bboxFilter(readBbox(req.query.bbox)), ...visibleFilter(req.user) };
    const docs = await Bivouac.find(filter).sort({ updatedAt: -1 }).limit(BBOX_LIMIT + 1);
    res.json({
      bivouacs: docs.slice(0, BBOX_LIMIT).map((b) => ({ ...b.toSummaryJSON(), updatedAt: b.updatedAt })),
      truncated: docs.length > BBOX_LIMIT,
    });
  });

  router.get('/:id', async (req, res) => {
    res.json({ bivouac: await fullJSON(await load(req), req.user) });
  });

  // Créé à « Enregistrer » de la fiche (décision de Gregory, 18/12/2026) : la fiche arrive complète.
  router.post('/', async (req, res) => {
    const body = req.body ?? {};
    const position = readPosition(body);
    const doc = new Bivouac({ creator: req.user.id, origin: 'list', ...position });
    applyBody(doc, body, req.user);
    await assertNotTooClose('bivouac', position, req.user);
    doc.elevation = body.elevation === undefined ? await elevationOf(position, req) : doc.elevation;
    await doc.save();
    activity(req, ACTIVITIES.CREATE, doc, { community: doc.isCommunity });
    res.status(201).json({ bivouac: await fullJSON(doc, req.user) });
  });

  router.patch('/:id', async (req, res) => {
    const doc = await load(req);
    const wasCommunity = doc.isCommunity;
    const position = applyBody(doc, req.body ?? {}, req.user);
    await checkNaming(doc, wasCommunity, req.user);
    if (position) {
      if (!doc.canActDirectly(req.user)) throw placeLocked();
      await assertNotTooClose('bivouac', position, req.user, { exceptId: doc._id });
      await movePlace('bivouac', doc, position, { elevationOf, req });
    } else {
      await doc.save();
    }
    const extra = {};
    if (position) extra.moved = true;
    if (!wasCommunity && doc.isCommunity) extra.community = true;
    activity(req, ACTIVITIES.UPDATE, doc, extra);
    res.json({ bivouac: await fullJSON(doc, req.user) });
  });

  router.delete('/:id', async (req, res) => {
    const doc = await load(req);
    if (!doc.canActDirectly(req.user)) throw placeLocked();
    const detached = await deletePlace('bivouac', doc);
    activity(req, ACTIVITIES.DELETE, doc, { hikes: detached.length });
    res.json({ detached });
  });

  mountPhotoRoutes(router, { kind: 'bivouac', load, logger, maxPhotos });
  mountRequestRoutes(router, { kind: 'bivouac', load, logger });

  return router;
}
