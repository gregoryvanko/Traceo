// Suppression d'un compte et des données qui le concernent (ADM-04, ADM-11 ; lot 11).
// Code commun aux deux suppressions : par l'administrateur (lot 11) et par l'utilisateur lui-même
// (lot 12, T-07), qui suivent les mêmes règles (ADM-08).
//
// Règles (docs/administration.md, ADM-04) :
//   - ses connexions et ses liens envoyés par e-mail sont révoqués EN PREMIER, pour qu'aucune nouvelle
//     requête ne crée de contenu pendant la suppression ;
//   - ses randonnées, bivouacs et POI PRIVÉS sont supprimés, avec leurs photos (les photos suivent leur
//     contenu, lot 9). En phase A tout est privé : tout est donc supprimé (choix de Claude, à valider) ;
//   - ses contenus PUBLIÉS (phase B) sont conservés tels quels : leur auteur n'existant plus, ils
//     s'afficheront « Utilisateur supprimé » ;
//   - un de ses bivouacs utilisé par la randonnée d'un AUTRE (en phase A : une copie faite par
//     l'administrateur) suit la règle de « Mes bivouacs » : dans cette randonnée, son point devient une
//     fin d'étape sans bivouac (choix de Claude, à valider) ;
//   - ses logs sont supprimés ; la suppression elle-même est journalisée sans pseudo ni e-mail, mais
//     avec l'identifiant interne du compte (deletedUserId), pour la relier plus tard à ses contenus
//     publiés conservés (décision de Gregory, 16/12/2026).
// Le compte administrateur ne peut pas être supprimé : il est recréé depuis le .env à chaque démarrage.

import { User } from '../models/user.js';
import { AuthToken, EmailToken } from '../models/auth-token.js';
import { Hike } from '../models/hike.js';
import { Bivouac } from '../models/bivouac.js';
import { Poi } from '../models/poi.js';
import { deletePhotosOf } from '../models/photo.js';
import { deleteLogsOfUser } from '../models/log.js';
import { ACTIVITIES } from '../logging/logger.js';
import { detachFromHikes } from './bivouac-hikes.js';

// Contenu conservé à la suppression du compte : ce qui est publié (phase B).
const PRIVATE = { visibility: { $ne: 'public' } };

export class AccountDeletionError extends Error {
  constructor(code) {
    super(code === 'ADMIN' ? 'Le compte administrateur ne peut pas être supprimé' : 'Utilisateur introuvable');
    this.name = 'AccountDeletionError';
    this.code = code; // 'NOT_FOUND' | 'ADMIN'
  }
}

// Ce que la suppression effacerait : nombre de randonnées, bivouacs, POI et photos privés, et
// randonnées d'autres utilisateurs qui perdraient un bivouac. Sert au dialogue de confirmation.
export async function accountFootprint(userId) {
  const [hikes, bivouacIds, pois] = await Promise.all([
    Hike.countDocuments({ owner: userId, ...PRIVATE }),
    Bivouac.distinct('_id', { owner: userId, ...PRIVATE }),
    Poi.countDocuments({ owner: userId, ...PRIVATE }),
  ]);
  const otherHikes = bivouacIds.length
    ? await Hike.countDocuments({ owner: { $ne: userId }, bivouacs: { $in: bivouacIds } })
    : 0;
  return { hikes, bivouacs: bivouacIds.length, pois, otherHikes };
}

// by : 'admin' (lot 11) ou 'self' (lot 12). req : requête en cours, pour journaliser la suppression
// (l'administrateur qui la fait ; rien pour une suppression par l'utilisateur lui-même).
// Renvoie { hikes, bivouacs, pois, photos, detachedHikes } (nombres).
export async function deleteAccount(userId, { by, logger, req } = {}) {
  const user = await User.findById(userId);
  if (!user) throw new AccountDeletionError('NOT_FOUND');
  if (user.role === 'admin') throw new AccountDeletionError('ADMIN');
  const id = user._id;

  // 1. Plus aucune connexion possible.
  await Promise.all([AuthToken.deleteMany({ userId: id }), EmailToken.deleteMany({ userId: id })]);

  // 2. Randonnées privées. Ses bivouacs ne sont pas encore touchés.
  const hikes = await Hike.deleteMany({ owner: id, ...PRIVATE });

  // 3. Bivouacs privés : retirés des randonnées d'autres utilisateurs qui les utilisent encore.
  const bivouacs = await Bivouac.find({ owner: id, ...PRIVATE }).select('_id');
  const bivouacIds = bivouacs.map((b) => b._id);
  const detached = new Set();
  for (const bivouacId of bivouacIds) {
    for (const h of await detachFromHikes(bivouacId)) detached.add(h.id);
  }
  await Bivouac.deleteMany({ _id: { $in: bivouacIds } });

  // 4. POI privés.
  const poiIds = await Poi.distinct('_id', { owner: id, ...PRIVATE });
  await Poi.deleteMany({ _id: { $in: poiIds } });

  // 5. Photos des contenus supprimés.
  const photos = await deletePhotosOf([...bivouacIds, ...poiIds]);

  // 6. Le compte, puis ses logs (ADM-11).
  await User.deleteOne({ _id: id });
  await deleteLogsOfUser(id);

  const result = { hikes: hikes.deletedCount ?? 0, bivouacs: bivouacIds.length, pois: poiIds.length, photos, detachedHikes: detached.size };

  // 7. La suppression reste journalisée, sans pseudo ni e-mail, avec l'identifiant interne du compte
  // (décision de Gregory, 16/12/2026). Il est dans les détails, pas dans userId : la ligne n'est pas
  // rattachée au compte supprimé.
  const details = { object: 'user', by, deletedUserId: id.toString(), ...result };
  if (by === 'self') {
    // L'appel lui-même ne doit pas non plus rester rattaché au compte supprimé (journal des appels).
    if (req) req.user = undefined;
    logger?.activity(ACTIVITIES.USER_DELETED, { details });
  } else {
    logger?.activity(ACTIVITIES.USER_DELETED, { req, details });
  }
  return result;
}
