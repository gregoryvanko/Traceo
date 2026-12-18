// API des randonnées (lot 4) : « Mes randonnées » (A-70, A-71) et création (A-10).
// Réservée aux utilisateurs connectés (pas dans PUBLIC_ROUTES ; la lecture publique arrive en phase B).
//
//   GET    /api/hikes?sort=           mes randonnées (forme courte). sort (tri au choix, décision de
//                                     Gregory, 14/12/2026) : updated (défaut, modifiée le plus
//                                     récemment d'abord), title (A → Z), distance (la plus longue d'abord)
//   GET    /api/hikes?bbox=ouest,sud,est,nord  traces de la zone visible (demande de Gregory,
//                                     15/12/2026) : mes randonnées, celles de TOUS pour l'admin, dont
//                                     une partie passe dans la zone → { hikes: [{ id, title, owner,
//                                     createdAt, line }], truncated }. line : trace simplifiée
//                                     [[lon, lat]…]. Les plus anciennes d'abord ; au plus BBOX_LIMIT.
//   GET    /api/hikes?bbox=…&markers=1  icônes sous le zoom 12 (demande de Gregory, 17/12/2026) :
//                                     mêmes randonnées, celles dont le DÉPART est dans la zone →
//                                     { hikes: [{ id, title, createdAt, point: [lon, lat] }], truncated } ;
//                                     au plus HIKE_MARKERS_LIMIT.
//   POST   /api/hikes                 créer { title, description? } → 201
//   GET    /api/hikes/:id             ouvrir (forme complète)
//   PATCH  /api/hikes/:id             renommer / modifier { title?, description? }
//   POST   /api/hikes/:id/duplicate   dupliquer { title? } → 201 ; la copie PARTAGE les bivouacs de
//                                     l'original (décision de Gregory, 14/12/2026)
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
//   POST   /api/hikes/import?tracks=&name=&lang=  import GPX (lot 10, A-60 à A-63) : corps = le
//                                     fichier brut. Plusieurs traces sans tracks (fichier qui ne vient
//                                     pas de Traceo) → 409
//                                     GPX_CHOICE_REQUIRED avec la liste tracks: [{ index, name,
//                                     distance }] ; tracks=all (fusion, une trace = une étape) ou
//                                     tracks=<index> (une seule). → 201 { hike }.
//   DELETE /api/hikes/:id             supprimer → 204 ; ses bivouacs sont gardés (décision de
//                                     Gregory, 14/12/2026)
//
// Droits : l'auteur et l'administrateur font tout, sur toutes les randonnées (ADM-09 ; décision de
// Gregory, 14/12/2026). Une copie faite par l'administrateur lui appartient.
// Une randonnée inaccessible répond 404 HIKE_NOT_FOUND, comme une randonnée inexistante, pour ne
// pas révéler son existence.
// Erreurs GPX : 400 GPX_INVALID, GPX_EMPTY, GPX_TOO_LARGE, INVALID_GPX_FORMAT, INVALID_STAGE,
// INVALID_CHOICE, HIKE_WITHOUT_TRACK ; 409 GPX_CHOICE_REQUIRED ; 413 PAYLOAD_TOO_LARGE.
// Erreurs : 400 INVALID_TITLE, INVALID_DESCRIPTION, INVALID_SORT, INVALID_TRACK, INVALID_BBOX ; 404 HIKE_NOT_FOUND.
// Forme complète : bivouacs = [{ id, name, lat, lon, creator, pending, communityAt, canMove, otherHikes }] (lot 7).

import express, { Router } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Hike, TITLE_MAX_LENGTH, DESCRIPTION_MAX_LENGTH } from '../models/hike.js';
import { Bivouac } from '../models/bivouac.js';
import { readTrack, trackStats, TRACK_BODY_LIMIT } from '../models/track.js';
import { stageCount } from '../../public/js/stages.js';
import { haversine } from '../../public/js/track-stats.js';
import { moveInHikes } from '../services/bivouac-hikes.js';
import { lineCrossesBbox } from '../services/hike-outline.js';
import { readBbox } from './place-fields.js';
import { findNearPlace, PLACE_MIN_DISTANCE_M } from '../services/place-proximity.js';
import { deletePlace } from '../services/place-actions.js';
import { buildGpxFiles, parseGpx, GPX_CREATOR, importableLines, importTrackLines, IMPORT_ROUTE_SIMPLIFY_M, linesSummary, planImport, fileSlug, GpxError, GPX_FORMATS, DEFAULT_GPX_FORMAT } from '../services/gpx.js';
import { createZip } from '../services/zip.js';
import { MAX_ROUTED_LEGS, pairCount } from '../services/gpx-routing.js';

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

