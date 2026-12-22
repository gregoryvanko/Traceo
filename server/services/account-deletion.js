// Suppression d'un compte et des données qui le concernent (ADM-04, ADM-11 ; lot 11).
// Code commun aux deux suppressions : par l'administrateur (lot 11) et par l'utilisateur lui-même
// (lot 12, T-07), qui suivent les mêmes règles (ADM-08).
//
// Règles (docs/administration.md, ADM-04) :
//   - ses connexions et ses liens envoyés par e-mail sont révoqués EN PREMIER, pour qu'aucune nouvelle
//     requête ne crée de contenu pendant la suppression ;
//   - ses randonnées PRIVÉES sont supprimées ; ses randonnées PUBLIÉES (phase B) sont conservées ;
//   - ses bivouacs PRIVÉS (sans nom) sont supprimés avec leurs photos ; un de ces bivouacs utilisé par
//     la randonnée d'un AUTRE (repris en traçant, ou ancienne copie) : dans cette randonnée, son point
//     devient une fin d'étape sans bivouac (décision de Gregory, 16/12/2026) ;
//   - bivouacs et POI COMMUNAUTAIRES qu'il a créés, et toutes les photos qu'il a envoyées sur des
//     points communautaires, sont CONSERVÉS : ils appartiennent à la communauté et s'affichent
//     « Utilisateur supprimé » (décision de Gregory, 18/12/2026) ;
//   - ses avis sont supprimés et les notes moyennes recalculées (T-07) ;
//   - ses favoris sont supprimés (B-41) ;
//   - ses demandes en attente auprès de l'administrateur sont gardées, anonymes (décision de Gregory,
//     18/12/2026) ;
//   - ses logs sont supprimés ; la suppression elle-même est journalisée sans pseudo ni e-mail, mais
//     avec l'identifiant interne du compte (deletedUserId), pour la relier plus tard à ses contenus
//     publiés conservés (décision de Gregory, 16/12/2026).
// Le compte administrateur ne peut pas être supprimé : il est recréé depuis le .env à chaque démarrage.

import { User } from '../models/user.js';
import { AuthToken, EmailToken } from '../models/auth-token.js';
import { Hike } from '../models/hike.js';
import { Favorite } from '../models/favorite.js';
import { Bivouac } from '../models/bivouac.js';
import { Poi } from '../models/poi.js';
import { deletePhotosOf } from '../models/photo.js';
import { deleteRequestsOf } from '../models/place-request.js';
import { deleteLogsOfUser } from '../models/log.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Review } from '../models/review.js';
import { deleteReviewsBy, deleteReviewsOf } from './reviews.js';
import { detachFromHikes } from './bivouac-hikes.js';
import { communityFilter, pendingFilter } from '../models/place-rights.js';

// Contenu conservé à la suppression du compte : randonnées publiées (phase B), bivouacs et POI
// communautaires. Un point encore dans ses 24 h part avec le compte (décision de Gregory, 18/12/2026,
// N8).
const PRIVATE_HIKE = { visibility: { $ne: 'public' } };

export class AccountDeletionError extends Error {
  constructor(code) {
    super(code === 'ADMIN' ? 'Le compte administrateur ne peut pas être supprimé' : 'Utilisateur introuvable');
    this.name = 'AccountDeletionError';
    this.code = code; // 'NOT_FOUND' | 'ADMIN'
  }
}

