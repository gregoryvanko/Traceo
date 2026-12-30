// API des randonnées (lot 4) : « Mes randonnées » (A-70, A-71) et création (A-10).
// Sans compte (lot B7, B-09) : GET ?bbox= , GET /:id et les avis, randonnées PUBLIQUES seulement ; tout le
// reste, export GPX compris, demande un compte (401).
//
//   GET    /api/hikes?sort=           mes randonnées (forme courte). sort (tri au choix, décision de
//                                     Gregory, 14/12/2026) : updated (défaut, modifiée le plus
//                                     récemment d'abord), title (A → Z), distance (la plus longue d'abord).
//                                     Toujours TOUTES les miennes (filtre « zone visible » ?area=
//                                     retiré le 19/12/2026, demande de Gregory).
//   GET    /api/hikes?bbox=ouest,sud,est,nord  traces de la zone visible (demande de Gregory,
//                                     15/12/2026) : mes randonnées, puis les randonnées PUBLIQUES des
//                                     autres (lot B2, B-15), celles de TOUS pour l'admin, dont
//                                     une partie passe dans la zone → { hikes: [{ id, title, owner,
//                                     author, mine, createdAt, distance, ascent, stageCount, line }],
//                                     truncated } (chiffres : Gregory, 23/12/2026). line : trace
//                                     simplifiée [[lon, lat]…]. Les miennes d'abord, puis les plus
//                                     anciennes ; au plus HIKES_BBOX_LIMIT.
//                                     &stages=&distance=&ascent= : <min>,<max> facultatifs (filtres du
//                                     panneau « Sur la carte », Gregory, 22/12/2026, hike-filters.js),
//                                     aussi avec markers=1.
//   GET    /api/hikes?bbox=…&markers=1  icônes sous le zoom 12 (demande de Gregory, 17/12/2026) :
//                                     mêmes randonnées, celles dont le DÉPART est dans la zone →
//                                     les mêmes champs, avec point: [lon, lat] à la place de line ;
//                                     au plus HIKE_MARKERS_LIMIT.
//   POST   /api/hikes                 créer { title, description? } → 201
//   GET    /api/hikes/:id             ouvrir (forme complète) ; une randonnée publique s'ouvre pour tout
//                                     connecté, en lecture (canEdit: false, lot B2, B-13)
//   PATCH  /api/hikes/:id             renommer / modifier { title?, description?, visibility? }.
//                                     visibility 'public' publie, 'private' dépublie (lot B1, B-01 à
//                                     B-03) : une randonnée publique a toujours un titre et une
//                                     description (400 PUBLISH_INCOMPLETE) et une trace (400
//                                     PUBLISH_WITHOUT_TRACK, Gregory, 22/12/2026) ; seul l'auteur publie
//                                     (403 PUBLISH_FORBIDDEN), l'auteur et l'admin dépublient.
//   PUT    /api/hikes/:id/track       enregistrer la trace { waypoints, segments, finalStage } (lot 5,
//                                     sauvegarde automatique A-72 ; le dernier enregistrement gagne) ;
//                                     recalcule les statistiques. Corps limité à TRACK_BODY_LIMIT (5 Mo).
//                                     Lot 7 : un point { stop: 'bivouac', bivouac: <clé> } désigne un
//                                     bivouac existant (son id) ou à créer (clé temporaire) ; la
//                                     réponse donne created { clé ou id envoyé: id retenu }. La position
//                                     d'un bivouac suit son point, pour toutes ses randonnées (si on peut
//                                     le déplacer directement) ; un bivouac créé ou déplacé à moins de
//                                     50 m d'un autre est remplacé par l'existant ; un bivouac PRIVÉ
//                                     retiré et inutilisé ailleurs est supprimé.
//   GET    /api/hikes/:id/gpx?format=&stage=&lang=  export GPX (lot 10, A-64) : format tracks (une
//                                     trk par jour, défaut), segments (une trk, un trkseg par jour) ou
//                                     files (un fichier par jour, en ZIP) ; stage=<n> (à partir de 0) :
//                                     une étape seule. Bivouacs en wpt, aucun POI (Gregory, 16/12/2026).
//                                     Aussi pour la randonnée publique d'un autre (lot B3, B-22).
//   POST   /api/hikes/import?tracks=&name=&lang=  import GPX (lot 10, A-60 à A-63) : corps = le
//                                     fichier brut. Plusieurs traces sans tracks (fichier qui ne vient
//                                     pas de Traceo) → 409
//                                     GPX_CHOICE_REQUIRED avec la liste tracks: [{ index, name,
//                                     distance }] ; tracks=all (fusion, une trace = une étape) ou
//                                     tracks=<index> (une seule). → 201 { hike }.
//   POST   /api/hikes/:id/import?tracks=&name=&lang=  GPX ajouté en étape(s) supplémentaire(s) à la
//                                     fin de la randonnée (Gregory, 18/12/2026) : mêmes règles et
//                                     même 409 que l'import ; → 200 { hike }.
//   GET    /api/hikes/:id/offline?summary=1  ce qu'il faut garder sur l'appareil pour la suivre sans réseau
//                                     (lot C1-5, services/offline-hike.js) → { version, tileCount,
//                                     estimatedBytes, photoCount, photoBytes }, et sans summary : hike (forme
//                                     complète), places (fiches des bivouacs et POI de la zone) et zone
//                                     { minZoom, maxZoom, tiles: [[z, x, y]…] }, tuiles que le client télécharge à
//                                     leur source (GET /api/map). Les miennes et les publiques ; 403
//                                     OFFLINE_FORBIDDEN pour la randonnée privée d'un autre (admin).
//                                     État ensuite : GET /api/account/offline-hikes
//   PUT    /api/hikes/:id/favorite    ajouter la randonnée publique d'un autre à mes favoris (B-41,
//                                     Gregory, 22/12/2026) → { favorite: true } ; sans effet si elle y est
//   DELETE /api/hikes/:id/favorite    la retirer → 204, même si elle n'y est pas ou n'est plus publique.
//                                     Liste : GET /api/account/favorites
//   …/:id/reviews…                    avis (B-30) : voir routes/reviews.js
//   DELETE /api/hikes/:id             supprimer → 204 ; ses bivouacs sont gardés (décision de
//                                     Gregory, 14/12/2026)
//
// Droits : l'auteur et l'administrateur font tout, sur toutes les randonnées (ADM-09 ; décision de
// Gregory, 14/12/2026). Aucune randonnée ne se copie, ni la sienne ni celle d'un autre (trop de
// doublons, décisions de Gregory, 22/12/2026).
// Une randonnée inaccessible répond 404 HIKE_NOT_FOUND, comme une randonnée inexistante, pour ne
// pas révéler son existence. La randonnée PUBLIQUE d'un autre se lit (GET /:id),
// s'exporte en GPX et se met en favori (lot B3) ; toute autre action répond 403 HIKE_READ_ONLY (lot B2).
// Erreurs GPX : 400 GPX_INVALID, GPX_EMPTY, GPX_TOO_LARGE, INVALID_GPX_FORMAT, INVALID_STAGE,
// INVALID_CHOICE, HIKE_WITHOUT_TRACK ; 409 GPX_CHOICE_REQUIRED ; 413 PAYLOAD_TOO_LARGE.
// Erreurs : 400 INVALID_TITLE, INVALID_DESCRIPTION, INVALID_VISIBILITY, PUBLISH_INCOMPLETE,
// PUBLISH_WITHOUT_TRACK, OFFLINE_ZONE_TOO_LARGE, INVALID_SORT,
// INVALID_TRACK, INVALID_BBOX, INVALID_FILTER, FAVORITE_NOT_ALLOWED (la mienne, ou une privée pour l'admin) ; 403 PUBLISH_FORBIDDEN, HIKE_READ_ONLY ; 404 HIKE_NOT_FOUND.
// Forme complète : bivouacs = [{ id, name, lat, lon, creator, pending, communityAt, canMove, otherHikes }] (lot 7) ;
// author = { id, login } (login null : « Utilisateur supprimé », B-06), mine, canEdit (lot B2) ;
// favorite (dans mes favoris, B-41). Pour un
// lecteur, otherHikes est absent : il compterait des randonnées privées.

