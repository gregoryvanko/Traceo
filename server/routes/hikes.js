// API des randonnées (lot 4) : « Mes randonnées » (A-70, A-71) et création (A-10).
// Réservée aux utilisateurs connectés (pas dans PUBLIC_ROUTES ; la lecture publique arrive en phase B).
//
//   GET    /api/hikes?sort=           mes randonnées (forme courte). sort (tri au choix, décision de
//                                     Gregory, 14/12/2026) : updated (défaut, modifiée le plus
//                                     récemment d'abord), title (A → Z), distance (la plus longue d'abord)
//   POST   /api/hikes                 créer { title, description? } → 201
//   GET    /api/hikes/:id             ouvrir (forme complète)
//   PATCH  /api/hikes/:id             renommer / modifier { title?, description? }
//   POST   /api/hikes/:id/duplicate   dupliquer { title? } → 201 ; la copie PARTAGE les bivouacs de
//                                     l'original (décision de Gregory, 14/12/2026)
//   PUT    /api/hikes/:id/track       enregistrer la trace { waypoints, segments } (lot 5, sauvegarde
//                                     automatique A-72 ; le dernier enregistrement gagne) ; recalcule
//                                     la distance. Corps limité à TRACK_BODY_LIMIT (10 Mo).
//   DELETE /api/hikes/:id             supprimer → 204 ; ses bivouacs sont gardés (décision de
//                                     Gregory, 14/12/2026), gérés dans « Mes bivouacs »
//
// Droits : l'auteur et l'administrateur font tout, sur toutes les randonnées (ADM-09 ; décision de
// Gregory, 14/12/2026). Une copie faite par l'administrateur lui appartient.
// Une randonnée inaccessible répond 404 HIKE_NOT_FOUND, comme une randonnée inexistante, pour ne
// pas révéler son existence.
// Erreurs : 400 INVALID_TITLE, INVALID_DESCRIPTION, INVALID_SORT, INVALID_TRACK ; 404 HIKE_NOT_FOUND.

import express, { Router } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Hike, TITLE_MAX_LENGTH, DESCRIPTION_MAX_LENGTH } from '../models/hike.js';
import { readTrack, trackDistance, TRACK_BODY_LIMIT } from '../models/track.js';

// Tris de la liste. Le titre est comparé sans tenir compte de la casse ni des accents.
export const SORTS = Object.freeze({
  updated: { sort: { updatedAt: -1 } },
  title: { sort: { title: 1, updatedAt: -1 }, collation: { locale: 'fr', strength: 1 } },
  distance: { sort: { 'stats.distance': -1, updatedAt: -1 } },
});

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

// Charge la randonnée si l'utilisateur y a droit : son auteur ou l'administrateur.
async function loadHike(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound();
  const hike = await Hike.findById(req.params.id);
  if (!hike) throw notFound();
  if (isOwner(hike, req.user) || req.user.role === 'admin') return hike;
  throw notFound();
}

export function hikesRouter({ logger }) {
  const router = Router();
  const activity = (req, action, hike, extra = {}) =>
    logger.activity(action, { req, details: { object: 'hike', hikeId: hike._id.toString(), ...extra } });

  router.get('/', async (req, res) => {
    const sortName = req.query.sort ?? 'updated';
    const order = typeof sortName === 'string' && Object.hasOwn(SORTS, sortName) ? SORTS[sortName] : null;
    if (!order) throw new ApiError(400, 'INVALID_SORT', `Tri inconnu (${Object.keys(SORTS).join(', ')})`);
    let query = Hike.find({ owner: req.user.id })
      .select('title visibility stats stages createdAt updatedAt')
      .sort(order.sort);
    if (order.collation) query = query.collation(order.collation);
    const hikes = await query;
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
    const hike = await loadHike(req);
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

  // Le corps de cette route n'est pas lu par le parseur global (1 Mo, voir app.js) : il l'est ici,
  // après le contrôle d'accès, avec une limite plus haute.
  router.put('/:id/track', express.json({ limit: TRACK_BODY_LIMIT }), async (req, res) => {
    const hike = await loadHike(req);
    const { waypoints, segments } = readTrack(req.body);
    hike.waypoints = waypoints;
    hike.segments = segments;
    hike.stats.distance = trackDistance(segments);
    await hike.save();
    activity(req, ACTIVITIES.UPDATE, hike, { part: 'track' });
    res.json({ hike: hike.toFullJSON() });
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
