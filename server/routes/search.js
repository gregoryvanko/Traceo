// API de recherche dans le contenu public (lot B4, B-10 et B-11) : randonnées PUBLIQUES (les miennes
// comprises), bivouacs et POI COMMUNAUTAIRES. Jamais une randonnée privée ni un point de moins de 24 h,
// même pour l'administrateur : ses contenus et ceux de tous ont déjà leurs listes. Réservée aux
// connectés ; ouverte aux visiteurs au lot B7.
//
//   GET /api/search?kind=hikes|places&q=&bbox=ouest,sud,est,nord&page=
//     kind : hikes (défaut) ou places (bivouacs et POI ensemble).
//     q : tous les mots doivent être présents (titre et description d'une randonnée, nom d'un bivouac ou
//       d'un POI), sans tenir compte des accents ni des majuscules, sans tolérance aux fautes ; index
//       texte MongoDB, donc par mots entiers (« balcon » ne trouve pas « balcons »).
//     bbox : randonnées dont la trace passe dans la zone, points qui s'y trouvent.
//     Randonnées seulement : stages, distance, ascent = <min>,<max>, bornes comprises, chacune
//       facultative (« 2,4 », « 2, », « ,4 ») ; distance et ascent en mètres ; bivouacs=1 : au moins un.
//     page : à partir de 1, SEARCH_PAGE_SIZE résultats par page, SEARCH_MAX_PAGE pages au plus.
//   → { hikes, page, more } : forme courte d'une randonnée, author { id, login }, mine
//   → { places, page, more } : forme courte d'un bivouac ou d'un POI
//   Ordre : les plus pertinents d'abord avec q ; sinon les plus récents (publication d'une randonnée,
//   passage en communautaire d'un point).
// Erreurs : 400 INVALID_SEARCH (kind, q, page ou bornes), INVALID_BBOX.

import { Router } from 'express';
import { ApiError } from '../middleware/errors.js';
import { Hike } from '../models/hike.js';
import { Bivouac } from '../models/bivouac.js';
import { Poi } from '../models/poi.js';
import { communityFilter } from '../models/place-rights.js';
import { lineCrossesBbox } from '../services/hike-outline.js';
import { loginsOf } from '../services/place-actions.js';
import { textQuery } from '../services/text-search.js';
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

// « min,max », chaque borne facultative → filtre MongoDB, ou null sans borne.
function readRange(value, name) {
  if (value === undefined) return null;
  const match = typeof value === 'string' && /^(\d{1,9}(?:\.\d+)?)?,(\d{1,9}(?:\.\d+)?)?$/.exec(value);
  if (!match) throw invalid(`${name} attendu : min,max`);
  const [min, max] = [match[1], match[2]].map((v) => (v === undefined ? null : Number(v)));
  if (min !== null && max !== null && min > max) throw invalid(`${name} : le minimum dépasse le maximum`);
  if (min === null && max === null) return null;
  return { ...(min === null ? {} : { $gte: min }), ...(max === null ? {} : { $lte: max }) };
}

function hikeFilters(query) {
  const filter = {};
  for (const [name, field] of [['stages', 'stats.stageCount'], ['distance', 'stats.distance'], ['ascent', 'stats.ascent']]) {
    const range = readRange(query[name], name);
    if (range) filter[field] = range;
  }
  if (query.bivouacs === '1') filter['bivouacs.0'] = { $exists: true };
  else if (query.bivouacs !== undefined) throw invalid('bivouacs attendu : 1');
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
    const text = textQuery(q);
    // Texte sans aucun mot (ponctuation seule) : rien ne peut correspondre.
    if (q && !text) return res.json({ [kind]: [], page, more: false });
    const search = { text, bbox, skip: (page - 1) * SEARCH_PAGE_SIZE };
    const { items, more } = kind === 'hikes'
      ? await searchHikes({ ...search, filters, user: req.user })
      : await searchPlaces(search);
    res.json({ [kind]: items, page, more: more && page < SEARCH_MAX_PAGE });
  });

  return router;
}

async function searchHikes({ text, bbox, skip, filters, user }) {
  const filter = { ...filters, visibility: 'public', ...(text ? { $text: text } : {}) };
  if (bbox) {
    // L'emprise trie grossièrement, la trace simplifiée confirme (comme GET /api/hikes?bbox=).
    filter['outline.south'] = { $lte: bbox.north };
    filter['outline.north'] = { $gte: bbox.south };
    filter['outline.west'] = { $lte: bbox.east };
    filter['outline.east'] = { $gte: bbox.west };
  }
  const query = Hike.find(filter)
    .select(`title owner visibility publishedAt stats createdAt updatedAt${bbox ? ' outline' : ''}`)
    .sort({ ...(text ? { score: { $meta: 'textScore' } } : {}), publishedAt: -1, _id: 1 });

  let found;
  if (bbox) {
    found = [];
    let passed = 0;
    const cursor = query.cursor();
    for await (const hike of cursor) {
      if (!lineCrossesBbox(hike.outline?.line, bbox)) continue;
      passed += 1;
      if (passed <= skip) continue;
      found.push(hike);
      if (found.length > SEARCH_PAGE_SIZE) break;
    }
    await cursor.close();
  } else {
    found = await query.skip(skip).limit(SEARCH_PAGE_SIZE + 1);
  }

  const hikes = found.slice(0, SEARCH_PAGE_SIZE);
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
async function searchPlaces({ text, bbox, skip }) {
  const filter = { ...communityFilter(), ...(bbox ? bboxFilter(bbox) : {}), ...(text ? { $text: text } : {}) };
  const end = skip + SEARCH_PAGE_SIZE;
  const lists = await Promise.all([Bivouac, Poi].map((Model) => Model
    .find(filter, text ? { score: { $meta: 'textScore' } } : {})
    .sort({ ...(text ? { score: { $meta: 'textScore' } } : {}), communityAt: -1, _id: 1 })
    .limit(end + 1)));
  const score = (doc) => (text ? doc.get('score') : 0);
  const all = lists.flat().sort((a, b) => score(b) - score(a) || b.communityAt - a.communityAt || (a.id < b.id ? -1 : 1));
  return { more: all.length > end, items: all.slice(skip, end).map((doc) => doc.toSummaryJSON()) };
}