const isOwner = (hike, user) => hike.owner.toString() === user.id;

// Charge la randonnée si l'utilisateur y a droit : son auteur ou l'administrateur.
async function loadHike(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound();
  const hike = await Hike.findById(req.params.id);
  if (!hike) throw notFound();
  if (isOwner(hike, req.user) || req.user.role === 'admin') return hike;
  throw notFound();
}

// Bivouacs de la randonnée, pour l'éditeur (lot 7) : position, nom, encore dans ses 24 h (pending) ou
// communautaire, droit de les déplacer (canMove : son créateur pendant 24 h, admin ; sinon le
// déplacement se demande à l'administrateur, décisions de Gregory, 18/12/2026) et nombre d'AUTRES
// randonnées qui les utilisent (otherHikes).
async function bivouacDetails(hike, user) {
  const ids = hike.bivouacs ?? [];
  if (!ids.length) return [];
  const [docs, usage] = await Promise.all([
    Bivouac.find({ _id: { $in: ids } }),
    Hike.aggregate([
      { $match: { bivouacs: { $in: ids }, _id: { $ne: hike._id } } },
      { $unwind: '$bivouacs' },
      { $match: { bivouacs: { $in: ids } } },
      { $group: { _id: '$bivouacs', count: { $sum: 1 } } },
    ]),
  ]);
  const counts = new Map(usage.map((u) => [u._id.toString(), u.count]));
  return docs.map((b) => ({ ...b.toSummaryJSON(), canMove: b.canActDirectly(user), otherHikes: counts.get(b._id.toString()) ?? 0 }));
}

