// API des bivouacs (lots 7 et 8). Sans compte (lot B7) : lecture seule (GET : zone, fiche, photos, avis) des
// bivouacs communautaires, et de ceux d'une randonnée publique (B-26). Un bivouac est indépendant des
// randonnées : il est créé en convertissant un point de la trace (PUT /api/hikes/:id/track, lot 7),
// à l'import GPX, ou seul, par le menu (bivouac isolé, A-57).
// Bivouacs COMMUNAUTAIRES (décisions de Gregory, 18/12/2026, règles dans models/place-rights.js) :
// toujours nommé ; pendant 24 h, visible de son créateur seul, qui en fait ce qu'il veut ; ensuite
// communautaire : toute modification, tout déplacement, toute suppression est une demande à
// l'administrateur (l'admin agit directement).
//
//   GET    /api/bivouacs?bbox=ouest,sud,est,nord  bivouacs de la zone visible (carte et liste) :
//                                                  communautaires, les miens, ceux de mes
//                                                  randonnées ; tous pour l'admin
//                                                  → { bivouacs, truncated },
//                                                  creator { id, login }
//   GET    /api/bivouacs/:id                       fiche → { bivouac } (voir place-sheet.js), avec
//                                                  hikes : MES randonnées qui l'utilisent (toutes
//                                                  pour l'admin) ; publicHikes : nombre de randonnées
//                                                  PUBLIQUES des autres (B-14) ; otherHikes : nombre de
//                                                  toutes celles des autres, seulement pour qui peut
//                                                  supprimer le bivouac (confirmation). Un bivouac de
//                                                  moins de 24 h d'une randonnée publique se lit
//                                                  (B-26), avec readOnly: true
//   POST   /api/bivouacs                           bivouac isolé { lat, lon, name, description?,
//                                                  attributes?, remarks? } → 201 { bivouac } ;
//                                                  { …, forTrack: true } : point de la trace converti
//                                                  dans l'éditeur (origin 'track') ; un bivouac à
//                                                  moins de 50 m est alors repris, même caché d'un
//                                                  autre (N7) → 200 { bivouac, reused: true } ;
//                                                  { …, clientId } : envoi rejoué sans doublon
//                                                  (services/client-id.js) → 200 { bivouac, known: true }
//   PATCH  /api/bivouacs/:id                       modifier les mêmes champs (canEdit) ; lat + lon le
//                                                  déplacent, pour toutes ses randonnées → { bivouac }
//   DELETE /api/bivouacs/:id                       supprimer (canDelete) → { detached: [{ id, title }] } :
//                                                  dans chaque randonnée qui l'utilisait, son point
//                                                  devient une fin d'étape sans bivouac (décision de
//                                                  Gregory, 15/12/2026) ; ses photos sont supprimées
//   …/:id/favorite                                favoris (B-41) : voir routes/favorites.js
//   …/:id/reviews…                                 avis (B-30) : voir routes/reviews.js
//   …/:id/photos…                                  photos (lot 9) : voir routes/photos.js
//   …/:id/requests…                                demandes à l'admin : voir routes/place-requests.js
// L'altitude est demandée à BRouter à la création et à chaque déplacement (A-51).
// Un bivouac invisible pour l'utilisateur répond 404 BIVOUAC_NOT_FOUND, comme un bivouac inexistant.
// Erreurs : 400 INVALID_BBOX, INVALID_POSITION, INVALID_NAME, NAME_REQUIRED, INVALID_TEXT,
//           INVALID_ATTRIBUTES, INVALID_CLIENT_ID ; 403 PLACE_LOCKED ; 404 BIVOUAC_NOT_FOUND ; 409 PLACE_TOO_CLOSE.

import { Router } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Bivouac, TRISTATE, BIVOUAC_NAME_MAX_LENGTH, BIVOUAC_TEXT_MAX_LENGTH, TENT_CAPACITY_MAX } from '../models/bivouac.js';
import { Hike } from '../models/hike.js';
import { visibleFilter } from '../models/place-rights.js';
import { hikesUsing } from '../services/bivouac-hikes.js';
import { assertNotTooClose, findNearPlace } from '../services/place-proximity.js';
import { createOnce, readClientId } from '../services/client-id.js';
import { assertPlaceQuota } from '../services/quotas.js';
import { movePlace, deletePlace, loginsOf } from '../services/place-actions.js';
import { mountPhotoRoutes } from './photos.js';
import { mountFavoriteRoutes, canFavoritePlace } from './favorites.js';
import { mountReviewRoutes } from './reviews.js';
import { mountRequestRoutes } from './place-requests.js';
import { placeSheet } from './place-sheet.js';
import { BBOX_LIMIT, readBbox, bboxFilter, readPosition, readText, readElevation, placeLocked } from './place-fields.js';

