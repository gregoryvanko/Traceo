// Export des données d'un compte (lot 12, T-07) : une archive ZIP (décision de Gregory, 13/12/2026)
// qui contient
//   - donnees.json : le compte (sans empreinte du mot de passe ni compteurs internes), ses connexions
//     ouvertes (dates seulement, jamais le jeton), ses randonnées complètes, ses bivouacs et POI
//     (fiches complètes), et la liste de leurs photos avec le nom du fichier dans l'archive ;
//   - journal.json : ses lignes du journal (appels, activités, erreurs rattachés à son compte), dont
//     l'adresse IP et le navigateur, données personnelles (droit d'accès, choix de Claude, à valider) ;
//   - gpx/<titre>.gpx : chaque randonnée qui a une trace, au format d'export par défaut (une trk par
//     jour, A-64), avec ses bivouacs en wpt ;
//   - photos/<bivouac|poi>-<id>/<n>.jpg : les photos de ses bivouacs et POI (image réduite, celle que
//     garde Traceo ; l'original n'est pas conservé, lot 9).
// Seuls ses propres contenus y sont : un bivouac d'un autre utilisé par une de ses randonnées
// (copie faite par l'admin) n'est que cité dans le GPX.

import { User } from '../models/user.js';
import { AuthToken } from '../models/auth-token.js';
import { Hike } from '../models/hike.js';
import { Bivouac } from '../models/bivouac.js';
import { Poi } from '../models/poi.js';
import { Photo } from '../models/photo.js';
import { Log } from '../models/log.js';
import { buildGpxFiles, fileSlug } from './gpx.js';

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

function logJSON(entry) {
  const out = { date: iso(entry.date), type: entry.type };
  for (const key of ['method', 'url', 'status', 'durationMs', 'ip', 'userAgent', 'action', 'details', 'errorName']) {
    if (entry[key] !== undefined && entry[key] !== null) out[key] = entry[key];
  }
  return out;
}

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

  const [tokens, hikes, bivouacs, pois, logs] = await Promise.all([
    AuthToken.find({ userId: id }).sort({ createdAt: 1 }),
    Hike.find({ owner: id }).sort({ createdAt: 1, _id: 1 }),
    Bivouac.find({ owner: id }).sort({ createdAt: 1, _id: 1 }),
    Poi.find({ owner: id }).sort({ createdAt: 1, _id: 1 }),
    Log.find({ userId: id }).sort({ date: 1, _id: 1 }).lean(),
  ]);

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
      list.push({ file: name, width: summary.width, height: summary.height, createdAt: iso(summary.createdAt) });
      photoCount += 1;
    }
    photosByParent.set(place._id.toString(), list);
  }

  // GPX : les bivouacs de chaque randonnée, les siens comme ceux d'un autre.
  const bivouacIds = [...new Set(hikes.flatMap((h) => (h.bivouacs ?? []).map((b) => b.toString())))];
  const usedBivouacs = await Bivouac.find({ _id: { $in: bivouacIds } });
  const bivouacsById = new Map(usedBivouacs.map((b) => [b._id.toString(), b]));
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
    visibility: doc.visibility,
    ...(doc.origin ? { origin: doc.origin } : {}),
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
    photos: photosByParent.get(doc._id.toString()) ?? [],
  });

  const data = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    account: {
      id: id.toString(),
      login: user.login,
      role: user.role,
      email: user.email,
      emailVerified: user.emailVerified,
      createdAt: iso(user.createdAt),
      lastLoginAt: iso(user.lastLoginAt),
      cgu: user.cgu?.version ? { version: user.cgu.version, acceptedAt: iso(user.cgu.acceptedAt) } : null,
    },
    // Connexions ouvertes (appareils) : dates seulement, le jeton n'est jamais exporté.
    sessions: tokens.map((t) => ({ createdAt: iso(t.createdAt), lastUsedAt: iso(t.lastUsedAt), expiresAt: iso(t.expiresAt) })),
    hikes: hikesJSON,
    bivouacs: bivouacs.map(placeJSON),
    pois: pois.map(placeJSON),
  };

  files.unshift(
    { name: 'donnees.json', content: `${JSON.stringify(data, null, 2)}\n` },
    { name: 'journal.json', content: `${JSON.stringify(logs.map(logJSON), null, 2)}\n` },
  );

  return {
    files,
    filename: exportFileName(user.login, now),
    counts: { hikes: hikes.length, gpx: gpxCount, bivouacs: bivouacs.length, pois: pois.length, photos: photoCount, logs: logs.length },
  };
}
