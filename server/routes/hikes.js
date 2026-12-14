// API des randonnées (lot 4) : « Mes randonnées » (A-70, A-71) et création (A-10).
// Réservée aux utilisateurs connectés (pas dans PUBLIC_ROUTES ; la lecture publique arrive en phase B).
//
//   GET    /api/hikes                 mes randonnées (forme courte), les plus récentes d'abord
//   POST   /api/hikes                 créer { title, description? } → 201
//   GET    /api/hikes/:id             ouvrir (forme complète)
//   PATCH  /api/hikes/:id             renommer / modifier { title?, description? }
//   POST   /api/hikes/:id/duplicate   dupliquer { title? } → 201 ; la copie PARTAGE les bivouacs de
//                                     l'original (décision de Gregory, 14/12/2026)
//   DELETE /api/hikes/:id             supprimer → 204 ; ses bivouacs sont gardés (décision de
//                                     Gregory, 14/12/2026), gérés dans « Mes bivouacs »
//
// Droits : l'auteur fait tout ; l'administrateur peut aussi ouvrir celles des autres (ADM-09).
// Une randonnée inaccessible répond 404 HIKE_NOT_FOUND, comme une randonnée inexistante, pour ne
// pas révéler son existence.
// Erreurs : 400 INVALID_TITLE, INVALID_DESCRIPTION ; 404 HIKE_NOT_FOUND.

import { Router } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Hike, TITLE_MAX_LENGTH, DESCRIPTION_MAX_LENGTH } from '../models/hike.js';

const notFound = () => new ApiError(404, 'HIKE_NOT_FOUND', 'Randonnée introuvable');

function readTitle(value) {
  const title = typeof value === 'string' ? value.trim() : '';
  if (!title || title.length > TITLE_MAX_LENGTH) {
    throw new ApiError(400, 'INVALID_TITLE', `Titre obligatoire (${TITLE_MAX_LENGTH} caractères au plus)`);
  }
  return title;
}

function readDescription(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.length > DESCRIPTION_MAX_LENGTH) {
    throw new ApiError(400, 'INVALID_DESCRIPTION', `Description de ${DESCRIPTION_MAX_LENGTH} caractères au plus`);
  }
  return value.trim();
}

const isOwner = (hike, user) => hike.owner.toString() === user.id;

// Charge la randonnée si l'utilisateur y a droit : auteur, ou administrateur en lecture (forAdminRead).
async function loadHike(req, { forAdminRead = false } = {}) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound();
  const hike = await Hike.findById(req.params.id);
  if (!hike) throw notFound();
  if (isOwner(hike, req.user)) return hike;
  if (forAdminRead && req.user.role === 'admin') return hike;
  throw notFound();
}

export function hikesRouter({ logger }) {
  const router = Router();
  const activity = (req, action, hike, extra = {}) =>
    logger.activity(action, { req, details: { object: 'hike', hikeId: hike._id.toString(), ...extra } });

  router.get('/', async (req, res) => {
    const hikes = await Hike.find({ owner: req.user.id })
      .select('title visibility stats stages createdAt updatedAt')
      .sort({ updatedAt: -1 });
    res.json({ hikes: hikes.map((h) => h.toSummaryJSON()) });
  });

  router.post('/', async (req, res) => {
    const hike = await Hike.create({
      owner: req.user.id,
      title: readTitle(req.body?.title),
      description: readDescription(req.body?.description),
    });
    activity(req, ACTIVITIES.CREATE, hike);
    res.status(201).json({ hike: hike.toFullJSON() });
  });

  router.get('/:id', async (req, res) => {
    const hike = await loadHike(req, { forAdminRead: true });
    res.json({ hike: hike.toFullJSON() });
  });

  router.patch('/:id', async (req, res) => {
    const hike = await loadHike(req);
    const body = req.body ?? {};
    if (body.title !== undefined) hike.title = readTitle(body.title);
    if (body.description !== undefined) hike.description = readDescription(body.description);
    await hike.save();
    activity(req, ACTIVITIES.UPDATE, hike);
    res.json({ hike: hike.toFullJSON() });
  });

  router.post('/:id/duplicate', async (req, res) => {
    const source = await loadHike(req);
    // Titre de la copie fourni par le client (traduit), sinon celui de l'original.
    const title = req.body?.title === undefined ? source.title : readTitle(req.body.title);
    const { _id, createdAt, updatedAt, __v, ...data } = source.toObject();
    const copy = new Hike({ ...data, title, owner: req.user.id, visibility: 'private' });

    // bivouacs et stages[].bivouac gardent les mêmes références : bivouacs partagés.
    await copy.save();
    activity(req, ACTIVITIES.CREATE, copy, { duplicateOf: source._id.toString() });
    res.status(201).json({ hike: copy.toFullJSON() });
  });

  router.delete('/:id', async (req, res) => {
    const hike = await loadHike(req);
    // Les bivouacs sont gardés, même s'ils ne servent plus à aucune randonnée : l'utilisateur les
    // gère dans « Mes bivouacs » (décision de Gregory, 14/12/2026).
    await hike.deleteOne();
    activity(req, ACTIVITIES.DELETE, hike);
    res.status(204).end();
  });

  return router;
}
