// Fiche d'un bivouac ou d'un POI (forme complète), commune aux deux API : ce qui dépend de
// l'utilisateur qui la lit (décisions de Gregory, 18/12/2026) :
//   creator : { id, login } (login null : « Utilisateur supprimé ») ;
//   canEdit / canMove / canDelete : agir directement (créateur pendant 24 h, admin ; sinon, demander
//   à l'administrateur) ;
//   requests : demandes en attente sur ce point (mine : faite par moi) ;
//   photos : avec mine (envoyée par moi) et canDelete (la retirer directement) ;
//   photoLimit : MAX_PHOTOS ;
//   favorite : dans mes favoris ; canFavorite : peut l'être (B-41 : communautaire, créé par un autre).

import { photosFor } from '../models/photo.js';
import { requestsOf } from '../models/place-request.js';
import { loginsOf } from '../services/place-actions.js';
import { isFavorite } from '../models/favorite.js';
import { canFavoritePlace } from './favorites.js';

export async function placeSheet(doc, user, { maxPhotos, extra = {} } = {}) {
  const [photos, requests, favorite] = await Promise.all([photosFor(doc._id, user), requestsOf(doc._id), isFavorite(user, doc._id)]);
  const logins = await loginsOf([doc.creator]);
  const direct = doc.canActDirectly(user);
  return {
    ...doc.toFullJSON(),
    ...extra,
    creator: doc.creatorJSON(logins),
    canEdit: direct,
    canMove: direct,
    canDelete: direct,
    requests: requests.map((r) => r.toSummaryJSON(user)),
    photos,
    photoLimit: maxPhotos,
    favorite,
    canFavorite: canFavoritePlace(doc, user),
  };
}
