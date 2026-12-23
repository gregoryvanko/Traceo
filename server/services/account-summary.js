// Mes chiffres (demande de Gregory, 23/12/2026) : écran « Mon compte », pour le titulaire du compte
// et, sans l'e-mail, pour l'administrateur (GET /api/admin/users/:id/summary). Le profil public (routes/users.js) ne donne que ce qui est public.

import { Hike } from '../models/hike.js';
import { Bivouac } from '../models/bivouac.js';
import { Poi } from '../models/poi.js';
import { Review } from '../models/review.js';
import { pendingFilter } from '../models/place-rights.js';
import { countFavorites } from './favorites.js';

// user : document User. Renvoie :
//   since : mois d'inscription « AAAA-MM », comme sur le profil public ;
//   hikes : { public, private, distance, ascent } (sommes en mètres, publiques et privées ensemble) ;
//   bivouacs, pois : créés par lui, comme dans « Mes enregistrements » ; pending : ceux des deux qui
//     ne sont pas encore publics, d'après leur communityAt (jamais un délai recalculé ici) ;
//   favorites : ceux de la liste des favoris ; reviews : avis qu'il a écrits.
export async function accountSummary(user) {
  const mine = { creator: user._id };
  const [rows, bivouacs, pois, pendingBivouacs, pendingPois, favorites, reviews] = await Promise.all([
    Hike.aggregate([
      { $match: { owner: user._id } },
      { $group: { _id: '$visibility', count: { $sum: 1 }, distance: { $sum: '$stats.distance' }, ascent: { $sum: '$stats.ascent' } } },
    ]),
    Bivouac.countDocuments(mine),
    Poi.countDocuments(mine),
    Bivouac.countDocuments({ ...mine, ...pendingFilter() }),
    Poi.countDocuments({ ...mine, ...pendingFilter() }),
    countFavorites(user._id),
    Review.countDocuments({ author: user._id }),
  ]);
  const hikes = { public: 0, private: 0, distance: 0, ascent: 0 };
  for (const row of rows) {
    hikes[row._id === 'public' ? 'public' : 'private'] += row.count;
    hikes.distance += row.distance;
    hikes.ascent += row.ascent;
  }
  return {
    since: user.createdAt.toISOString().slice(0, 7),
    hikes,
    bivouacs,
    pois,
    pending: pendingBivouacs + pendingPois,
    favorites,
    reviews,
  };
}
