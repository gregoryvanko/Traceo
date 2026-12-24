// Données personnelles de l'utilisateur connecté (lot 12, T-07) : /api/account/…
// Réservé aux utilisateurs connectés (pas dans PUBLIC_ROUTES), administrateur compris pour l'export.
//
//   GET  /api/account/export?lang=   archive ZIP de ses données (server/services/account-export.js) :
//                                    donnees.json, gpx/, photos/. Un export par minute au plus
//                                    (EXPORT_INTERVAL_S, décision de Gregory, 17/12/2026) : l'archive
//                                    est construite en mémoire.
//   GET  /api/account/summary        mes chiffres, écran « Mon compte » (demande de Gregory, 23/12/2026) :
//                                    { since, hikes: { public, private, distance, ascent }, bivouacs,
//                                    pois, pending, favorites, reviews } (services/account-summary.js)
//   GET  /api/account/places         bivouacs et POI que j'ai créés, partout (page « Mes
//                                    enregistrements », demande de Gregory, 19/12/2026), plus
//                                    récents d'abord, PLACES_LIMIT par sorte au plus
//                                    → { places, truncated } ; bivouac : hikes = nombre de MES
//                                    randonnées qui l'utilisent
//   GET  /api/account/favorites      mes favoris (B-41, Gregory, 22/12/2026) : randonnées publiques, bivouacs
//                                    et POI communautaires des autres, derniers ajoutés d'abord →
//                                    { favorites } (services/favorites.js)
//   GET  /api/account/offline-hikes?ids=<id>,<id>…  état des randonnées gardées sur l'appareil (C-06),
//                                    OFFLINE_IDS_LIMIT au plus → { hikes: [{ id, available, version }] } ;
//                                    available false : supprimée ou plus publique, sa copie est à effacer
//   GET  /api/account/footprint      ce que la suppression effacerait { hikes, bivouacs, pois,
//                                    otherHikes, kept, keptHikes, reviews } (même calcul que pour l'admin, ADM-04)
//   POST /api/account/delete { login }  supprime son compte, avec les règles de l'admin (ADM-08,
//                                    server/services/account-deletion.js) → 200 { deleted }.
//                                    Confirmation : retaper son pseudo, sans tenir compte des
//                                    majuscules (décision de Gregory, 17/12/2026), vérifié par le
//                                    serveur pour que tout client (future app iOS) suive la même règle.
//   POST /api/account/help-seen { help }  aide du premier usage ouverte (T-17) : 'map', 'hike' ou 'place'
//                                    → { helpSeen } ; elle ne s'ouvrira plus d'elle-même, sur aucun appareil
// Erreurs : 400 INVALID_IDS, INVALID_HELP, LOGIN_MISMATCH, CANNOT_DELETE_ADMIN ; 429 EXPORT_TOO_FREQUENT.

import { Router } from 'express';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { accountFootprint, deleteAccount, AccountDeletionError } from '../services/account-deletion.js';
import { accountSummary } from '../services/account-summary.js';
import { buildAccountExport } from '../services/account-export.js';
import { createZip } from '../services/zip.js';
import { User } from '../models/user.js';
import { Bivouac } from '../models/bivouac.js';
import { Poi } from '../models/poi.js';
import { listFavorites } from '../services/favorites.js';
import { offlineStatuses } from '../services/offline-hike.js';
import { HELP_IDS } from '../../public/js/help-content.js';
import { hikesUsing } from '../services/bivouac-hikes.js';

export const EXPORT_INTERVAL_S = 60;
export const PLACES_LIMIT = 2000;
export const OFFLINE_IDS_LIMIT = 100;

const readLang = (value) => (value === 'en' ? 'en' : 'fr');

