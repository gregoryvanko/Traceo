// Lecture des favoris (B-41), pour la liste de « Mes enregistrements » et l'export du compte.
//
// Une randonnée redevenue privée n'est plus montrée, mais son favori est gardé : elle réapparaît si elle
// est publiée à nouveau. Un point communautaire le reste toujours ; supprimé, son favori l'est aussi.

import { Hike } from '../models/hike.js';
import { Bivouac } from '../models/bivouac.js';
import { Poi } from '../models/poi.js';
import { Favorite } from '../models/favorite.js';
import { communityFilter } from '../models/place-rights.js';
import { loginsOf } from './place-actions.js';

const SOURCES = {
  hike: { find: (ids) => Hike.find({ _id: { $in: ids }, visibility: 'public' }).select('title owner visibility publishedAt stats reviewStats createdAt updatedAt'), by: 'owner' },
  bivouac: { find: (ids) => Bivouac.find({ _id: { $in: ids }, ...communityFilter() }), by: 'creator' },
  poi: { find: (ids) => Poi.find({ _id: { $in: ids }, ...communityFilter() }), by: 'creator' },
};

// Favoris visibles, derniers ajoutés d'abord : forme courte du contenu, avec
//   kind : 'hike', 'bivouac' ou le type du POI ('water', 'viewpoint', 'danger') ;
//   author : { id, login } de son auteur ou créateur (login null : compte supprimé) ; addedAt.
export async function listFavorites(userId) {
  const favorites = await Favorite.find({ user: userId }).sort({ createdAt: -1, _id: -1 });
  const found = new Map();
  await Promise.all(Object.entries(SOURCES).map(async ([kind, source]) => {
    const ids = favorites.filter((f) => f.kind === kind).map((f) => f.target);
    if (!ids.length) return;
    for (const doc of await source.find(ids)) found.set(doc._id.toString(), { doc, by: doc[source.by] });
  }));
  const logins = await loginsOf([...found.values()].map(({ by }) => by));
  return favorites.flatMap((f) => {
    const item = found.get(f.target.toString());
    if (!item) return [];
    const id = item.by?.toString() ?? null;
    return [{ kind: f.kind, ...item.doc.toSummaryJSON(), author: { id, login: logins.get(id) ?? null }, addedAt: f.createdAt }];
  });
}

// Nombre de favoris visibles : exactement ceux que donne listFavorites, sans charger les contenus.
export async function countFavorites(userId) {
  const favorites = await Favorite.find({ user: userId }).select('kind target').lean();
  const idsOf = (kind) => ({ _id: { $in: favorites.filter((f) => f.kind === kind).map((f) => f.target) } });
  const counts = await Promise.all([
    Hike.countDocuments({ ...idsOf('hike'), visibility: 'public' }),
    Bivouac.countDocuments({ ...idsOf('bivouac'), ...communityFilter() }),
    Poi.countDocuments({ ...idsOf('poi'), ...communityFilter() }),
  ]);
  return counts.reduce((sum, count) => sum + count, 0);
}
