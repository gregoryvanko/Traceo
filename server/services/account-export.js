// Export des données d'un compte (lot 12, T-07) : une archive ZIP (décision de Gregory, 13/12/2026)
// qui contient
//   - donnees.json : le compte (sans empreinte du mot de passe ni compteurs internes), ses connexions
//     ouvertes (dates seulement, jamais le jeton), ses randonnées complètes, les bivouacs et POI
//     qu'il a CRÉÉS et les bivouacs utilisés par ses randonnées (fiches complètes, createdByMe), et la
//     liste de leurs photos avec le nom du fichier dans l'archive (décision de Gregory, 18/12/2026) ;
//     Ses favoris (B-41) : sorte, titre ou nom, auteur et date d'ajout, sans les randonnées redevenues privées ;
//     Ses avis (B-30), avec le titre ou le nom du contenu visé (null si la randonnée n'est plus publique) ;
//   - pas de journal : les logs ne sont pas exportés ; ils restent fournis sur demande à
//     l'administrateur (décision de Gregory, 17/12/2026) ;
//   - gpx/<titre>.gpx : chaque randonnée qui a une trace, au format d'export par défaut (une trk par
//     jour, A-64), avec ses bivouacs en wpt ;
//   - photos/<bivouac|poi>-<id>/<n>.jpg : toutes les photos de ces bivouacs et POI, y compris celles
//     envoyées par d'autres (mine : envoyée par lui) (image réduite, celle que garde Traceo ;
//     l'original n'est pas conservé, lot 9). Bivouacs et POI étant communautaires, l'archive contient
//     donc aussi des contenus d'autres utilisateurs (choix de Claude, à valider).

import { User } from '../models/user.js';
import { AuthToken } from '../models/auth-token.js';
import { Hike } from '../models/hike.js';
import { listFavorites } from './favorites.js';
import { Bivouac } from '../models/bivouac.js';
import { Poi } from '../models/poi.js';
import { Review } from '../models/review.js';
import { Photo } from '../models/photo.js';
import { buildGpxFiles, fileSlug } from '../../public/js/gpx-export.js';

export const EXPORT_FORMAT = 'traceo-account-export';
export const EXPORT_VERSION = 1;

export class AccountExportError extends Error {
  constructor() {
    super('Utilisateur introuvable');
    this.name = 'AccountExportError';
    this.code = 'NOT_FOUND';
  }
}

// Nom unique dans l'archive : « nom.gpx », puis « nom-2.gpx »…
function uniqueName(used, base, extension) {
  let name = `${base}${extension}`;
  for (let n = 2; used.has(name); n += 1) name = `${base}-${n}${extension}`;
  used.add(name);
  return name;
}

const iso = (date) => (date instanceof Date ? date.toISOString() : date ?? null);

// Nom de l'archive : traceo-<pseudo>-<AAAA-MM-JJ>.zip.
export function exportFileName(login, date = new Date()) {
  return `traceo-${fileSlug(login, 'compte')}-${date.toISOString().slice(0, 10)}.zip`;
}