async function fullJSON(hike, user) {
  return { ...hike.toFullJSON(), bivouacs: await bivouacDetails(hike, user) };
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
// routeImport(lines, req) : routage BRouter d'une trace importée (services/gpx-routing.js), null sans.
export function hikesRouter({ logger, elevationOf = async () => null, routeImport = async () => null }) {
  const router = Router();
  const activity = (req, action, hike, extra = {}) =>
    logger.activity(action, { req, details: { object: 'hike', hikeId: hike._id.toString(), ...extra } });

  router.get('/', async (req, res) => {
    if (req.query.bbox !== undefined) return visibleHikes(req, res);
    const sortName = req.query.sort ?? 'updated';
    const order = typeof sortName === 'string' && Object.hasOwn(SORTS, sortName) ? SORTS[sortName] : null;
    if (!order) throw new ApiError(400, 'INVALID_SORT', `Tri inconnu (${Object.keys(SORTS).join(', ')})`);
    let query = Hike.find({ owner: req.user.id })
      .select('title visibility stats createdAt updatedAt')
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
      'outline.south': { $lte: bbox.north },
      'outline.north': { $gte: bbox.south },
      'outline.west': { $lte: bbox.east },
      'outline.east': { $gte: bbox.west },
    };
    if (req.user.role !== 'admin') filter.owner = req.user.id;
    const hikes = [];
    let truncated = false;
    const cursor = Hike.find(filter).select('title owner createdAt outline').sort({ createdAt: 1, _id: 1 }).cursor();
    for await (const hike of cursor) {
      if (markers) {
        const start = hike.outline?.line?.[0];
        if (!start || !pointInBbox(start, bbox)) continue;
        if (hikes.length === HIKE_MARKERS_LIMIT) {
          truncated = true;
          break;
        }
        hikes.push({ id: hike._id.toString(), title: hike.title, createdAt: hike.createdAt, point: start });
        continue;
      }
      if (!lineCrossesBbox(hike.outline?.line, bbox)) continue;
      if (hikes.length === HIKES_BBOX_LIMIT) {
        truncated = true;
        break;
      }
      hikes.push({
        id: hike._id.toString(),
        title: hike.title,
        owner: hike.owner.toString(),
        createdAt: hike.createdAt,
        line: hike.outline.line,
      });
    }
    await cursor.close();
    res.json({ hikes, truncated });
  }

  router.post('/', async (req, res) => {
    const hike = await Hike.create({
      owner: req.user.id,
      title: readTitle(req.body?.title),
      description: readDescription(req.body?.description),
    });
    activity(req, ACTIVITIES.CREATE, hike);
    res.status(201).json({ hike: await fullJSON(hike, req.user) });
  });

  router.get('/:id', async (req, res) => {
    const hike = await loadHike(req);
    res.json({ hike: await fullJSON(hike, req.user) });
  });

  router.patch('/:id', async (req, res) => {
    const hike = await loadHike(req);
    const body = req.body ?? {};
    if (body.title !== undefined) hike.title = readTitle(body.title);
    if (body.description !== undefined) hike.description = readDescription(body.description);
    await hike.save();
    activity(req, ACTIVITIES.UPDATE, hike);
    res.json({ hike: await fullJSON(hike, req.user) });
  });

  router.post('/:id/duplicate', async (req, res) => {
    const source = await loadHike(req);
    // Titre de la copie fourni par le client (traduit), sinon celui de l'original.
    const title = req.body?.title === undefined ? source.title : readTitle(req.body.title);
    const { _id, createdAt, updatedAt, __v, ...data } = source.toObject();
    const copy = new Hike({ ...data, title, owner: req.user.id, visibility: 'private' });

    // bivouacs et waypoints[].bivouac gardent les mêmes références : bivouacs partagés.
    await copy.save();
    activity(req, ACTIVITIES.CREATE, copy, { duplicateOf: source._id.toString() });
    res.status(201).json({ hike: await fullJSON(copy, req.user) });
  });

  // Le corps de cette route n'est pas lu par le parseur global (1 Mo, voir app.js) : il l'est ici,
  // après le contrôle d'accès, avec une limite plus haute.
  router.put('/:id/track', express.json({ limit: TRACK_BODY_LIMIT }), async (req, res) => {
    const hike = await loadHike(req);
    const { waypoints, segments, finalStage } = readTrack(req.body);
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
    const hike = await loadHike(req);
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

  // Corps = le fichier GPX brut, quel que soit son type déclaré (les navigateurs en donnent de
  // toutes sortes, ou aucun).
  router.post('/import', express.text({ type: () => true, limit: GPX_BODY_LIMIT }), async (req, res) => {
    const lang = readLang(req.query.lang);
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
      return;
    }

    const fallbackTitle = typeof req.query.name === 'string' ? req.query.name.replace(/\.gpx$/i, '').trim() : '';
    let plan;
    try {
      // Trace (trk) : chaque paire de points est demandée à BRouter ; son chemin est gardé s'il ne
      // dépasse pas la ligne droite de plus de 10 %, sinon la ligne droite reste (Gregory, 18/12/2026).
      // Presque tous les points du fichier sont gardés (1 m) ; simplifiés à 5 m s'ils sont trop nombreux.
      let routeLines = importTrackLines(parsed, { choice, tolerance: IMPORT_ROUTE_SIMPLIFY_M });
      if (routeLines && pairCount(routeLines) > MAX_ROUTED_LEGS) routeLines = importTrackLines(parsed, { choice });
      const legs = await routeImport(routeLines, req);
      plan = planImport(parsed, { choice, fallbackTitle, legs, lines: routeLines });
    } catch (err) {
      if (err instanceof GpxError) throw new ApiError(400, err.code, err.message);
      throw err;
    }

    // Bivouacs : un bivouac existant à moins de BIVOUAC_REUSE_M du wpt (même encore caché d'un autre,
    // N7), sinon un nouveau, posé sur le point de la trace ; sans nom dans le GPX, nom automatique (N4).
    const importTitle = plan.title || IMPORTED_TITLE[lang];
    const created = [];
    for (const w of plan.waypoints) {
      if (w.bivouacWpt === undefined) continue;
      const source = plan.bivouacs[w.bivouacWpt];
      let best = await findNearPlace('bivouac', source, req.user, { meters: BIVOUAC_REUSE_M });
      if (!best) {
        best = await Bivouac.create({
          creator: req.user.id,
          origin: 'track',
          lat: w.lat,
          lon: w.lon,
          name: source.name || autoBivouacName(importTitle, plan.waypoints, w, lang),
          description: source.description,
          remarks: source.remarks,
        });
        created.push(best);
      }
      w.bivouac = best._id;
      delete w.bivouacWpt;
    }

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
    await Promise.all(created.map(async (doc) => {
      const elevation = await elevationOf({ lat: doc.lat, lon: doc.lon }, req);
      await Bivouac.updateOne({ _id: doc._id }, { elevation });
    }));
    activity(req, ACTIVITIES.IMPORT, hike, { kind: plan.kind, stages: hike.stats.stageCount, bivouacs: hike.bivouacs.length, routed: plan.segments.filter((s) => s.mode === 'routed').length, free: plan.segments.filter((s) => s.mode === 'free').length });
    res.status(201).json({ hike: await fullJSON(hike, req.user) });
  });

  router.delete('/:id', async (req, res) => {
    const hike = await loadHike(req);
    // Les bivouacs sont gardés, même s'ils ne servent plus à aucune randonnée (décision de Gregory,
    // 14/12/2026).
    await hike.deleteOne();
    activity(req, ACTIVITIES.DELETE, hike);
    res.status(204).end();
  });

  return router;
}
