// Données personnelles de l'utilisateur connecté (lot 12, T-07) : /api/account/…
// Réservé aux utilisateurs connectés (pas dans PUBLIC_ROUTES), administrateur compris pour l'export.
//
//   GET  /api/account/export?lang=   archive ZIP de ses données (server/services/account-export.js) :
//                                    donnees.json, journal.json, gpx/, photos/
//   GET  /api/account/footprint      ce que la suppression effacerait { hikes, bivouacs, pois,
//                                    otherHikes } (même calcul que pour l'admin, ADM-04)
//   POST /api/account/delete { password }  supprime son compte, avec les règles de l'admin (ADM-08,
//                                    server/services/account-deletion.js) → 200 { deleted }.
//                                    Le mot de passe est redemandé (choix de Claude, à valider) : un
//                                    jeton volé ou un appareil laissé ouvert ne suffit pas. Un mot de
//                                    passe faux compte comme un échec de connexion (T-15 : 5 échecs
//                                    → 15 minutes de blocage).
// Erreurs : 400 WRONG_PASSWORD, CANNOT_DELETE_ADMIN ; 429 ACCOUNT_LOCKED.

import { Router } from 'express';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { verifyPassword } from '../auth/passwords.js';
import { LOCK_MINUTES, MAX_FAILED_LOGINS } from '../auth/rules.js';
import { User } from '../models/user.js';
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
    const password = req.body?.password;

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      res.set('Retry-After', String(Math.ceil((user.lockedUntil - now) / 1000)));
      throw new ApiError(429, 'ACCOUNT_LOCKED', `Trop d'échecs : réessayez dans ${LOCK_MINUTES} minutes au plus`);
    }
    if (!(await verifyPassword(password, user.passwordHash))) {
      const updated = await User.findOneAndUpdate({ _id: user._id }, { $inc: { failedLogins: 1 } }, { returnDocument: 'after' });
      if (updated && updated.failedLogins >= MAX_FAILED_LOGINS) {
        await User.updateOne(
          { _id: user._id },
          { $set: { failedLogins: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60 * 1000) } },
        );
        logger.activity(ACTIVITIES.LOCKED, { req });
      }
      logger.activity(ACTIVITIES.LOGIN_FAILED, { req, details: { reason: 'wrong_password', during: 'account_delete' } });
      throw new ApiError(400, 'WRONG_PASSWORD', 'Mot de passe incorrect');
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