// Renvoie { files: [{ name, content }], filename, counts }. lang : langue des noms d'étapes par
// défaut dans les GPX.
export async function buildAccountExport(userId, { lang = 'fr', now = new Date() } = {}) {
  const user = await User.findById(userId);
  if (!user) throw new AccountExportError();
  const id = user._id;

  const [tokens, hikes, pois] = await Promise.all([
    AuthToken.find({ userId: id }).sort({ createdAt: 1 }),
    Hike.find({ owner: id }).sort({ createdAt: 1, _id: 1 }),
    Poi.find({ creator: id }).sort({ createdAt: 1, _id: 1 }),
  ]);
  // Bivouacs : ceux qu'il a créés et ceux de ses randonnées.
  const usedIds = [...new Set(hikes.flatMap((h) => (h.bivouacs ?? []).map((b) => b.toString())))];
  const bivouacs = await Bivouac.find({ $or: [{ creator: id }, { _id: { $in: usedIds } }] }).sort({ createdAt: 1, _id: 1 });

  const files = [];

  // Photos : une à la fois, pour ne pas charger toutes les images d'un coup.
  const photosByParent = new Map();
  const places = [...bivouacs.map((b) => ['bivouac', b]), ...pois.map((p) => ['poi', p])];
  let photoCount = 0;
  for (const [kind, place] of places) {
    const list = [];
    const summaries = await Photo.find({ parent: place._id }, { image: 0, thumb: 0 }).sort({ createdAt: 1, _id: 1 });
    for (const [index, summary] of summaries.entries()) {
      const photo = await Photo.findById(summary._id, { image: 1 });
      if (!photo) continue; // supprimée entre-temps
      const name = `photos/${kind}-${place._id}/${index + 1}.jpg`;
      files.push({ name, content: photo.image, store: true });
      list.push({ file: name, width: summary.width, height: summary.height, createdAt: iso(summary.createdAt), mine: summary.owner.toString() === id.toString() });
      photoCount += 1;
    }
    photosByParent.set(place._id.toString(), list);
  }

  // GPX : les bivouacs de chaque randonnée, créés par lui ou par d'autres.
  const bivouacsById = new Map(bivouacs.map((b) => [b._id.toString(), b]));
  const usedNames = new Set();
  const hikesJSON = [];
  let gpxCount = 0;
  for (const hike of hikes) {
    const json = { ...hike.toFullJSON(), gpx: null };
    if ((hike.waypoints ?? []).length >= 2) {
      const [gpx] = buildGpxFiles(hike.toObject(), bivouacsById, { lang, time: now });
      const name = uniqueName(usedNames, `gpx/${fileSlug(hike.title)}`, '.gpx');
      files.push({ name, content: gpx.content });
      json.gpx = name;
      gpxCount += 1;
    }
    hikesJSON.push(json);
  }

  const placeJSON = (doc) => ({
    ...doc.toFullJSON(),
    createdByMe: doc.creator.toString() === id.toString(),
    ...(doc.origin ? { origin: doc.origin } : {}),
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
    photos: photosByParent.get(doc._id.toString()) ?? [],
  });

  const favorites = await listFavorites(id);
  const reviews = await Review.find({ author: id }).sort({ createdAt: 1, _id: 1 });
  const reviewed = reviews.map((r) => r.target);
  const [reviewedHikes, reviewedBivouacs] = await Promise.all([
    Hike.find({ _id: { $in: reviewed }, visibility: 'public' }).select('title'),
    Bivouac.find({ _id: { $in: reviewed } }).select('name'),
  ]);
  const reviewedTitles = new Map([...reviewedHikes, ...reviewedBivouacs].map((d) => [d._id.toString(), d.title ?? d.name]));

  const data = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    account: {
      id: id.toString(),
      login: user.login,
      role: user.role,
      email: user.email,
      helpSeen: [...(user.helpSeen ?? [])],
      emailVerified: user.emailVerified,
      createdAt: iso(user.createdAt),
      lastLoginAt: iso(user.lastLoginAt),
      cgu: user.cgu?.version ? { version: user.cgu.version, acceptedAt: iso(user.cgu.acceptedAt) } : null,
    },
    // Connexions ouvertes (appareils) : dates seulement, le jeton n'est jamais exporté.
    sessions: tokens.map((t) => ({ createdAt: iso(t.createdAt), lastUsedAt: iso(t.lastUsedAt), expiresAt: iso(t.expiresAt) })),
    hikes: hikesJSON,
    favorites: favorites.map((f) => ({ id: f.id, kind: f.kind, title: f.title ?? f.name, author: f.author.login, addedAt: iso(f.addedAt) })),
    reviews: reviews.map((r) => ({
      kind: r.kind,
      id: r.target.toString(),
      title: reviewedTitles.get(r.target.toString()) ?? null,
      rating: r.rating,
      comment: r.comment,
      visitedOn: r.visitedOn ?? null,
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
    })),
    bivouacs: bivouacs.map(placeJSON),
    pois: pois.map(placeJSON),
  };

  files.unshift({ name: 'donnees.json', content: `${JSON.stringify(data, null, 2)}\n` });

  return {
    files,
    filename: exportFileName(user.login, now),
    counts: { hikes: hikes.length, gpx: gpxCount, bivouacs: bivouacs.length, pois: pois.length, photos: photoCount },
  };
}