import express, { Router } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Hike, TITLE_MAX_LENGTH, DESCRIPTION_MAX_LENGTH, VISIBILITIES } from '../models/hike.js';
import { Bivouac } from '../models/bivouac.js';
import { isFavorite, deleteFavoritesOf } from '../models/favorite.js';
import { mountFavoriteRoutes } from './favorites.js';
import { mountReviewRoutes } from './reviews.js';
import { deleteReviewsOf } from '../services/reviews.js';
import { readTrack, trackStats, TRACK_BODY_LIMIT, MAX_WAYPOINTS, MAX_TRACK_POINTS } from '../models/track.js';
import { stageCount } from '../../public/js/stages.js';
import { haversine } from '../../public/js/track-stats.js';
import { moveInHikes } from '../services/bivouac-hikes.js';
import { lineCrossesBbox } from '../services/hike-outline.js';
import { readBbox } from './place-fields.js';
import { readHikeRanges } from './hike-filters.js';
import { findNearPlace, PLACE_MIN_DISTANCE_M } from '../services/place-proximity.js';
import { deletePlace, loginsOf } from '../services/place-actions.js';
import { buildGpxFiles, fileSlug, GPX_CREATOR, GPX_FORMATS, DEFAULT_GPX_FORMAT } from '../../public/js/gpx-export.js';
import { parseGpx, importableLines, linesSummary, planImport, appendPlan, appendBudget, GpxError } from '../services/gpx.js';
import { assertHikeQuota, assertPlaceQuota } from '../services/quotas.js';
import { createZip } from '../services/zip.js';
import { canTakeOffline, offlineHike } from '../services/offline-hike.js';

// Lot 10 : taille maximale d'un fichier GPX importé (choix de Claude, à valider) : une trace de montre
// de plusieurs jours, un point par seconde, pèse 10 à 15 Mo.
export const GPX_BODY_LIMIT = '25mb';
// Un bivouac importé réutilise un bivouac existant (même caché d'un autre, N7) à moins de 50 m
// (décisions de Gregory, 16/12/2026 pour la réutilisation, 18/12/2026 pour 50 m et la communauté).
export const BIVOUAC_REUSE_M = PLACE_MIN_DISTANCE_M;
const IMPORTED_TITLE = { fr: 'Randonnée importée', en: 'Imported hike' };
const readLang = (value) => (value === 'en' ? 'en' : 'fr');

