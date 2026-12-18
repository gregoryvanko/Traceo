// Demandes à l'administrateur sur un bivouac ou un POI communautaire (décisions de Gregory,
// 18/12/2026), montées sur leurs routes (bivouacs.js, pois.js) :
//
//   POST   /api/<bivouacs|pois>/:id/requests               { kind: 'edit', changes: { name?, … }, comment? }
//                                                         { kind: 'move', lat, lon, comment? }
//                                                         { kind: 'delete', comment? }
//                                                         { kind: 'photo', photo: <id>, comment? }
//                                                         → 201 { request, requests }
//   DELETE /api/<bivouacs|pois>/:id/requests/:requestId    annuler sa demande (ou l'admin) → { requests }
//
// Une demande n'a de sens que si l'utilisateur ne peut pas agir directement : sinon 400
// REQUEST_NOT_NEEDED (créateur pendant 24 h, bivouac privé, administrateur, sa propre photo).
// L'administrateur les traite dans /api/admin/requests (routes/admin.js).
// Erreurs : 400 INVALID_REQUEST, REQUEST_NOT_NEEDED, INVALID_POSITION ; 404 REQUEST_NOT_FOUND,
//           PHOTO_NOT_FOUND ; 409 REQUEST_PENDING, PLACE_TOO_CLOSE.

import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Photo } from '../models/photo.js';
import { PlaceRequest, REQUEST_KINDS, REQUEST_COMMENT_MAX_LENGTH, requestsOf } from '../models/place-request.js';
import { assertNotTooClose } from '../services/place-proximity.js';
import { proximityKind } from '../services/place-actions.js';
import { readPosition, readText } from './place-fields.js';

const notNeeded = () => new ApiError(400, 'REQUEST_NOT_NEEDED', 'Vous pouvez faire ce changement directement');

// Modification proposée : les champs de la fiche (sheetFields) validés par applySheet sur une copie ;
// seuls ceux qui changent sont gardés. Renvoie { changes, draft }.
export function readChanges(doc, value, { applySheet, sheetFields }) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError(400, 'INVALID_REQUEST', 'changes attendu');
  const picked = Object.fromEntries(sheetFields.filter((f) => value[f] !== undefined).map((f) => [f, value[f]]));
  const draft = doc.constructor.hydrate(doc.toObject());
  applySheet(draft, picked);
  const plain = (v) => JSON.stringify(v && typeof v.toObject === 'function' ? v.toObject() : v ?? null);
  const changes = {};
  for (const f of Object.keys(picked)) {
    if (plain(draft[f]) !== plain(doc[f])) changes[f] = JSON.parse(plain(draft[f]));
  }
  if (!Object.keys(changes).length) throw new ApiError(400, 'INVALID_REQUEST', 'Aucun changement proposé');
  return { changes, draft };
}

// kind : 'bivouac' | 'poi' ; load(req) : charge le point visible par l'utilisateur, ou son 404.
// applySheet(doc, body) / sheetFields : champs de la fiche (bivouacs.js, pois.js).
export function mountRequestRoutes(router, { kind, load, logger, applySheet, sheetFields }) {
  const activity = (req, action, doc, request) =>
    logger.activity(action, {
      req,
      details: { object: 'request', requestKind: request.kind, placeKind: kind, placeId: doc._id.toString(), requestId: request._id.toString() },
    });
  const listJSON = async (doc, user) => (await requestsOf(doc._id)).map((r) => r.toSummaryJSON(user));

  router.post('/:id/requests', async (req, res) => {
    const doc = await load(req);
    const body = req.body ?? {};
    if (!REQUEST_KINDS.includes(body.kind)) throw new ApiError(400, 'INVALID_REQUEST', `kind attendu : ${REQUEST_KINDS.join(', ')}`);
    const comment = readText(body.comment, REQUEST_COMMENT_MAX_LENGTH, 'INVALID_REQUEST', 'commentaire');
    const request = new PlaceRequest({ kind: body.kind, placeKind: kind, place: doc._id, comment, requester: req.user.id });

    if (body.kind === 'photo') {
      if (typeof body.photo !== 'string' || !mongoose.isValidObjectId(body.photo)) throw new ApiError(404, 'PHOTO_NOT_FOUND', 'Photo introuvable');
      const photo = await Photo.findOne({ _id: body.photo, parent: doc._id }, { _id: 1, owner: 1 });
      if (!photo) throw new ApiError(404, 'PHOTO_NOT_FOUND', 'Photo introuvable');
      if (req.user.role === 'admin' || photo.owner.toString() === req.user.id) throw notNeeded();
      request.photo = photo._id;
    } else {
      if (doc.canActDirectly(req.user)) throw notNeeded();
      if (body.kind === 'edit') {
        const { changes, draft } = readChanges(doc, body.changes, { applySheet, sheetFields });
        // Un POI qui change de type : règle des 50 m pour le nouveau type.
        if (changes.type) await assertNotTooClose(draft.type, doc, req.user, { exceptId: doc._id });
        request.changes = changes;
        request.markModified('changes');
      }
      if (body.kind === 'move') {
        const { lat, lon } = readPosition(body);
        await assertNotTooClose(proximityKind(kind, doc), { lat, lon }, req.user, { exceptId: doc._id });
        request.lat = lat;
        request.lon = lon;
      }
    }

    try {
      await request.save();
    } catch (err) {
      if (err?.code === 11000) throw new ApiError(409, 'REQUEST_PENDING', 'Vous avez déjà une demande de ce type en attente');
      throw err;
    }
    activity(req, ACTIVITIES.REQUEST, doc, request);
    res.status(201).json({ request: request.toSummaryJSON(req.user), requests: await listJSON(doc, req.user) });
  });

  router.delete('/:id/requests/:requestId', async (req, res) => {
    const doc = await load(req);
    const notFound = () => new ApiError(404, 'REQUEST_NOT_FOUND', 'Demande introuvable');
    if (!mongoose.isValidObjectId(req.params.requestId)) throw notFound();
    const request = await PlaceRequest.findOne({ _id: req.params.requestId, place: doc._id });
    if (!request) throw notFound();
    if (request.requester.toString() !== req.user.id && req.user.role !== 'admin') throw notFound();
    await request.deleteOne();
    activity(req, ACTIVITIES.REQUEST_CANCELLED, doc, request);
    res.json({ requests: await listJSON(doc, req.user) });
  });
}
