// API des bivouacs (lots 7 et 8), réservée aux utilisateurs connectés. Un bivouac est indépendant des
// randonnées : il est créé en convertissant un point de la trace (PUT /api/hikes/:id/track, lot 7)
// ou seul, depuis « Mes bivouacs » (bivouac isolé, A-57). Il est privé en phase A (A-53) : chacun ne
// voit que les siens ; l'administrateur voit sur la carte ceux de TOUS (comme les traces, décision de
// Gregory, 17/12/2026), mais sa liste « Mes bivouacs » ne montre que les siens ; il peut ouvrir et
// modifier tout bivouac (ADM-09).
//
//   GET    /api/bivouacs?bbox=ouest,sud,est,nord  bivouacs de la zone visible (couche de la carte) :
//                                                  les miens, ceux de tous pour l'admin
//                                                  → { bivouacs, truncated }
//   GET    /api/bivouacs                           tous MES bivouacs (« Mes bivouacs », A-55), avec les
//                                                  randonnées qui les utilisent → { bivouacs, truncated }
//   GET    /api/bivouacs/:id                       fiche → { bivouac }
//   POST   /api/bivouacs                           bivouac isolé { lat, lon, name?, description?,
//                                                  attributes?, remarks? } → 201 { bivouac }
//   PATCH  /api/bivouacs/:id                       modifier les mêmes champs ; lat + lon le déplacent,
//                                                  pour toutes ses randonnées → { bivouac }
//   DELETE /api/bivouacs/:id                       supprimer → { detached: [{ id, title }] } : dans
//                                                  chaque randonnée qui l'utilisait, son point devient
//                                                  une fin d'étape sans bivouac (décision de Gregory,
//                                                  15/12/2026) ; ses photos sont supprimées avec lui
//   …/:id/photos…                                  photos (lot 9) : voir routes/photos.js
// L'altitude est demandée à BRouter à la création et à chaque déplacement (A-51).
// Droits : propriétaire ou administrateur ; sinon 404 BIVOUAC_NOT_FOUND, comme un bivouac inexistant.
// Erreurs : 400 INVALID_BBOX, INVALID_POSITION, INVALID_NAME, INVALID_TEXT, INVALID_ATTRIBUTES ;
//           404 BIVOUAC_NOT_FOUND.

import { Router } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Bivouac, TRISTATE, BIVOUAC_NAME_MAX_LENGTH, BIVOUAC_TEXT_MAX_LENGTH, TENT_CAPACITY_MAX } from '../models/bivouac.js';
import { moveInHikes, detachFromHikes, hikesUsing } from '../services/bivouac-hikes.js';
import { deletePhotosOf, photosOf } from '../models/photo.js';
import { mountPhotoRoutes } from './photos.js';
import { BBOX_LIMIT, LIST_LIMIT, readBbox, bboxFilter, readPosition, readText, readElevation } from './place-fields.js';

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

// Modifie le bivouac selon le corps (création ou PATCH). Renvoie true si la position a changé.
function applyBody(doc, body) {
  if (body.name !== undefined) doc.name = readName(body.name);
  if (body.description !== undefined) doc.description = readText(body.description, BIVOUAC_TEXT_MAX_LENGTH, 'INVALID_TEXT', 'description');
  if (body.remarks !== undefined) doc.remarks = readText(body.remarks, BIVOUAC_TEXT_MAX_LENGTH, 'INVALID_TEXT', 'remarques');
  if (body.attributes !== undefined) doc.attributes = readAttributes(body.attributes, plainAttributes(doc));
  if (body.elevation !== undefined) doc.elevation = readElevation(body.elevation);
  if (body.lat === undefined && body.lon === undefined) return false;
  const { lat, lon } = readPosition(body);
  if (lat === doc.lat && lon === doc.lon) return false;
  doc.lat = lat;
  doc.lon = lon;
  return true;
}