// Nom automatique d'un bivouac qui n'en a pas (le nom est obligatoire, décision de Gregory,
// 18/12/2026, N4) : import GPX d'un point sans nom, ou clé temporaire envoyée sans fiche.
// « <titre de la randonnée> – étape <n> », n = numéro de l'étape qui finit à ce bivouac.
const STAGE_WORD = { fr: 'étape', en: 'stage' };
function autoBivouacName(title, waypoints, w, lang) {
  let n = 0;
  for (const p of waypoints) {
    if (p.stop) n += 1;
    if (p === w) break;
  }
  return `${title} – ${STAGE_WORD[lang]} ${Math.max(1, n)}`.slice(0, 120);
}

// Au-delà, la réponse de la zone visible est tronquée (truncated: true).
export const HIKES_BBOX_LIMIT = 200;
// Icônes des randonnées sous le zoom 12 (?bbox=…&markers=1) : un point par randonnée, plus léger
// qu'une trace, d'où une limite plus haute (validée par Gregory, 17/12/2026).
export const HIKE_MARKERS_LIMIT = 500;

const pointInBbox = ([lon, lat], b) => lon >= b.west && lon <= b.east && lat >= b.south && lat <= b.north;

// Tris de la liste. Le titre est comparé sans tenir compte de la casse ni des accents.
export const SORTS = Object.freeze({
  updated: { sort: { updatedAt: -1 } },
  title: { sort: { title: 1, updatedAt: -1 }, collation: { locale: 'fr', strength: 1 } },
  distance: { sort: { 'stats.distance': -1, updatedAt: -1 } },
});

const notFound = () => new ApiError(404, 'HIKE_NOT_FOUND', 'Randonnée introuvable');

function readTitle(value) {
  const title = typeof value === 'string' ? value.trim() : '';
  if (!title || title.length > TITLE_MAX_LENGTH) {
    throw new ApiError(400, 'INVALID_TITLE', `Titre obligatoire (${TITLE_MAX_LENGTH} caractères au plus)`);
  }
  return title;
}

function readDescription(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.length > DESCRIPTION_MAX_LENGTH) {
    throw new ApiError(400, 'INVALID_DESCRIPTION', `Description de ${DESCRIPTION_MAX_LENGTH} caractères au plus`);
  }
  return value.trim();
}

function readVisibility(value) {
  if (!VISIBILITIES.includes(value)) {
    throw new ApiError(400, 'INVALID_VISIBILITY', `Visibilité inconnue (${VISIBILITIES.join(', ')})`);
  }
  return value;
}

// Une randonnée publique a toujours une trace, de longueur non nulle (B-02, décision de Gregory,
// 22/12/2026) : exigé pour publier, et une randonnée publique ne peut pas perdre la sienne.
function requirePublicTrack(stats) {
  if (!(stats?.distance > 0)) throw new ApiError(400, 'PUBLISH_WITHOUT_TRACK', 'Une randonnée publique doit avoir une trace');
}

const isOwner = (hike, user) => hike.owner.toString() === user.id;

// Peut être mise en favori (B-41) et recevoir un avis de cet utilisateur (B-30).
const isPublicOfOther = (hike, user) => hike.visibility === 'public' && !isOwner(hike, user);

const canEdit = (hike, user) => isOwner(hike, user) || user.role === 'admin';

// Randonnée que l'utilisateur peut LIRE : la sienne, une randonnée publique, toutes pour l'admin.
async function loadReadable(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound();
  const hike = await Hike.findById(req.params.id);
  if (!hike || !(canEdit(hike, req.user) || hike.visibility === 'public')) throw notFound();
  return hike;
}

// Randonnée que l'utilisateur peut MODIFIER : son auteur ou l'administrateur.
async function loadHike(req) {
  const hike = await loadReadable(req);
  if (!canEdit(hike, req.user)) throw new ApiError(403, 'HIKE_READ_ONLY', 'Randonnée publique d\'un autre : lecture seule');
  return hike;
}

// Auteur affiché (B-06) ; login null pour un compte supprimé. logins : Map(id → pseudo).
const authorJSON = (hike, logins) => ({ id: hike.owner.toString(), login: logins.get(hike.owner.toString()) ?? null });

// Bivouacs de la randonnée, pour l'éditeur (lot 7) : position, nom, encore dans ses 24 h (pending) ou
// communautaire, droit de les déplacer (canMove : son créateur pendant 24 h, admin ; sinon le
// déplacement se demande à l'administrateur, décisions de Gregory, 18/12/2026) et nombre d'AUTRES
// randonnées qui les utilisent (otherHikes), parmi celles que l'utilisateur voit : les siennes et les
// publiques, jamais les privées des autres (B-14) ; toutes pour l'admin.
async function bivouacDetails(hike, user) {
  const ids = hike.bivouacs ?? [];
  if (!ids.length) return [];
  const visible = user.role === 'admin' ? {} : { $or: [{ visibility: 'public' }, { owner: new mongoose.Types.ObjectId(user.id) }] };
  const [docs, usage] = await Promise.all([
    Bivouac.find({ _id: { $in: ids } }),
    Hike.aggregate([
      { $match: { bivouacs: { $in: ids }, _id: { $ne: hike._id }, ...visible } },
      { $unwind: '$bivouacs' },
      { $match: { bivouacs: { $in: ids } } },
      { $group: { _id: '$bivouacs', count: { $sum: 1 } } },
    ]),
  ]);
  const counts = new Map(usage.map((u) => [u._id.toString(), u.count]));
  return docs.map((b) => ({ ...b.toSummaryJSON(), canMove: b.canActDirectly(user), otherHikes: counts.get(b._id.toString()) ?? 0 }));
}