// Ce que la suppression effacerait : nombre de randonnées, de bivouacs et de POI encore dans leurs
// 24 h, randonnées d'autres utilisateurs qui perdraient un bivouac, et ce qui reste : bivouacs et POI
// communautaires créés (kept), randonnées publiques (keptHikes). Sert au dialogue de confirmation.
export async function accountFootprint(userId) {
  const [hikes, keptHikes, bivouacIds, pois, keptBivouacs, keptPois, reviews] = await Promise.all([
    Hike.countDocuments({ owner: userId, ...PRIVATE_HIKE }),
    Hike.countDocuments({ owner: userId, visibility: 'public' }),
    Bivouac.distinct('_id', { creator: userId, ...pendingFilter() }),
    Poi.countDocuments({ creator: userId, ...pendingFilter() }),
    Bivouac.countDocuments({ creator: userId, ...communityFilter() }),
    Poi.countDocuments({ creator: userId, ...communityFilter() }),
    Review.countDocuments({ author: userId }),
  ]);
  const otherHikes = bivouacIds.length
    ? await Hike.countDocuments({ owner: { $ne: userId }, bivouacs: { $in: bivouacIds } })
    : 0;
  return { hikes, bivouacs: bivouacIds.length, pois, otherHikes, kept: keptBivouacs + keptPois, keptHikes, reviews };
}

// by : 'admin' (lot 11) ou 'self' (lot 12). req : requête en cours, pour journaliser la suppression
// (l'administrateur qui la fait ; rien pour une suppression par l'utilisateur lui-même).
// Renvoie { hikes, bivouacs, pois, photos, reviews, detachedHikes } (nombres).
export async function deleteAccount(userId, { by, logger, req } = {}) {
  const user = await User.findById(userId);
  if (!user) throw new AccountDeletionError('NOT_FOUND');
  if (user.role === 'admin') throw new AccountDeletionError('ADMIN');
  const id = user._id;

  // 1. Plus aucune connexion possible.
  await Promise.all([AuthToken.deleteMany({ userId: id }), EmailToken.deleteMany({ userId: id })]);

  // 2. Randonnées privées. Ses bivouacs ne sont pas encore touchés.
  // Ses favoris, et ceux des autres sur ces randonnées (B-41) ; ceux sur ses publiques restent.
  const privateIds = await Hike.distinct('_id', { owner: id, ...PRIVATE_HIKE });
  const hikes = await Hike.deleteMany({ owner: id, ...PRIVATE_HIKE });
  await Favorite.deleteMany({ $or: [{ user: id }, { target: { $in: privateIds } }] });
  // Ses avis, et ceux des autres sur ces randonnées (écrits quand elles étaient publiques).
  const reviews = await deleteReviewsBy(id);
  await deleteReviewsOf(privateIds);

  // 3. Bivouacs encore dans leurs 24 h : retirés des randonnées d'autres utilisateurs qui les
  // utilisent (repris en traçant, N7).
  const bivouacs = await Bivouac.find({ creator: id, ...pendingFilter() }).select('_id');
  const bivouacIds = bivouacs.map((b) => b._id);
  const detached = new Set();
  for (const bivouacId of bivouacIds) {
    for (const h of await detachFromHikes(bivouacId)) detached.add(h.id);
  }
  await Bivouac.deleteMany({ _id: { $in: bivouacIds } });

  // 4. POI encore dans leurs 24 h ; les communautaires sont conservés.
  const poiIds = (await Poi.find({ creator: id, ...pendingFilter() }).select('_id')).map((p) => p._id);
  await Poi.deleteMany({ _id: { $in: poiIds } });

  // 5. Photos des bivouacs supprimés, et demandes sur ces bivouacs. Les demandes qu'il a faites sur
  // des points communautaires sont GARDÉES, anonymes (« Utilisateur supprimé ») : l'admin peut encore
  // les traiter (décision de Gregory, 18/12/2026, choix 13 de la PR 64).
  const photos = await deletePhotosOf([...bivouacIds, ...poiIds]);
  await deleteRequestsOf({ places: [...bivouacIds, ...poiIds] });

  // 6. Le compte, puis ses logs (ADM-11).
  await User.deleteOne({ _id: id });
  await deleteLogsOfUser(id);

  const result = { hikes: hikes.deletedCount ?? 0, bivouacs: bivouacIds.length, pois: poiIds.length, photos, reviews, detachedHikes: detached.size };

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
