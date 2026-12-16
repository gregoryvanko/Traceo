// API d'administration (lot 11), réservée à l'administrateur (requireAdmin, contrôle côté serveur) :
// tout autre utilisateur reçoit 403 FORBIDDEN, un visiteur 401 UNAUTHENTICATED.
//
//   GET    /api/admin/users                   utilisateurs (ADM-03) → { users: [{ id, login, role,
//                                            createdAt, lastLoginAt, lastSeenAt, hikes, bivouacs, pois }] }
//                                            lastSeenAt : dernière utilisation d'une connexion
//   GET    /api/admin/users/:id/footprint     ce que sa suppression effacerait → { hikes, bivouacs,
//                                            pois, otherHikes }
//   DELETE /api/admin/users/:id               supprimer le compte et ses données (ADM-04, ADM-11)
//                                            → { deleted: { hikes, bivouacs, pois, photos, detachedHikes } }
//   GET    /api/admin/logs?type=&user=&from=&to=&before=&limit=   logs (ADM-05, ADM-06), les plus
//                                            récents d'abord → { logs, next } ; next : curseur à
//                                            passer en before pour la page suivante, null à la fin
//   GET    /api/admin/routing-settings        paramètres BRouter (ADM-13) → { settings, defaults }
//   PUT    /api/admin/routing-settings        les modifier (tout ou partie) → { settings, defaults }
//   GET    /api/admin/hikes                   liste globale des randonnées, privées comprises (ADM-09)
//                                            → { hikes: [{ …résumé, owner: { id, login } }], truncated }
//   GET    /api/admin/places                  liste globale des bivouacs et POI → { places, truncated }
// Ouvrir, modifier ou supprimer une randonnée, un bivouac ou un POI d'autrui passe par leurs API
// habituelles (/api/hikes, /api/bivouacs, /api/pois), où l'administrateur a tous les droits.
// Erreurs : 400 INVALID_LOG_FILTER, INVALID_ROUTING_SETTINGS, CANNOT_DELETE_ADMIN ; 404 USER_NOT_FOUND.

import { Router } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { User } from '../models/user.js';
import { AuthToken } from '../models/auth-token.js';
import { Hike } from '../models/hike.js';
import { Bivouac } from '../models/bivouac.js';
import { Poi } from '../models/poi.js';
import { Log, LOG_TYPES } from '../models/log.js';
import { RoutingSettings, ROUTING_DEFAULTS, loadRoutingSettings } from '../models/routing-settings.js';
import { deleteAccount, accountFootprint, AccountDeletionError } from '../services/account-deletion.js';
import { hikesUsing } from '../services/bivouac-hikes.js';

// Logs : 100 par page par défaut, 500 au plus (choix de Claude).
export const LOGS_PAGE = 100;
export const LOGS_PAGE_MAX = 500;
// Listes globales : au-delà, réponse tronquée (truncated: true), comme « Mes bivouacs ».
export const ADMIN_LIST_LIMIT = 2000;

const userNotFound = () => new ApiError(404, 'USER_NOT_FOUND', 'Utilisateur introuvable');
const badFilter = (message) => new ApiError(400, 'INVALID_LOG_FILTER', message);
const badSettings = (message) => new ApiError(400, 'INVALID_ROUTING_SETTINGS', message);

// Nombre de documents par propriétaire : Map(id → n).
async function countByOwner(model) {
  const rows = await model.aggregate([{ $group: { _id: '$owner', n: { $sum: 1 } } }]);
  return new Map(rows.map((r) => [String(r._id), r.n]));
}

// Pseudos des propriétaires : Map(id → login). Un propriétaire absent (compte supprimé, contenu publié
// conservé en phase B) n'y est pas : le client affiche « Utilisateur supprimé ».
async function loginsOf(ids) {
  const unique = [...new Set(ids.map(String))];
  const users = await User.find({ _id: { $in: unique } }).select('login');
  return new Map(users.map((u) => [u._id.toString(), u.login]));
}

const ownerOf = (id, logins) => ({ id: String(id), login: logins.get(String(id)) ?? null });

// ---- Logs ---------------------------------------------------------------------------------

function readDate(value, name) {
  if (value === undefined || value === '') return null;
  const date = typeof value === 'string' ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) throw badFilter(`${name} : date ISO attendue`);
  return date;
}