async function fullJSON(hike, user) {
  const editable = canEdit(hike, user);
  const [bivouacs, logins, favorite] = await Promise.all([
    editable ? bivouacDetails(hike, user) : readerBivouacs(hike),
    loginsOf([hike.owner]),
    isOwner(hike, user) ? false : isFavorite(user, hike._id),
  ]);
  return { ...hike.toFullJSON(), bivouacs, author: authorJSON(hike, logins), mine: isOwner(hike, user), canEdit: editable, favorite };
}

// Bivouacs d'une randonnée publique pour un lecteur : ceux de moins de 24 h aussi (B-26, décision de
// Gregory, 18/12/2026), sans droit de les déplacer ni nombre de randonnées.
async function readerBivouacs(hike) {
  const docs = await Bivouac.find({ _id: { $in: hike.bivouacs ?? [] } });
  return docs.map((b) => ({ ...b.toSummaryJSON(), canMove: false }));
}

const invalidTrack = (message) => new ApiError(400, 'INVALID_TRACK', message);

// Le propriétaire de la randonnée, pour la règle des 50 m
// (même quand l'administrateur modifie la randonnée d'un autre).
const hikeOwnerUser = (hike) => ({ id: hike.owner.toString(), role: 'user' });

// Rattache les points bivouac de la trace à leurs bivouacs (lot 7). Renvoie { created, moved }
// (created : clé ou id envoyé → id du bivouac retenu ; moved : bivouacs créés ou déplacés, dont
// l'altitude est à demander à BRouter, lot 8) et removed (bivouacs que la randonnée n'utilise plus).
// Règle des 50 m (décision de Gregory, 18/12/2026) : un bivouac créé, ou déplacé, à moins de 50 m d'un
// bivouac existant est remplacé d'office par l'existant (le point de la trace le rejoint).
async function linkBivouacs(hike, waypoints, user, lang = 'fr') {
  const keys = [...new Set(waypoints.filter((w) => w.bivouacKey).map((w) => w.bivouacKey))];
  const lookup = keys.filter((k) => mongoose.isValidObjectId(k));
  const docs = new Map((await Bivouac.find({ _id: { $in: lookup } })).map((b) => [b._id.toString(), b]));
  const known = new Set((hike.bivouacs ?? []).map((id) => id.toString()));
  await assertPlaceQuota(user, keys.filter((k) => !docs.has(k)).length);
  // Un bivouac communautaire (B-23), déjà dans la randonnée, créé par son propriétaire, ou encore
  // caché d'un autre mais repris parce que le point est à moins de 50 m (N7).
  const near50 = (b, w) => haversine([b.lon, b.lat], [w.lon, w.lat]) <= PLACE_MIN_DISTANCE_M;
  const allowed = (b, w) => b.isCommunity || known.has(b._id.toString()) || b.creator.toString() === hike.owner.toString() || near50(b, w);
  const ownerUser = hikeOwnerUser(hike);

  const created = {};
  const idByKey = new Map();
  const moved = new Set();
  const snap = (w, doc) => {
    w.lat = doc.lat;
    w.lon = doc.lon;
  };
  for (const w of waypoints) {
    if (!w.bivouacKey) continue;
    const key = w.bivouacKey;
    let id = idByKey.get(key);
    if (!id) {
      const doc = docs.get(key);
      if (doc) {
        if (!allowed(doc, w)) throw invalidTrack('bivouac inaccessible');
        id = key;
      } else {
        // Clé temporaire, ou bivouac supprimé entre-temps (annuler / rétablir) : le bivouac existant à
        // moins de 50 m (même encore caché d'un autre, N7), sinon un nouveau bivouac au nom automatique,
        // créé par le propriétaire (le site, lui, crée le bivouac par sa fiche avant d'enregistrer).
        const near = await findNearPlace('bivouac', w, ownerUser);
        const doc2 = near ?? await Bivouac.create({
          creator: hike.owner,
          origin: 'track',
          lat: w.lat,
          lon: w.lon,
          name: autoBivouacName(hike.title, waypoints, w, lang),
        });
        id = doc2._id.toString();
        docs.set(id, doc2);
        if (!near) moved.add(id);
        created[key] = id;
      }
      idByKey.set(key, id);
    }
    const doc = docs.get(id);
    if (created[key] === id && !moved.has(id)) snap(w, doc); // bivouac existant repris
    // La position du bivouac suit son point, si l'utilisateur a le droit de le déplacer directement.
    const differs = doc.lat !== w.lat || doc.lon !== w.lon;
    // Bivouac verrouillé (communautaire, d'un autre ou après 24 h) : son point reste sur lui.
    if (!moved.has(id) && differs && !doc.canActDirectly(user)) snap(w, doc);
    if (!moved.has(id) && differs && doc.canActDirectly(user)) {
      const near = await findNearPlace('bivouac', w, ownerUser, { exceptId: doc._id });
      if (near) {
        // Déplacé près d'un autre : ce point rejoint l'existant.
        docs.set(near._id.toString(), near);
        created[id] = near._id.toString();
        snap(w, near);
        w.bivouac = near._id.toString();
        delete w.bivouacKey;
        continue;
      }
      doc.lat = w.lat;
      doc.lon = w.lon;
      await doc.save();
      moved.add(id);
    }
    w.bivouac = id;
    delete w.bivouacKey;
  }
  const refs = [...new Set(waypoints.filter((w) => w.stop === 'bivouac' && w.bivouac).map((w) => w.bivouac.toString()))];
  const removed = [...known].filter((id) => !refs.includes(id));
  hike.bivouacs = refs;
  return { created, removed, moved: [...moved].map((id) => docs.get(id)) };
}