export function accountRouter({ logger }) {
  const router = Router();

  router.get('/export', async (req, res) => {
    // Réserve le créneau de façon atomique : deux exports lancés ensemble n'en font qu'un.
    const now = new Date();
    const since = new Date(now.getTime() - EXPORT_INTERVAL_S * 1000);
    const reserved = await User.findOneAndUpdate(
      { _id: req.user.id, $or: [{ lastExportAt: null }, { lastExportAt: { $lte: since } }] },
      { $set: { lastExportAt: now } },
    );
    if (!reserved) {
      const last = (await User.findById(req.user.id).select('lastExportAt'))?.lastExportAt ?? now;
      res.set('Retry-After', String(Math.max(1, Math.ceil((last.getTime() + EXPORT_INTERVAL_S * 1000 - now.getTime()) / 1000))));
      throw new ApiError(429, 'EXPORT_TOO_FREQUENT', `Un export par minute au plus`);
    }
    const { files, filename, counts } = await buildAccountExport(req.user.id, { lang: readLang(req.query.lang) });
    res.set('Cache-Control', 'no-store');
    res.set('Content-Type', 'application/zip');
    res.set('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(createZip(files));
    logger.activity(ACTIVITIES.EXPORT, { req, details: { object: 'account', ...counts } });
  });

  router.get('/summary', async (req, res) => {
    res.json(await accountSummary(req.userDoc));
  });

  router.get('/offline-hikes', async (req, res) => {
    const ids = typeof req.query.ids === 'string' ? req.query.ids.split(',').filter(Boolean) : [];
    if (!ids.length || ids.length > OFFLINE_IDS_LIMIT) throw new ApiError(400, 'INVALID_IDS', `De 1 à ${OFFLINE_IDS_LIMIT} identifiants attendus`);
    res.json({ hikes: await offlineStatuses(ids, req.user) });
  });

  router.get('/places', async (req, res) => {
    const mine = { creator: req.user.id };
    const [bivs, pois] = await Promise.all([
      Bivouac.find(mine).sort({ updatedAt: -1 }).limit(PLACES_LIMIT + 1),
      Poi.find(mine).sort({ updatedAt: -1 }).limit(PLACES_LIMIT + 1),
    ]);
    const bivouacs = bivs.slice(0, PLACES_LIMIT);
    const usage = await hikesUsing(bivouacs.map((b) => b._id), req.user);
    const places = [
      ...bivouacs.map((b) => ({ ...b.toSummaryJSON(), updatedAt: b.updatedAt, hikes: (usage.get(b._id.toString()) ?? []).length })),
      ...pois.slice(0, PLACES_LIMIT).map((p) => ({ ...p.toSummaryJSON(), updatedAt: p.updatedAt })),
    ].sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({ places, truncated: bivs.length > PLACES_LIMIT || pois.length > PLACES_LIMIT });
  });

  router.get('/favorites', async (req, res) => {
    res.json({ favorites: await listFavorites(req.user.id) });
  });

  router.get('/footprint', async (req, res) => {
    res.json(await accountFootprint(req.user.id));
  });

  router.post('/help-seen', async (req, res) => {
    const help = req.body?.help;
    if (!HELP_IDS.includes(help)) throw new ApiError(400, 'INVALID_HELP', `Aide attendue : ${HELP_IDS.join(', ')}`);
    const user = await User.findByIdAndUpdate(req.user.id, { $addToSet: { helpSeen: help } }, { returnDocument: 'after' });
    if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Compte introuvable');
    res.json({ helpSeen: [...user.helpSeen] });
  });

  router.post('/delete', async (req, res) => {
    const user = req.userDoc;
    if (user.role === 'admin') {
      throw new ApiError(400, 'CANNOT_DELETE_ADMIN', 'Le compte administrateur ne peut pas être supprimé');
    }
    const login = req.body?.login;
    if (typeof login !== 'string' || login.trim().toLowerCase() !== user.loginLower) {
      throw new ApiError(400, 'LOGIN_MISMATCH', 'Le pseudo saisi ne correspond pas à votre compte');
    }

    try {
      const deleted = await deleteAccount(user._id, { by: 'self', logger, req });
      res.json({ deleted });
    } catch (err) {
      if (!(err instanceof AccountDeletionError)) throw err;
      if (err.code === 'ADMIN') throw new ApiError(400, 'CANNOT_DELETE_ADMIN', err.message);
      throw new ApiError(401, 'UNAUTHENTICATED', 'Compte introuvable');
    }
  });

  return router;
}