// Curseur de pagination : « <date ISO>_<id> » du dernier log reçu.
function readCursor(value) {
  if (value === undefined || value === '') return null;
  const [iso, id] = typeof value === 'string' ? value.split('_') : [];
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime()) || !mongoose.isValidObjectId(id)) throw badFilter('before : curseur invalide');
  return { date, id: new mongoose.Types.ObjectId(id) };
}

async function logFilter(query) {
  const filter = {};
  if (query.type !== undefined && query.type !== '') {
    if (!LOG_TYPES.includes(query.type)) throw badFilter(`type : ${LOG_TYPES.join(', ')}`);
    filter.type = query.type;
  }
  if (query.user !== undefined && query.user !== '') {
    if (typeof query.user !== 'string') throw badFilter('user : pseudo attendu');
    // Par pseudo (ce que l'admin voit), sans tenir compte de la casse. « - » : sans utilisateur
    // (visiteur, système). Un pseudo inconnu ne donne aucun log.
    if (query.user === '-') filter.userId = null;
    else {
      const user = await User.findOne({ loginLower: query.user.trim().toLowerCase() }).select('_id');
      filter.userId = user ? user._id : new mongoose.Types.ObjectId();
    }
  }
  const from = readDate(query.from, 'from');
  const to = readDate(query.to, 'to');
  if (from || to) filter.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
  const cursor = readCursor(query.before);
  if (cursor) {
    filter.$or = [{ date: { $lt: cursor.date } }, { date: cursor.date, _id: { $lt: cursor.id } }];
  }
  return filter;
}

function readLimit(value) {
  if (value === undefined) return LOGS_PAGE;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > LOGS_PAGE_MAX) throw badFilter(`limit : 1 à ${LOGS_PAGE_MAX}`);
  return n;
}

const LOG_FIELDS = ['type', 'requestId', 'method', 'url', 'status', 'durationMs', 'ip', 'userAgent', 'action', 'details', 'errorName', 'message', 'stack'];

function logJSON(log, logins) {
  const out = { id: log._id.toString(), date: log.date, user: log.userId ? ownerOf(log.userId, logins) : null };
  for (const key of LOG_FIELDS) if (log[key] !== undefined && log[key] !== null) out[key] = log[key];
  return out;
}

// ---- Paramètres BRouter -------------------------------------------------------------------

const BOOLEAN_SETTINGS = Object.keys(ROUTING_DEFAULTS).filter((k) => typeof ROUTING_DEFAULTS[k] === 'boolean');

// Valide un corps partiel ; renvoie les valeurs complètes à enregistrer.
function readSettings(body, current) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw badSettings('objet attendu');
  const next = { ...current };
  for (const [key, value] of Object.entries(body)) {
    if (!Object.hasOwn(ROUTING_DEFAULTS, key)) throw badSettings(`paramètre inconnu : ${key}`);
    if (BOOLEAN_SETTINGS.includes(key)) {
      if (typeof value !== 'boolean') throw badSettings(`${key} : oui ou non`);
    } else if (key === 'hiking_routes_preference') {
      if (!Number.isFinite(value) || value < 0.1 || value > 2) throw badSettings(`${key} : de 0,1 à 2`);
    } else if (!Number.isInteger(value) || value < 0 || value > 6) {
      throw badSettings(`${key} : entier de 0 à 6`);
    }
    next[key] = key === 'hiking_routes_preference' ? Math.round(value * 100) / 100 : value;
  }
  // Une difficulté préférée au-delà de la difficulté maximale n'a pas de sens (choix de Claude).
  if (next.SAC_scale_preferred > next.SAC_scale_limit) {
    throw badSettings('SAC_scale_preferred ne peut pas dépasser SAC_scale_limit');
  }
  return next;
}

