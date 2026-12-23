// Lecture du contenu public, par pages : randonnées PUBLIQUES, bivouacs et POI COMMUNAUTAIRES. Commun à la
// recherche (routes/search.js, lot B4) et au profil public (routes/users.js, lot B6). Jamais une
// randonnée privée ni un point de moins de 24 h, quel que soit le demandeur.
//
//   patterns : mots cherchés (text-search.js) ; bbox : zone ; skip : résultats à passer ;
//   kinds : sortes de points (« bivouac » ou type de POI), toutes par défaut ;
//   by : _id (ObjectId) de l'auteur ou du créateur ; filters : autres filtres d'une randonnée.
//   → { items, more } : PUBLIC_PAGE_SIZE formes courtes au plus.

import { Hike } from '../models/hike.js';
import { Bivouac } from '../models/bivouac.js';
import { Poi, POI_TYPES } from '../models/poi.js';
import { communityFilter } from '../models/place-rights.js';
import { bboxFilter } from '../routes/place-fields.js';
import { lineCrossesBbox } from './hike-outline.js';
import { loginsOf } from './place-actions.js';
import { textFilter, textRank } from './text-search.js';

export const PUBLIC_PAGE_SIZE = 50;
export const PUBLIC_MAX_PAGE = 20;
export const PLACE_KINDS = Object.freeze(['bivouac', ...POI_TYPES]);

// Pertinence calculée puis tri ; sans texte, tous à égalité.
const ranked = (filter, patterns, field, sort) => [
  { $match: filter },
  { $addFields: { rank: patterns.length ? textRank(patterns, field) : { $literal: 0 } } },
  { $sort: { rank: -1, ...sort, _id: 1 } },
];

export async function findPublicHikes({ patterns = [], bbox = null, skip = 0, filters = {}, by, user }) {
  const filter = { ...filters, ...(by ? { owner: by } : {}), visibility: 'public', ...textFilter(patterns, ['title', 'description']) };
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
      if (found.length > PUBLIC_PAGE_SIZE) break;
    }
    await cursor.close();
  } else {
    found = await Hike.aggregate([...stages, { $skip: skip }, { $limit: PUBLIC_PAGE_SIZE + 1 }]);
  }

  const hikes = found.slice(0, PUBLIC_PAGE_SIZE).map((plain) => Hike.hydrate(plain));
  const logins = await loginsOf(hikes.map((h) => h.owner));
  return {
    more: found.length > PUBLIC_PAGE_SIZE,
    items: hikes.map((hike) => {
      const id = hike.owner.toString();
      return { ...hike.toSummaryJSON(), author: { id, login: logins.get(id) ?? null }, mine: id === user.id };
    }),
  };
}

// Deux collections, un seul classement : chacune donne ses premiers résultats jusqu'à la page demandée.
export async function findCommunityPlaces({ patterns = [], bbox = null, skip = 0, by, kinds = PLACE_KINDS }) {
  const filter = { ...communityFilter(), ...(by ? { creator: by } : {}), ...(bbox ? bboxFilter(bbox) : {}), ...textFilter(patterns, ['name']) };
  const end = skip + PUBLIC_PAGE_SIZE;
  const types = POI_TYPES.filter((type) => kinds.includes(type));
  const sources = [
    ...(kinds.includes('bivouac') ? [[Bivouac, filter]] : []),
    ...(types.length ? [[Poi, { ...filter, type: { $in: types } }]] : []),
  ];
  const lists = await Promise.all(sources.map(async ([Model, match]) => {
    const found = await Model.aggregate([...ranked(match, patterns, 'name', { communityAt: -1 }), { $limit: end + 1 }]);
    return found.map((plain) => ({ rank: plain.rank, doc: Model.hydrate(plain) }));
  }));
  const all = lists.flat().sort((a, b) => b.rank - a.rank || b.doc.communityAt - a.doc.communityAt || (a.doc.id < b.doc.id ? -1 : 1));
  return { more: all.length > end, items: all.slice(skip, end).map(({ doc }) => doc.toSummaryJSON()) };
}
