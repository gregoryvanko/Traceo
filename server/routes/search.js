// API de recherche dans le contenu public (lot B4, B-10 et B-11) : randonnées PUBLIQUES (les miennes
// comprises), bivouacs et POI COMMUNAUTAIRES. Jamais une randonnée privée ni un point de moins de 24 h,
// même pour l'administrateur : ses contenus et ceux de tous ont déjà leurs listes. Réservée aux
// connectés ; ouverte aux visiteurs au lot B7.
//
//   GET /api/search?kind=hikes|places&q=&bbox=ouest,sud,est,nord&page=
//     kind : hikes (défaut) ou places (bivouacs et POI ensemble).
//     q : tous les mots doivent être présents, même en partie (« alcon » trouve « balcons »), dans le
//       titre ou la description d'une randonnée, dans le nom d'un bivouac ou d'un POI ; sans tenir
//       compte des accents ni des majuscules, sans tolérance aux fautes (services/text-search.js).
//     bbox : randonnées dont la trace passe dans la zone, points qui s'y trouvent.
//     Randonnées seulement : stages, distance, ascent = <min>,<max> (hike-filters.js) ; bivouacs=1 :
//       au moins un ; rating=<1 à 5> : note moyenne minimale, donc au moins un avis (lot B5).
//     page : à partir de 1, SEARCH_PAGE_SIZE résultats par page, SEARCH_MAX_PAGE pages au plus.
//   → { hikes, page, more } : forme courte d'une randonnée, author { id, login }, mine
//   → { places, page, more } : forme courte d'un bivouac ou d'un POI
//   Ordre : avec q, les mots qui commencent un mot du titre ou du nom d'abord, puis ceux qui y sont
//   ailleurs, puis ceux de la description ; à égalité, ou sans q, les plus récents (publication d'une randonnée,
//   passage en communautaire d'un point).
// Erreurs : 400 INVALID_SEARCH (kind, q, page, bivouacs ou rating), INVALID_FILTER, INVALID_BBOX.

import { Router } from 'express';
import { ApiError } from '../middleware/errors.js';
import { Hike } from '../models/hike.js';
import { Bivouac } from '../models/bivouac.js';
import { Poi } from '../models/poi.js';
import { RATING_MIN, RATING_MAX } from '../models/review.js';
import { communityFilter } from '../models/place-rights.js';
import { lineCrossesBbox } from '../services/hike-outline.js';
import { loginsOf } from '../services/place-actions.js';
import { textPatterns, textFilter, textRank } from '../services/text-search.js';
import { readHikeRanges } from './hike-filters.js';
import { readBbox, bboxFilter } from './place-fields.js';

export const SEARCH_PAGE_SIZE = 50;
export const SEARCH_MAX_PAGE = 20;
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

export function searchRouter() {
  const router = Router();

  router.get('/', async (req, res) => {
    const kind = readKind(req.query.kind);
    const q = readQuery(req.query.q);
    const page = readPage(req.query.page);
    const bbox = req.query.bbox === undefined ? null : readBbox(req.query.bbox);
    const filters = kind === 'hikes' ? hikeFilters(req.query) : {};
    const patterns = textPatterns(q);
    // Texte sans aucun mot (ponctuation seule) : rien ne peut correspondre.
    if (q && !patterns.length) return res.json({ [kind]: [], page, more: false });
    const search = { patterns, bbox, skip: (page - 1) * SEARCH_PAGE_SIZE };
    const { items, more } = kind === 'hikes'
      ? await searchHikes({ ...search, filters, user: req.user })
      : await searchPlaces(search);
    res.json({ [kind]: items, page, more: more && page < SEARCH_MAX_PAGE });
  });

  return router;
}

// Pertinence calculée puis tri ; sans texte, tous à égalité.
const ranked = (filter, patterns, field, sort) => [
  { $match: filter },
  { $addFields: { rank: patterns.length ? textRank(patterns, field) : { $literal: 0 } } },
  { $sort: { rank: -1, ...sort, _id: 1 } },
];

async function searchHikes({ patterns, bbox, skip, filters, user }) {
  const filter = { ...filters, visibility: 'public', ...textFilter(patterns, ['title', 'description']) };
  if (bbox) {
    // L'emprise trie grossièrement, la trace simplifiée confirme (comme GET /api/hikes?bbox=).
    filter['outline.south'] = { $lte: bbox.north };
    filter['outline.north'] = { $gte: bbox.south };
    filter['outline.west'] = { $lte: bbox.east };
    filter['outline.east'] = { $gte: bbox.west };
  }
  // Champs utiles seulement, choisis avant le tri : la trace entière pèserait lourd en mémoire.
  const fields = Object.fromEntries(['title', 'owner', 'visibility', 'publishedAt', 'stats', 'reviewStats', 'createdAt', 'updatedAt', ...(bbox ? ['outline'] : [])].map((f) => [f, 1]));
  const [match, rank, sort] = ranked(filter, patterns, 'title', { publishedAt: -1 });
  const stages = [match, rank, { $project: { ...fields, rank: 1 } }, sort];

  let found;
  if (bbox) {
    found = [];
    let passed = 0;
    const cursor = Hike.aggregate(stages).cursor();
    for await (const hike of cursor) {
      if (!lineCrossesBbox(hike.outline?.line, bbox)) continue;
      passed += 1;
      if (passed <= skip) continue;
      found.push(hike);
      if (found.length > SEARCH_PAGE_SIZE) break;
    }
    await cursor.close();
  } else {
    found = await Hike.aggregate([...stages, { $skip: skip }, { $limit: SEARCH_PAGE_SIZE + 1 }]);
  }

  const hikes = found.slice(0, SEARCH_PAGE_SIZE).map((plain) => Hike.hydrate(plain));
  const logins = await loginsOf(hikes.map((h) => h.owner));
  return {
    more: found.length > SEARCH_PAGE_SIZE,
    items: hikes.map((hike) => {
      const id = hike.owner.toString();
      return { ...hike.toSummaryJSON(), author: { id, login: logins.get(id) ?? null }, mine: id === user.id };
    }),
  };
}

// Deux collections, un seul classement : chacune donne ses premiers résultats jusqu'à la page demandée.
async function searchPlaces({ patterns, bbox, skip }) {
  const filter = { ...communityFilter(), ...(bbox ? bboxFilter(bbox) : {}), ...textFilter(patterns, ['name']) };
  const end = skip + SEARCH_PAGE_SIZE;
  const lists = await Promise.all([Bivouac, Poi].map(async (Model) => {
    const found = await Model.aggregate([...ranked(filter, patterns, 'name', { communityAt: -1 }), { $limit: end + 1 }]);
    return found.map((plain) => ({ rank: plain.rank, doc: Model.hydrate(plain) }));
  }));
  const all = lists.flat().sort((a, b) => b.rank - a.rank || b.doc.communityAt - a.doc.communityAt || (a.doc.id < b.doc.id ? -1 : 1));
  return { more: all.length > end, items: all.slice(skip, end).map(({ doc }) => doc.toSummaryJSON()) };
}