export { BBOX_LIMIT };
export const NAME_MAX_LENGTH = BIVOUAC_NAME_MAX_LENGTH;

// Nom obligatoire (décision de Gregory, 18/12/2026, règle simplifiée).
function readName(value) {
  const name = readText(value, BIVOUAC_NAME_MAX_LENGTH, 'INVALID_NAME', 'nom');
  if (!name) throw new ApiError(400, 'NAME_REQUIRED', 'Nom obligatoire');
  return name;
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

// Champs de la fiche (sans la position), aussi appliqués par une demande de modification acceptée.
export const BIVOUAC_SHEET_FIELDS = Object.freeze(['name', 'description', 'remarks', 'attributes', 'elevation']);
export function applyBivouacSheet(doc, body) {
  if (body.name !== undefined || !doc.name) doc.name = readName(body.name);
  if (body.description !== undefined) doc.description = readText(body.description, BIVOUAC_TEXT_MAX_LENGTH, 'INVALID_TEXT', 'description');
  if (body.remarks !== undefined) doc.remarks = readText(body.remarks, BIVOUAC_TEXT_MAX_LENGTH, 'INVALID_TEXT', 'remarques');
  if (body.attributes !== undefined) doc.attributes = readAttributes(body.attributes, plainAttributes(doc));
  if (body.elevation !== undefined) doc.elevation = readElevation(body.elevation);
}

// Modifie la fiche selon le corps (création ou PATCH). Renvoie la nouvelle position demandée, ou null
// si elle ne change pas : le déplacement est fait à part (règle des 50 m, altitude).
function applyBody(doc, body) {
  applyBivouacSheet(doc, body);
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

  const find = async (id) => (mongoose.isValidObjectId(id) ? Bivouac.findById(id) : null);
  // Bivouac que l'utilisateur voit partout : communautaire, le sien, ou repris dans une de ses randonnées.
  const sees = async (doc, user) => doc.canView(user) || Boolean(user.id && await Hike.exists({ owner: user.id, bivouacs: doc._id }));

  // Pour agir (modifier, supprimer, ajouter une photo, demander) : un bivouac que l'utilisateur voit, sinon 404.
  async function load(req) {
    const doc = await find(req.params.id);
    if (!doc || !(await sees(doc, req.user))) throw notFound();
    return doc;
  }

  // Pour lire la fiche et les photos : aussi un bivouac de moins de 24 h d'une randonnée publique (B-26).
  async function loadReadable(req) {
    const doc = await find(req.params.id);
    if (!doc) throw notFound();
    if (!(await sees(doc, req.user)) && !(await Hike.exists({ visibility: 'public', bivouacs: doc._id }))) throw notFound();
    return doc;
  }

  // hikes : MES randonnées qui l'utilisent ; publicHikes : NOMBRE de randonnées publiques des autres,
  // sans leurs titres ni le nombre des privées (B-14, décision de Gregory, 18/12/2026). Qui peut supprimer
  // le bivouac reçoit en plus le nombre de toutes celles des autres (otherHikes) : la confirmation dit
  // combien de randonnées seront touchées.
  async function fullJSON(doc, user) {
    const [usage, publicHikes, total] = await Promise.all([
      user.visitor ? new Map() : hikesUsing([doc._id], user),
      // L'administrateur a déjà les titres de toutes les randonnées dans hikes.
      user.role === 'admin' ? 0 : Hike.countDocuments({ bivouacs: doc._id, visibility: 'public', ...(user.visitor ? {} : { owner: { $ne: user.id } }) }),
      Hike.countDocuments({ bivouacs: doc._id }),
    ]);
    const hikes = usage.get(doc._id.toString()) ?? [];
    const extra = { hikes, publicHikes };
    if (doc.canActDirectly(user)) extra.otherHikes = Math.max(0, total - hikes.length);
    return placeSheet(doc, user, { maxPhotos, extra });
  }

  // Zone visible (carte et liste, décision de Gregory, 18/12/2026).
  router.get('/', async (req, res) => {
    const bbox = bboxFilter(readBbox(req.query.bbox));
    // Bivouacs encore cachés repris dans mes randonnées (N7).
    const mine = req.user.role === 'admin' || req.user.visitor ? [] : await Hike.distinct('bivouacs', { owner: req.user.id });
    const filter = { ...bbox, ...visibleFilter(req.user, mine) };
    const docs = await Bivouac.find(filter).sort({ updatedAt: -1 }).limit(BBOX_LIMIT + 1);
    const logins = await loginsOf(docs.map((b) => b.creator));
    res.json({
      bivouacs: docs.slice(0, BBOX_LIMIT).map((b) => ({ ...b.toSummaryJSON(), creator: b.creatorJSON(logins), updatedAt: b.updatedAt })),
      truncated: docs.length > BBOX_LIMIT,
    });
  });

  router.get('/:id', async (req, res) => {
    const doc = await loadReadable(req);
    const bivouac = await fullJSON(doc, req.user);
    // Lu seulement par une randonnée publique : ni modification, ni photo, ni demande avant ses 24 h.
    res.json({ bivouac: { ...bivouac, readOnly: !(await sees(doc, req.user)) } });
  });

  // Créé à « Enregistrer » de la fiche (décision de Gregory, 18/12/2026) : la fiche arrive complète.
  router.post('/', async (req, res) => {
    const body = req.body ?? {};
    const position = readPosition(body);
    const forTrack = body.forTrack === true;
    const clientId = readClientId(body.clientId);
    const doc = new Bivouac({ creator: req.user.id, clientId, origin: forTrack ? 'track' : 'list', ...position });
    applyBody(doc, body);
    if (forTrack) {
      const near = await findNearPlace('bivouac', position, req.user);
      if (near) return res.json({ bivouac: await fullJSON(near, req.user), reused: true });
    }
    const saved = await createOnce(Bivouac, { creator: req.user.id, clientId }, async () => {
      await assertPlaceQuota(req.user);
      await assertNotTooClose('bivouac', position, req.user);
      doc.elevation = body.elevation === undefined ? await elevationOf(position, req) : doc.elevation;
      return doc.save();
    });
    if (saved.known) return res.json({ bivouac: await fullJSON(saved.doc, req.user), known: true });
    activity(req, ACTIVITIES.CREATE, doc);
    return res.status(201).json({ bivouac: await fullJSON(doc, req.user) });
  });

  router.patch('/:id', async (req, res) => {
    const doc = await load(req);
    // Après 24 h, toute modification se demande à l'administrateur (N2).
    if (!doc.canActDirectly(req.user)) throw placeLocked();
    const position = applyBody(doc, req.body ?? {});
    if (position) {
      await assertNotTooClose('bivouac', position, req.user, { exceptId: doc._id });
      await movePlace('bivouac', doc, position, { elevationOf, req });
    } else {
      await doc.save();
    }
    activity(req, ACTIVITIES.UPDATE, doc, position ? { moved: true } : {});
    res.json({ bivouac: await fullJSON(doc, req.user) });
  });

  router.delete('/:id', async (req, res) => {
    const doc = await load(req);
    if (!doc.canActDirectly(req.user)) throw placeLocked();
    const detached = await deletePlace('bivouac', doc);
    activity(req, ACTIVITIES.DELETE, doc, { hikes: detached.length });
    res.json({ detached });
  });

  mountPhotoRoutes(router, { kind: 'bivouac', load, loadReadable, logger, maxPhotos });
  mountFavoriteRoutes(router, { kind: 'bivouac', load, allowed: canFavoritePlace, notFound, activity });
  mountReviewRoutes(router, { kind: 'bivouac', load: loadReadable, allowed: (doc) => doc.isCommunity, logger });
  mountRequestRoutes(router, { kind: 'bivouac', load, logger, applySheet: applyBivouacSheet, sheetFields: BIVOUAC_SHEET_FIELDS });

  return router;
}
