// Données personnelles de l'utilisateur connecté (lot 12, T-07) : /api/account/…
// Réservé aux utilisateurs connectés (pas dans PUBLIC_ROUTES), administrateur compris pour l'export.
//
//   GET  /api/account/export?lang=   archive ZIP de ses données (server/services/account-export.js) :
//                                    donnees.json, journal.json, gpx/, photos/
//   GET  /api/account/footprint      ce que la suppression effacerait { hikes, bivouacs, pois,
//                                    otherHikes } (même calcul que pour l'admin, ADM-04)
//   POST /api/account/delete { login }  supprime son compte, avec les règles de l'admin (ADM-08,
//                                    server/services/account-deletion.js) → 200 { deleted }.
//                                    Confirmation : retaper son pseudo, sans tenir compte des
//                                    majuscules (décision de Gregory, 17/12/2026), vérifié par le
//                                    serveur pour que tout client (future app iOS) suive la même règle.
// Erreurs : 400 LOGIN_MISMATCH, CANNOT_DELETE_ADMIN.

import { Router } from 'express';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { accountFootprint, deleteAccount, AccountDeletionError } from '../services/account-deletion.js';
import { buildAccountExport } from '../services/account-export.js';
import { createZip } from '../services/zip.js';

const readLang = (value) => (value === 'en' ? 'en' : 'fr');

export function accountRouter({ logger }) {
  const router = Router();

  router.get('/export', async (req, res) => {
    const { files, filename, counts } = await buildAccountExport(req.user.id, { lang: readLang(req.query.lang) });
    res.set('Cache-Control', 'no-store');
    res.set('Content-Type', 'application/zip');
    res.set('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(createZip(files));
    logger.activity(ACTIVITIES.EXPORT, { req, details: { object: 'account', ...counts } });
  });

  router.get('/footprint', async (req, res) => {
    res.json(await accountFootprint(req.user.id));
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
