// Profil public d'un utilisateur (B-40, lot B6), réservé aux connectés jusqu'au lot B7 :
//   GET /api/users/:login                 → { user: { id, login, since, hikes, places } }
//     since : mois d'inscription « AAAA-MM » (le jour n'est pas donné) ; hikes, places : nombre de
//     randonnées publiques, de bivouacs et POI communautaires qu'il a créés
//   GET /api/users/:login/hikes?page=     → { hikes, page, more }, derniers publiés d'abord
//   GET /api/users/:login/places?page=    → { places, page, more }, derniers devenus communautaires d'abord
//     mêmes formes et mêmes pages que GET /api/search (services/public-content.js)
// Le pseudo est lu sans tenir compte des majuscules. Tout compte a un profil, l'administrateur compris,
// même sans rien de public. Jamais l'e-mail, le rôle, la dernière visite, ni le nombre de contenus
// privés ou de moins de 24 h, même pour le titulaire du compte et l'administrateur : chacun voit
// exactement la même chose.
// Erreurs : 400 INVALID_PAGE ; 404 USER_NOT_FOUND (pseudo inconnu ou compte supprimé).

import { Router } from 'express';
import { isValidLogin } from '../auth/rules.js';
import { ApiError } from '../middleware/errors.js';
import { Hike } from '../models/hike.js';
import { Bivouac } from '../models/bivouac.js';
import { Poi } from '../models/poi.js';
import { User } from '../models/user.js';
import { communityFilter } from '../models/place-rights.js';
import { PUBLIC_PAGE_SIZE, PUBLIC_MAX_PAGE, findPublicHikes, findCommunityPlaces } from '../services/public-content.js';

function readPage(value = '1') {
  const page = typeof value === 'string' && /^\d{1,4}$/.test(value) ? Number(value) : 0;
  if (page < 1 || page > PUBLIC_MAX_PAGE) throw new ApiError(400, 'INVALID_PAGE', `page : de 1 à ${PUBLIC_MAX_PAGE}`);
  return page;
}

async function findUser(req) {
  const { login } = req.params;
  const user = isValidLogin(login) ? await User.findOne({ loginLower: login.toLowerCase() }).select('login createdAt') : null;
  if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'Utilisateur introuvable');
  return user;
}

export function usersRouter() {
  const router = Router();

  router.get('/:login', async (req, res) => {
    const user = await findUser(req);
    const places = { creator: user._id, ...communityFilter() };
    const [hikes, bivouacs, pois] = await Promise.all([
      Hike.countDocuments({ owner: user._id, visibility: 'public' }),
      Bivouac.countDocuments(places),
      Poi.countDocuments(places),
    ]);
    res.json({
      user: {
        id: user._id.toString(),
        login: user.login,
        since: user.createdAt.toISOString().slice(0, 7),
        hikes,
        places: bivouacs + pois,
      },
    });
  });

  const list = (kind, find) => router.get(`/:login/${kind}`, async (req, res) => {
    const page = readPage(req.query.page);
    const user = await findUser(req);
    const { items, more } = await find({ by: user._id, skip: (page - 1) * PUBLIC_PAGE_SIZE, user: req.user });
    res.json({ [kind]: items, page, more: more && page < PUBLIC_MAX_PAGE });
  });
  list('hikes', findPublicHikes);
  list('places', findCommunityPlaces);

  return router;
}