// Lot 8 : altitude BRouter des bivouacs créés ou déplacés (A-51), et un bivouac déplacé l'est pour
// toutes ses AUTRES randonnées (décision de Gregory, 15/12/2026).
async function afterMove(hike, docs, elevationOf, req) {
  await Promise.all(docs.map(async (doc) => {
    const elevation = await elevationOf({ lat: doc.lat, lon: doc.lon }, req);
    await Bivouac.updateOne({ _id: doc._id }, { elevation });
    await moveInHikes(doc._id, { lat: doc.lat, lon: doc.lon }, { exceptHikeId: hike._id });
  }));
}

// Supprime les bivouacs retirés de la randonnée (point redevenu simple ou supprimé) qui ne servent à
// aucune autre randonnée (décision de Gregory, 15/12/2026). Seulement un bivouac encore dans ses 24 h
// que l'utilisateur peut supprimer directement : un bivouac communautaire n'est jamais supprimé
// automatiquement (décisions de Gregory, 18/12/2026). Jamais un bivouac isolé, créé par le menu
// (origin 'list') : il reste, comme quand on supprime une randonnée.
async function cleanBivouacs(ids, user) {
  for (const id of ids) {
    const doc = await Bivouac.findById(id);
    if (!doc || doc.isCommunity || doc.origin === 'list' || !doc.canActDirectly(user)) continue;
    if (await Hike.exists({ bivouacs: doc._id })) continue;
    await deletePlace('bivouac', doc); // avec ses photos (lot 9) et ses demandes
  }
}