export function adminRouter({ logger }) {
  const router = Router();

  // ---- Utilisateurs (ADM-03, ADM-04) ----

  router.get('/users', async (req, res) => {
    const [users, hikes, bivouacs, pois, seen] = await Promise.all([
      User.find().select('login role createdAt lastLoginAt').sort({ createdAt: -1 }),
      countByOwner(Hike),
      countByOwner(Bivouac),
      countByOwner(Poi),
      AuthToken.aggregate([{ $group: { _id: '$userId', last: { $max: '$lastUsedAt' } } }]),
    ]);
    const lastSeen = new Map(seen.map((s) => [String(s._id), s.last]));
    res.json({
      users: users.map((u) => {
        const id = u._id.toString();
        return {
          id,
          login: u.login,
          role: u.role,
          createdAt: u.createdAt,
          lastLoginAt: u.lastLoginAt ?? null,
          // Dernière visite : la plus récente entre la dernière connexion et la dernière utilisation
          // d'un jeton (un utilisateur reste connecté 30 jours sans se reconnecter).
          lastSeenAt: [u.lastLoginAt, lastSeen.get(id)].filter(Boolean).sort((a, b) => b - a)[0] ?? null,
          hikes: hikes.get(id) ?? 0,
          bivouacs: bivouacs.get(id) ?? 0,
          pois: pois.get(id) ?? 0,
        };
      }),
    });
  });

  async function loadUser(req) {
    if (!mongoose.isValidObjectId(req.params.id)) throw userNotFound();
    const user = await User.findById(req.params.id);
    if (!user) throw userNotFound();
    return user;
  }

  router.get('/users/:id/footprint', async (req, res) => {
    const user = await loadUser(req);
    res.json(await accountFootprint(user._id));
  });

  router.delete('/users/:id', async (req, res) => {
    const user = await loadUser(req);
    try {
      const deleted = await deleteAccount(user._id, { by: 'admin', logger, req });
      res.json({ deleted });
    } catch (err) {
      if (!(err instanceof AccountDeletionError)) throw err;
      if (err.code === 'ADMIN') throw new ApiError(400, 'CANNOT_DELETE_ADMIN', err.message);
      throw userNotFound();
    }
  });

  // ---- Logs (ADM-05, ADM-06) ----

  router.get('/logs', async (req, res) => {
    const filter = await logFilter(req.query);
    const limit = readLimit(req.query.limit);
    const logs = await Log.find(filter).sort({ date: -1, _id: -1 }).limit(limit + 1).lean();
    const page = logs.slice(0, limit);
    const logins = await loginsOf(page.filter((l) => l.userId).map((l) => l.userId));
    const last = page[page.length - 1];
    res.json({
      logs: page.map((l) => logJSON(l, logins)),
      next: logs.length > limit ? `${last.date.toISOString()}_${last._id}` : null,
    });
  });

  // ---- Paramètres BRouter (ADM-13) ----

  router.get('/routing-settings', async (req, res) => {
    res.json({ settings: await loadRoutingSettings(), defaults: ROUTING_DEFAULTS });
  });

  router.put('/routing-settings', async (req, res) => {
    const current = await loadRoutingSettings();
    const next = readSettings(req.body, current);
    await RoutingSettings.findByIdAndUpdate('global', { $set: next }, { upsert: true, runValidators: true });
    const changed = Object.fromEntries(Object.entries(next).filter(([k, v]) => current[k] !== v));
    logger.activity(ACTIVITIES.ROUTING_SETTINGS, { req, details: { object: 'routing', changed } });
    res.json({ settings: await loadRoutingSettings(), defaults: ROUTING_DEFAULTS });
  });

  // ---- Listes globales (ADM-09) ----

  router.get('/hikes', async (req, res) => {
    const docs = await Hike.find()
      .select('owner title visibility stats createdAt updatedAt')
      .sort({ updatedAt: -1 })
      .limit(ADMIN_LIST_LIMIT + 1);
    const list = docs.slice(0, ADMIN_LIST_LIMIT);
    const logins = await loginsOf(list.map((h) => h.owner));
    res.json({
      hikes: list.map((h) => ({ ...h.toSummaryJSON(), owner: ownerOf(h.owner, logins) })),
      truncated: docs.length > ADMIN_LIST_LIMIT,
    });
  });

  router.get('/places', async (req, res) => {
    const [bivs, pois] = await Promise.all([
      Bivouac.find().sort({ updatedAt: -1 }).limit(ADMIN_LIST_LIMIT + 1),
      Poi.find().sort({ updatedAt: -1 }).limit(ADMIN_LIST_LIMIT + 1),
    ]);
    const all = [...bivs.slice(0, ADMIN_LIST_LIMIT), ...pois.slice(0, ADMIN_LIST_LIMIT)];
    const logins = await loginsOf(all.map((p) => p.owner));
    const usage = await hikesUsing(bivs.slice(0, ADMIN_LIST_LIMIT).map((b) => b._id));
    const places = all
      .map((p) => ({
        ...p.toSummaryJSON(),
        owner: ownerOf(p.owner, logins),
        updatedAt: p.updatedAt,
        ...(p.toSummaryJSON().kind === 'bivouac' ? { hikes: (usage.get(p._id.toString()) ?? []).length } : {}),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({ places, truncated: bivs.length > ADMIN_LIST_LIMIT || pois.length > ADMIN_LIST_LIMIT });
  });

  return router;
}
