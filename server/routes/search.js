// API de recherche dans le contenu public (lot B4, B-10 et B-11) : randonnées PUBLIQUES (les miennes
// comprises), bivouacs et POI COMMUNAUTAIRES. Jamais une randonnée privée ni un point de moins de 24 h,
// même pour l'administrateur : ses contenus et ceux de tous ont déjà leurs listes. Ouverte
// aux visiteurs sans compte (lot B7, LP-22).
//
//   GET /api/search?kind=hikes|places&q=&bbox=ouest,sud,est,nord&page=
//     kind : hikes (défaut) ou places (bivouacs et POI ensemble).
//     q : tous les mots doivent être présents, même en partie (« alcon » trouve « balcons »), dans le
//       titre ou la description d'une randonnée, dans le nom d'un bivouac ou d'un POI ; sans tenir
//       compte des accents ni des majuscules, sans tolérance aux fautes (services/text-search.js).
//     bbox : randonnées dont la trace passe dans la zone, points qui s'y trouvent.
//     Randonnées seulement : stages, distance, ascent = <min>,<max> (hike-filters.js) ; bivouacs=1 :
//       au moins un ; rating=<1 à 5> : note moyenne minimale, donc au moins un avis (lot B5).
//     Bivouacs et POI seulement : types=<sorte>[,<sorte>…] parmi bivouac, water, viewpoint, danger ;
//       toutes par défaut.
//     page : à partir de 1, SEARCH_PAGE_SIZE résultats par page, SEARCH_MAX_PAGE pages au plus.
//   → { hikes, page, more } : forme courte d'une randonnée, author { id, login }, mine
//   → { places, page, more } : forme courte d'un bivouac ou d'un POI
//   Ordre : avec q, les mots qui commencent un mot du titre ou du nom d'abord, puis ceux qui y sont
//   ailleurs, puis ceux de la description ; à égalité, ou sans q, les plus récents (publication d'une randonnée,
//   passage en communautaire d'un point).
// Erreurs : 400 INVALID_SEARCH (kind, q, page, bivouacs, rating ou types), INVALID_FILTER, INVALID_BBOX.

import { Router } from 'express';
import { ApiError } from '../middleware/errors.js';
import { RATING_MIN, RATING_MAX } from '../models/review.js';
import { PUBLIC_PAGE_SIZE, PUBLIC_MAX_PAGE, PLACE_KINDS, findPublicHikes, findCommunityPlaces } from '../services/public-content.js';
import { textPatterns } from '../services/text-search.js';
import { readHikeRanges } from './hike-filters.js';
import { readBbox } from './place-fields.js';

export const SEARCH_PAGE_SIZE = PUBLIC_PAGE_SIZE;
export const SEARCH_MAX_PAGE = PUBLIC_MAX_PAGE;
export const SEARCH_TEXT_MAX_LENGTH = 200;

const invalid = (message) => new ApiError(400, 'INVALID_SEARCH', message);

function readKind(value = 'hikes') {
  if (value !== 'hikes' && value !== 'places') throw invalid('kind attendu : hikes ou places');
  return value;
}

function readQuery(value = '') {
  if (typeof value !== 'string' || value.length > SEARCH_TEXT_MAX_LENGTH) {
    throw invalid(`q : ${SEARCH_TEXT_MAX_LENGTH} caractères au plus`);
  }
  return value.trim();
}

function readPage(value = '1') {
  const page = /^\d{1,4}$/.test(value) ? Number(value) : 0;
  if (page < 1 || page > SEARCH_MAX_PAGE) throw invalid(`page : de 1 à ${SEARCH_MAX_PAGE}`);
  return page;
}

function hikeFilters(query) {
  const filter = readHikeRanges(query);
  if (query.bivouacs === '1') filter['bivouacs.0'] = { $exists: true };
  else if (query.bivouacs !== undefined) throw invalid('bivouacs attendu : 1');
  if (query.rating !== undefined) {
    const rating = typeof query.rating === 'string' && /^\d(\.\d)?$/.test(query.rating) ? Number(query.rating) : 0;
    if (rating < RATING_MIN || rating > RATING_MAX) throw invalid(`rating : de ${RATING_MIN} à ${RATING_MAX}`);
    filter['reviewStats.average'] = { $gte: rating };
  }
  return filter;
}

function readPlaceKinds(value) {
  if (value === undefined) return PLACE_KINDS;
  const kinds = typeof value === 'string' ? value.split(',') : [];
  if (!kinds.length || !kinds.every((k) => PLACE_KINDS.includes(k))) throw invalid(`types attendu : ${PLACE_KINDS.join(', ')}`);
  return kinds;
}

export function searchRouter() {
  const router = Router();

  router.get('/', async (req, res) => {
    const kind = readKind(req.query.kind);
    const q = readQuery(req.query.q);
    const page = readPage(req.query.page);
    const bbox = req.query.bbox === undefined ? null : readBbox(req.query.bbox);
    const filters = kind === 'hikes' ? hikeFilters(req.query) : {};
    const kinds = kind === 'places' ? readPlaceKinds(req.query.types) : null;
    const patterns = textPatterns(q);
    // Texte sans aucun mot (ponctuation seule) : rien ne peut correspondre.
    if (q && !patterns.length) return res.json({ [kind]: [], page, more: false });
    const search = { patterns, bbox, skip: (page - 1) * SEARCH_PAGE_SIZE };
    const { items, more } = kind === 'hikes'
      ? await findPublicHikes({ ...search, filters, user: req.user })
      : await findCommunityPlaces({ ...search, kinds });
    res.json({ [kind]: items, page, more: more && page < SEARCH_MAX_PAGE });
  });

  return router;
}