// elevationOf(point, req) : altitude BRouter d'un bivouac (services/elevation.js), null si inconnue.
// elevateImport(segments, req) : altitudes BRouter d'une trace importée sans altitude
// (services/gpx-elevation.js), complétées sur place ; renvoie leur nombre. maxPhotos : MAX_PHOTOS.
export function hikesRouter({ logger, elevationOf = async () => null, elevateImport = async () => 0, maxPhotos = 3 }) {
  const router = Router();
  const activity = (req, action, hike, extra = {}) =>
    logger.activity(action, { req, details: { object: 'hike', hikeId: hike._id.toString(), ...extra } });

  router.get('/', async (req, res) => {
    if (req.query.bbox !== undefined) return visibleHikes(req, res);
    if (req.user.visitor) throw new ApiError(401, 'UNAUTHENTICATED', 'Authentification requise');
    const sortName = req.query.sort ?? 'updated';
    const order = typeof sortName === 'string' && Object.hasOwn(SORTS, sortName) ? SORTS[sortName] : null;
    if (!order) throw new ApiError(400, 'INVALID_SORT', `Tri inconnu (${Object.keys(SORTS).join(', ')})`);
    let query = Hike.find({ owner: req.user.id })
      .select('title visibility publishedAt stats reviewStats createdAt updatedAt')
      .sort(order.sort);
    if (order.collation) query = query.collation(order.collation);
    const hikes = await query;
    res.json({ hikes: hikes.map((h) => h.toSummaryJSON()) });
  });

  // Traces de la zone visible. L'emprise enregistrée trie grossièrement ; la trace simplifiée
  // confirme qu'une partie passe vraiment dans la zone.
  // Avec markers=1 (sous le zoom 12, demande de Gregory, 17/12/2026) : seulement le point de
  // départ des randonnées qui partent de la zone visible, sans la trace.
  async function visibleHikes(req, res) {
    const bbox = readBbox(req.query.bbox);
    const markers = req.query.markers === '1';
    const filter = {
      ...readHikeRanges(req.query),
      'outline.south': { $lte: bbox.north },
      'outline.north': { $gte: bbox.south },
      'outline.west': { $lte: bbox.east },
      'outline.east': { $gte: bbox.west },
    };
    const others = { owner: { $ne: req.user.id } };
    if (req.user.role !== 'admin') others.visibility = 'public';
    const limit = markers ? HIKE_MARKERS_LIMIT : HIKES_BBOX_LIMIT;
    const found = [];
    let truncated = false;
    // Les miennes d'abord : celles des autres ne les font jamais sortir de la limite (lot B2).
    const scopes = req.user.visitor ? [{ visibility: 'public' }] : [{ owner: req.user.id }, others];
    for (const scope of scopes) {
      if (truncated) break;
      const cursor = Hike.find({ ...filter, ...scope }).select('title owner createdAt outline stats').sort({ createdAt: 1, _id: 1 }).cursor();
      for await (const hike of cursor) {
        const line = hike.outline?.line;
        const shown = markers ? line?.[0] && pointInBbox(line[0], bbox) : lineCrossesBbox(line, bbox);
        if (!shown) continue;
        if (found.length === limit) {
          truncated = true;
          break;
        }
        found.push(hike);
      }
      await cursor.close();
    }
    const logins = await loginsOf(found.map((h) => h.owner));
    const hikes = found.map((hike) => {
      const { distance, ascent, stageCount: stages } = hike.toSummaryJSON();
      return {
        id: hike._id.toString(),
        // Un ancien front gardé sur un appareil lit ce titre comme du HTML : pas de balise possible.
        title: hike.title.replaceAll('<', '‹'),
        owner: hike.owner.toString(),
        author: authorJSON(hike, logins),
        mine: isOwner(hike, req.user),
        createdAt: hike.createdAt,
        distance,
        ascent,
        stageCount: stages,
        ...(markers ? { point: hike.outline.line[0] } : { line: hike.outline.line }),
      };
    });
    res.json({ hikes, truncated });
  }

  router.post('/', async (req, res) => {
    await assertHikeQuota(req.user);
    const hike = await Hike.create({
      owner: req.user.id,
      title: readTitle(req.body?.title),
      description: readDescription(req.body?.description),
    });
    activity(req, ACTIVITIES.CREATE, hike);
    res.status(201).json({ hike: await fullJSON(hike, req.user) });
  });

  router.get('/:id', async (req, res) => {
    const hike = await loadReadable(req);
    res.json({ hike: await fullJSON(hike, req.user) });
  });

  router.patch('/:id', async (req, res) => {
    const hike = await loadHike(req);
    const body = req.body ?? {};
    if (body.title !== undefined) hike.title = readTitle(body.title);
    if (body.description !== undefined) hike.description = readDescription(body.description);
    const visibility = body.visibility === undefined ? hike.visibility : readVisibility(body.visibility);
    const changed = visibility !== hike.visibility;
    if (changed) {
      // L'administrateur peut dépublier la randonnée d'un autre (ADM-08), jamais la publier à sa place.
      if (visibility === 'public' && !isOwner(hike, req.user)) {
        throw new ApiError(403, 'PUBLISH_FORBIDDEN', 'Seul l\'auteur peut publier sa randonnée');
      }
      hike.visibility = visibility;
      hike.publishedAt = visibility === 'public' ? new Date() : null;
    }
    // Vaut aussi pour une randonnée déjà publique dont on viderait la description (B-02, B-25).
    if (hike.visibility === 'public' && !hike.description?.trim()) {
      throw new ApiError(400, 'PUBLISH_INCOMPLETE', 'Une randonnée publique doit avoir un titre et une description');
    }
    if (changed && visibility === 'public') requirePublicTrack(hike.stats);
    await hike.save();
    if (changed) activity(req, visibility === 'public' ? ACTIVITIES.PUBLISH : ACTIVITIES.UNPUBLISH, hike);
    if (!changed || body.title !== undefined || body.description !== undefined) activity(req, ACTIVITIES.UPDATE, hike);
    res.json({ hike: await fullJSON(hike, req.user) });
  });

  // Le corps de cette route n'est pas lu par le parseur global (1 Mo, voir app.js) : il l'est ici,
  // après le contrôle d'accès, avec une limite plus haute.
  router.put('/:id/track', express.json({ limit: TRACK_BODY_LIMIT }), async (req, res) => {
    const hike = await loadHike(req);
    const { waypoints, segments, finalStage } = readTrack(req.body);
    // Avant de toucher aux bivouacs : un refus ne change rien.
    if (hike.visibility === 'public') requirePublicTrack(trackStats(segments));
    const { created, removed, moved } = await linkBivouacs(hike, waypoints, req.user, readLang(req.query.lang));
    hike.waypoints = waypoints;
    hike.segments = segments;
    hike.finalStage = finalStage;
    hike.stats = { ...trackStats(segments), stageCount: stageCount(waypoints) };
    await hike.save();
    await cleanBivouacs(removed, req.user);
    await afterMove(hike, moved, elevationOf, req);
    activity(req, ACTIVITIES.UPDATE, hike, { part: 'track' });
    res.json({ hike: await fullJSON(hike, req.user), created });
  });

  // ---- GPX (lot 10) -------------------------------------------------------------------------

  router.get('/:id/gpx', async (req, res) => {
    const hike = await loadReadable(req);
    if ((hike.waypoints ?? []).length < 2) throw new ApiError(400, 'HIKE_WITHOUT_TRACK', 'Randonnée sans trace');
    const format = req.query.format ?? DEFAULT_GPX_FORMAT;
    if (!GPX_FORMATS.includes(format)) throw new ApiError(400, 'INVALID_GPX_FORMAT', `Format inconnu (${GPX_FORMATS.join(', ')})`);
    let stage = null;
    if (req.query.stage !== undefined) {
      stage = Number(req.query.stage);
      if (!Number.isInteger(stage) || stage < 0) throw new ApiError(400, 'INVALID_STAGE', 'Étape inconnue');
    }
    const lang = readLang(req.query.lang);
    const docs = await Bivouac.find({ _id: { $in: hike.bivouacs ?? [] } });
    const byId = new Map(docs.map((b) => [b._id.toString(), b]));
    const files = buildGpxFiles(hike.toObject(), byId, { format, stage, lang });
    if (!files) throw new ApiError(400, 'INVALID_STAGE', 'Étape inconnue');

    res.set('Cache-Control', 'no-store');
    if (stage === null && format === 'files') {
      const name = `${fileSlug(hike.title)}.zip`;
      res.set('Content-Type', 'application/zip');
      res.set('Content-Disposition', `attachment; filename="${name}"`);
      res.send(createZip(files));
    } else {
      res.set('Content-Type', 'application/gpx+xml; charset=utf-8');
      res.set('Content-Disposition', `attachment; filename="${files[0].name}"`);
      res.send(files[0].content);
    }
    activity(req, ACTIVITIES.EXPORT, hike, { format: stage === null ? format : 'stage', stage });
  });

  // Fichier GPX reçu (corps brut) → plan d'import (planImport), ou null si la réponse 409
  // « plusieurs traces » est déjà partie. options : budgets de planImport (étape supplémentaire).
  function readImport(req, res, options = {}) {
    const text = typeof req.body === 'string' ? req.body : '';
    if (!text.trim()) throw new ApiError(400, 'GPX_EMPTY', 'Fichier vide');
    let parsed;
    try {
      parsed = parseGpx(text);
    } catch (err) {
      if (err instanceof GpxError) throw new ApiError(400, err.code, err.message);
      throw err;
    }
    const { lines } = importableLines(parsed);
    if (!lines.length) throw new ApiError(400, 'GPX_EMPTY', 'Le fichier ne contient ni trace ni route');

    // Plusieurs traces : fusionner ou n'en garder qu'une (A-62), choix demandé au client.
    let choice = 'all';
    if (req.query.tracks !== undefined && req.query.tracks !== 'all') {
      choice = Number(req.query.tracks);
      if (!Number.isInteger(choice) || choice < 0 || choice >= lines.length) throw new ApiError(400, 'INVALID_CHOICE', 'Trace inconnue');
    } else if (req.query.tracks === undefined && lines.length > 1 && parsed.creator !== GPX_CREATOR) {
      // Un export Traceo est fusionné d'office (choix 12, Gregory, 16/12/2026) ; les autres fichiers
      // demandent le choix.
      res.status(409).json({
        error: { code: 'GPX_CHOICE_REQUIRED', message: 'Plusieurs traces : les fusionner ou en choisir une' },
        tracks: linesSummary(lines),
      });
      return null;
    }

    const fallbackTitle = typeof req.query.name === 'string' ? req.query.name.replace(/\.gpx$/i, '').trim() : '';
    try {
      return planImport(parsed, { choice, fallbackTitle, ...options });
    } catch (err) {
      if (err instanceof GpxError) throw new ApiError(400, err.code, err.message);
      throw err;
    }
  }

  // Bivouacs d'un import : un bivouac existant à moins de BIVOUAC_REUSE_M du wpt (même encore caché
  // d'un autre, N7), sinon un nouveau, posé sur le point de la trace ; sans nom dans le GPX, nom
  // automatique (N4). Les points sont complétés sur place (bivouac) ; renvoie les bivouacs créés.
  async function importBivouacs(waypoints, sources, title, lang, req) {
    const created = [];
    for (const w of waypoints) {
      if (w.bivouacWpt === undefined) continue;
      const source = sources[w.bivouacWpt];
      let best = await findNearPlace('bivouac', source, req.user, { meters: BIVOUAC_REUSE_M });
      if (!best) {
        best = await Bivouac.create({
          creator: req.user.id,
          origin: 'track',
          lat: w.lat,
          lon: w.lon,
          name: source.name || autoBivouacName(title, waypoints, w, lang),
          description: source.description,
          remarks: source.remarks,
        });
        created.push(best);
      }
      w.bivouac = best._id;
      delete w.bivouacWpt;
    }
    return created;
  }

  const elevateCreated = (created, req) => Promise.all(created.map(async (doc) => {
    const elevation = await elevationOf({ lat: doc.lat, lon: doc.lon }, req);
    await Bivouac.updateOne({ _id: doc._id }, { elevation });
  }));

  // Corps = le fichier GPX brut, quel que soit son type déclaré (les navigateurs en donnent de
  // toutes sortes, ou aucun).
  router.post('/import', express.text({ type: () => true, limit: GPX_BODY_LIMIT }), async (req, res) => {
    await assertHikeQuota(req.user);
    const lang = readLang(req.query.lang);
    const plan = readImport(req, res);
    if (!plan) return;
    await assertPlaceQuota(req.user, plan.bivouacs.length);

    // Trace sans altitude (montre, planificateur) : altitudes demandées à BRouter, sans toucher à la
    // géométrie (demande de Gregory, 18/12/2026). Les routes (rte) seront calculées à l'ouverture.
    const elevated = plan.kind === 'track' ? await elevateImport(plan.segments, req) : 0;

    const importTitle = plan.title || IMPORTED_TITLE[lang];
    const created = await importBivouacs(plan.waypoints, plan.bivouacs, importTitle, lang, req);

    const hike = new Hike({
      owner: req.user.id,
      title: importTitle,
      description: plan.description,
      waypoints: plan.waypoints,
      segments: plan.segments,
      finalStage: plan.finalStage,
      bivouacs: [...new Set(plan.waypoints.filter((w) => w.bivouac).map((w) => w.bivouac.toString()))],
      stats: { ...trackStats(plan.segments), stageCount: stageCount(plan.waypoints) },
    });
    await hike.save();
    await elevateCreated(created, req);
    activity(req, ACTIVITIES.IMPORT, hike, { kind: plan.kind, stages: hike.stats.stageCount, bivouacs: hike.bivouacs.length, elevated });
    res.status(201).json({ hike: await fullJSON(hike, req.user) });
  });

  // GPX ajouté en étape(s) supplémentaire(s) à la fin d'une randonnée existante (demande de
  // Gregory, 18/12/2026) : mêmes règles qu'un import (trace d'origine, altitudes, bivouacs, choix
  // entre plusieurs traces) ; le titre et la description de la randonnée ne changent pas.
  router.post('/:id/import', express.text({ type: () => true, limit: GPX_BODY_LIMIT }), async (req, res) => {
    const hike = await loadHike(req);
    const lang = readLang(req.query.lang);
    const existing = {
      waypoints: (hike.waypoints ?? []).map((w) => ({
        lat: w.lat, lon: w.lon, stop: w.stop ?? null, bivouac: w.bivouac ?? undefined, stageName: w.stageName ?? '', stageNote: w.stageNote ?? '',
      })),
      segments: (hike.segments ?? []).map(({ mode, status, coordinates }) => ({ mode, status, coordinates })),
      finalStage: { name: hike.finalStage?.name ?? '', note: hike.finalStage?.note ?? '' },
    };
    const budget = appendBudget(existing);
    if (budget.waypointBudget < 3 || budget.pointBudget < 1000) throw new ApiError(400, 'GPX_TOO_LARGE', 'La randonnée est déjà à sa taille maximale');
    const plan = readImport(req, res, budget);
    if (!plan) return;
    await assertPlaceQuota(req.user, plan.bivouacs.length);

    const elevated = plan.kind === 'track' ? await elevateImport(plan.segments, req) : 0;
    // Une seule étape ajoutée : elle prend le nom du GPX (même règle que le titre d'un import).
    const { waypoints, segments, finalStage, bivouacs } = appendPlan(existing, plan, { stageName: plan.title });
    const points = segments.reduce((n, seg) => n + seg.coordinates.length, 0);
    if (waypoints.length > MAX_WAYPOINTS || points > MAX_TRACK_POINTS) throw new ApiError(400, 'GPX_TOO_LARGE', 'Randonnée trop grande une fois le GPX ajouté');
    const created = await importBivouacs(waypoints, bivouacs, hike.title, lang, req);
    const before = new Set((hike.bivouacs ?? []).map(String));
    hike.waypoints = waypoints;
    hike.segments = segments;
    hike.finalStage = finalStage;
    hike.bivouacs = [...new Set(waypoints.filter((w) => w.bivouac).map((w) => w.bivouac.toString()))];
    hike.stats = { ...trackStats(segments), stageCount: stageCount(waypoints) };
    await hike.save();
    await elevateCreated(created, req);
    activity(req, ACTIVITIES.IMPORT, hike, {
      kind: plan.kind,
      appended: true,
      stages: hike.stats.stageCount,
      bivouacs: hike.bivouacs.filter((id) => !before.has(String(id))).length,
      elevated,
    });
    res.json({ hike: await fullJSON(hike, req.user) });
  });

  // ---- Hors ligne (lot C1-5) --------------------------------------------------------------------

  router.get('/:id/offline', async (req, res) => {
    const hike = await loadReadable(req);
    if (!canTakeOffline(hike, req.user)) throw new ApiError(403, 'OFFLINE_FORBIDDEN', 'Randonnée privée d\'un autre');
    const summary = req.query.summary === '1';
    const plan = await offlineHike(hike, req.user, { maxPhotos, summary });
    if (summary) return res.json(plan);
    activity(req, ACTIVITIES.OFFLINE, hike, { tiles: plan.tileCount, places: plan.places.length });
    return res.json({ ...plan, hike: await fullJSON(hike, req.user) });
  });

  // ---- Favoris (B-41) -------------------------------------------------------------------------

  mountFavoriteRoutes(router, {
    kind: 'hike',
    load: loadReadable,
    allowed: isPublicOfOther,
    notFound,
    activity,
  });

  // ---- Avis (B-30) ----------------------------------------------------------------------------

  mountReviewRoutes(router, { kind: 'hike', load: loadReadable, allowed: isPublicOfOther, logger });

  router.delete('/:id', async (req, res) => {
    const hike = await loadHike(req);
    // Les bivouacs sont gardés, même s'ils ne servent plus à aucune randonnée (décision de Gregory,
    // 14/12/2026).
    await hike.deleteOne();
    await deleteFavoritesOf([hike._id]);
    await deleteReviewsOf([hike._id]);
    activity(req, ACTIVITIES.DELETE, hike);
    res.status(204).end();
  });

  return router;
}