// elevationOf(point, req) : altitude BRouter (services/elevation.js), null si inconnue.
// maxPhotos : MAX_PHOTOS (lot 9).
export function bivouacsRouter({ logger, elevationOf = async () => null, maxPhotos = 3 }) {
  const router = Router();
  const notFound = () => new ApiError(404, 'BIVOUAC_NOT_FOUND', 'Bivouac introuvable');
  const activity = (req, action, doc, extra = {}) =>
    logger.activity(action, { req, details: { object: 'bivouac', bivouacId: doc._id.toString(), ...extra } });

  async function load(req) {
    if (!mongoose.isValidObjectId(req.params.id)) throw notFound();
    const doc = await Bivouac.findById(req.params.id);
    if (!doc || !doc.canEdit(req.user)) throw notFound();
    return doc;
  }

  async function fullJSON(doc) {
    const usage = await hikesUsing([doc._id]);
    // Photos (lot 9) : la liste seulement, les images se téléchargent à part.
    return { ...doc.toFullJSON(), hikes: usage.get(doc._id.toString()) ?? [], photos: await photosOf(doc._id), photoLimit: maxPhotos };
  }

  router.get('/', async (req, res) => {
    if (req.query.bbox !== undefined) {
      const filter = bboxFilter(readBbox(req.query.bbox));
      if (req.user.role !== 'admin') filter.owner = req.user.id;
      const docs = await Bivouac.find(filter).limit(BBOX_LIMIT + 1);
      return res.json({ bivouacs: docs.slice(0, BBOX_LIMIT).map((b) => b.toSummaryJSON()), truncated: docs.length > BBOX_LIMIT });
    }
    // « Mes bivouacs » : les plus récemment modifiés d'abord.
    const docs = await Bivouac.find({ owner: req.user.id }).sort({ updatedAt: -1 }).limit(LIST_LIMIT + 1);
    const list = docs.slice(0, LIST_LIMIT);
    const usage = await hikesUsing(list.map((b) => b._id));
    return res.json({
      bivouacs: list.map((b) => ({ ...b.toSummaryJSON(), updatedAt: b.updatedAt, hikes: usage.get(b._id.toString()) ?? [] })),
      truncated: docs.length > LIST_LIMIT,
    });
  });

  router.get('/:id', async (req, res) => {
    res.json({ bivouac: await fullJSON(await load(req)) });
  });

  router.post('/', async (req, res) => {
    const body = req.body ?? {};
    const position = readPosition(body);
    const doc = new Bivouac({ owner: req.user.id, origin: 'list', ...position });
    applyBody(doc, body);
    doc.elevation = await elevationOf(position, req);
    await doc.save();
    activity(req, ACTIVITIES.CREATE, doc);
    res.status(201).json({ bivouac: await fullJSON(doc) });
  });

  router.patch('/:id', async (req, res) => {
    const doc = await load(req);
    const moved = applyBody(doc, req.body ?? {});
    if (moved) doc.elevation = await elevationOf({ lat: doc.lat, lon: doc.lon }, req);
    await doc.save();
    // Déplacé pour toutes ses randonnées (décision de Gregory, 15/12/2026).
    if (moved) await moveInHikes(doc._id, { lat: doc.lat, lon: doc.lon });
    activity(req, ACTIVITIES.UPDATE, doc, moved ? { moved: true } : {});
    res.json({ bivouac: await fullJSON(doc) });
  });

  router.delete('/:id', async (req, res) => {
    const doc = await load(req);
    const detached = await detachFromHikes(doc._id);
    await deletePhotosOf(doc._id); // les photos suivent leur contenu (lot 9)
    await doc.deleteOne();
    activity(req, ACTIVITIES.DELETE, doc, { hikes: detached.length });
    res.json({ detached });
  });

  mountPhotoRoutes(router, { kind: 'bivouac', load, logger, maxPhotos });

  return router;
}
