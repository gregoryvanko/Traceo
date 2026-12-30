// Tests de l'API d'administration (lot 11) contre une vraie base MongoDB.
// Ignorés sauf si TEST_MONGODB_URI est défini (voir hikes.test.js). Base propre (suffixe « -admin »).

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../server/app.js';
import { NO_LIMITS } from './no-limits.js';
import { cloneHike } from './clone-hike.js';
import { createLogger } from '../server/logging/logger.js';
import { createMemoryMailer } from '../server/mail/mailer.js';
import { ensureAdmin } from '../server/auth/admin.js';
import { User } from '../server/models/user.js';
import { AuthToken, EmailToken } from '../server/models/auth-token.js';
import { Hike } from '../server/models/hike.js';
import { Bivouac } from '../server/models/bivouac.js';
import { Poi } from '../server/models/poi.js';
import { Photo } from '../server/models/photo.js';
import { Log, TTL_INDEX_NAME } from '../server/models/log.js';
import { AppSettings, setDefaultLogRetention } from '../server/models/app-settings.js';
import { RoutingSettings, ROUTING_DEFAULTS } from '../server/models/routing-settings.js';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';

const ADMIN = { login: 'chef', password: 'mot-de-passe-admin' };

let server;
let baseUrl;
let lastSettings = null; // paramètres reçus par le faux BRouter

async function call(method, path, { body, token } = {}) {
  const response = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

async function signup(login) {
  const res = await call('POST', '/auth/signup', {
    body: { login, email: `${login}@example.com`, password: 'sentier-des-cretes', acceptCgu: true },
  });
  assert.equal(res.status, 201);
  return { token: res.body.token, id: res.body.user.id };
}

async function adminToken() {
  const res = await call('POST', '/auth/login', { body: ADMIN });
  assert.equal(res.status, 200);
  return res.body.token;
}

// Les logs sont écrits sans attendre : on laisse le temps aux insertions de finir.
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

const LINE = {
  waypoints: [{ lat: 45, lon: 6 }, { lat: 45.01, lon: 6.01 }, { lat: 45.02, lon: 6.02 }],
  segments: [
    { mode: 'free', status: 'computed', coordinates: [[6, 45], [6.01, 45.01]] },
    { mode: 'free', status: 'computed', coordinates: [[6.01, 45.01], [6.02, 45.02]] },
  ],
};

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-admin`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), AuthToken.init(), EmailToken.init(), Hike.init(), Bivouac.init(), Poi.init(), Photo.init(), Log.init()]);
  const logger = createLogger({ store: { insert: (entry) => Log.create(entry) } });
  const app = createApp({
    isDatabaseConnected: () => true,
    logger,
    limits: NO_LIMITS, auth: { tokenTtlDays: 30, appUrl: 'http://traceo.test', adminLogin: ADMIN.login, mailer: createMemoryMailer() },
    // Faux BRouter : garde les paramètres reçus.
    router: {
      async route(from, to, settings) {
        lastSettings = settings;
        return [[from.lon, from.lat, 100], [to.lon, to.lat, 110]];
      },
      async elevation() { return null; },
    },
  });
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (skip) return;
  await new Promise((resolve) => server.close(resolve));
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

beforeEach(async () => {
  if (skip) return;
  await settle();
  await Promise.all([User, AuthToken, EmailToken, Hike, Bivouac, Poi, Photo, Log, RoutingSettings, AppSettings].map((m) => m.deleteMany({})));
  await ensureAdmin(ADMIN);
  lastSettings = null;
});

test('toutes les routes admin : 401 sans jeton, 403 pour un utilisateur', { skip }, async () => {
  const { token } = await signup('marcheur');
  const id = new mongoose.Types.ObjectId();
  const routes = [
    ['GET', '/admin/users'], ['GET', `/admin/users/${id}/footprint`], ['GET', `/admin/users/${id}/summary`], ['DELETE', `/admin/users/${id}`],
    ['GET', '/admin/logs'], ['GET', '/admin/routing-settings'], ['PUT', '/admin/routing-settings'],
    ['GET', '/admin/hikes'], ['GET', '/admin/places'], ['GET', '/admin/reviews'],
  ];
  for (const [method, path] of routes) {
    const body = method === 'PUT' ? { SAC_scale_limit: 6 } : undefined;
    assert.equal((await call(method, path, { body })).status, 401, `${method} ${path} sans jeton`);
    const res = await call(method, path, { token, body });
    assert.equal(res.status, 403, `${method} ${path} non admin`);
    assert.equal(res.body.error.code, 'FORBIDDEN');
  }
  assert.equal(await RoutingSettings.countDocuments(), 0);
});

test('liste des utilisateurs : dates et nombre de randonnées, bivouacs, POI', { skip }, async () => {
  const anna = await signup('anna');
  await signup('bruno');
  const admin = await adminToken();
  await call('POST', '/hikes', { token: anna.token, body: { title: 'A' } });
  await call('POST', '/hikes', { token: anna.token, body: { title: 'B' } });
  await call('POST', '/bivouacs', { token: anna.token, body: { lat: 45, lon: 6, name: 'Lac' } });
  await call('POST', '/pois', { token: anna.token, body: { lat: 45, lon: 6, type: 'water', name: 'Source' } });

  const res = await call('GET', '/admin/users', { token: admin });
  assert.equal(res.status, 200);
  const byLogin = Object.fromEntries(res.body.users.map((u) => [u.login, u]));
  assert.deepEqual(Object.keys(byLogin).sort(), ['anna', 'bruno', 'chef']);
  assert.deepEqual([byLogin.anna.hikes, byLogin.anna.bivouacs, byLogin.anna.pois], [2, 1, 1]);
  assert.deepEqual([byLogin.bruno.hikes, byLogin.bruno.bivouacs, byLogin.bruno.pois], [0, 0, 0]);
  assert.equal(byLogin.chef.role, 'admin');
  assert.ok(byLogin.anna.createdAt);
  assert.ok(byLogin.anna.lastSeenAt, 'dernière visite connue');
  // Jamais l'e-mail ni l'empreinte du mot de passe.
  assert.equal(byLogin.anna.email, undefined);
  assert.equal(byLogin.anna.passwordHash, undefined);
});

test('fiche « Mon compte » d\'un utilisateur : ses chiffres, sans son e-mail', { skip }, async () => {
  const anna = await signup('anna');
  const admin = await adminToken();
  await call('POST', '/hikes', { token: anna.token, body: { title: 'A' } });
  await call('POST', '/pois', { token: anna.token, body: { lat: 45, lon: 6, type: 'water', name: 'Source' } });

  const res = await call('GET', `/admin/users/${anna.id}/summary`, { token: admin });
  assert.equal(res.status, 200);
  // Exactement ce que l'utilisateur voit lui-même, et pas les chiffres de l'administrateur.
  assert.deepEqual(res.body, (await call('GET', '/account/summary', { token: anna.token })).body);
  assert.equal(res.body.hikes.private, 1);
  assert.equal(res.body.pois, 1);
  assert.doesNotMatch(JSON.stringify(res.body), /@example\.com/);
  for (const id of ['pas-un-id', new mongoose.Types.ObjectId()]) {
    assert.equal((await call('GET', `/admin/users/${id}/summary`, { token: admin })).body.error.code, 'USER_NOT_FOUND');
  }
});

test('conservation des logs : réglable, appliquée aussitôt à MongoDB, LOG_RETENTION_DAYS par défaut', { skip }, async () => {
  const admin = await adminToken();
  const ttlDays = async () => (await Log.collection.indexes()).find((i) => i.name === TTL_INDEX_NAME)?.expireAfterSeconds / 86400;
  const read = async () => (await call('GET', '/admin/settings', { token: admin })).body.settings.logRetentionDays;

  const res = await call('PUT', '/admin/settings', { token: admin, body: { logRetentionDays: 30 } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.settings, { placeDelayHours: 24, logRetentionDays: 30 });
  assert.equal(await ttlDays(), 30);
  assert.equal((await call('GET', '/legal')).body.logRetentionDays, 30);
  await settle();
  const entry = await Log.findOne({ action: 'admin.app_settings' });
  assert.deepEqual(entry.details, { object: 'settings', changed: { logRetentionDays: 30 } });

  for (const value of [0, 366, 1.5, '30', null]) {
    const bad = await call('PUT', '/admin/settings', { token: admin, body: { logRetentionDays: value } });
    assert.equal(bad.body.error?.code, 'INVALID_SETTINGS', String(value));
  }
  assert.equal(await ttlDays(), 30);

  // Tant qu'elle n'est pas réglée, même après un autre réglage, la durée suit LOG_RETENTION_DAYS.
  await AppSettings.deleteMany({});
  await call('PUT', '/admin/settings', { token: admin, body: { placeDelayHours: 48 } });
  setDefaultLogRetention(45);
  assert.equal(await read(), 45);
  setDefaultLogRetention(90);
});

test('suppression d\'un utilisateur : données, photos, jetons et logs effacés, suppression journalisée sans pseudo', { skip }, async () => {
  const anna = await signup('anna');
  const bruno = await signup('bruno');
  const admin = await adminToken();

  // Anna : une randonnée avec un bivouac, un bivouac isolé, un POI, des photos.
  const hike = (await call('POST', '/hikes', { token: anna.token, body: { title: 'Tour' } })).body.hike;
  const track = { ...LINE, waypoints: LINE.waypoints.map((w, i) => (i === 1 ? { ...w, stop: 'bivouac', bivouac: 'tmp' } : w)) };
  const saved = await call('PUT', `/hikes/${hike.id}/track`, { token: anna.token, body: track });
  assert.equal(saved.status, 200);
  const bivouacId = saved.body.created.tmp;
  const isolated = (await call('POST', '/bivouacs', { token: anna.token, body: { lat: 46, lon: 7, name: 'Isolé' } })).body.bivouac;
  const poi = (await call('POST', '/pois', { token: anna.token, body: { lat: 46, lon: 7, type: 'danger', name: 'Éboulis' } })).body.poi;
  // Le POI a plus de 24 h : communautaire, il reste ; les bivouacs, récents, partent (N8).
  const past = new Date(Date.now() - 25 * 3600 * 1000);
  await Poi.collection.updateOne({ _id: new mongoose.Types.ObjectId(poi.id) }, { $set: { createdAt: past, communityAt: new Date(past.getTime() + 24 * 3600 * 1000) } });
  const img = Buffer.from('x');
  await Photo.create([
    { owner: anna.id, parentKind: 'bivouac', parent: bivouacId, image: img, thumb: img, width: 1, height: 1 },
    { owner: anna.id, parentKind: 'poi', parent: poi.id, image: img, thumb: img, width: 1, height: 1 },
  ]);
  // Une randonnée de l'admin utilise aussi le bivouac d'Anna.
  const copy = await cloneHike(hike.id, (await User.findOne({ role: 'admin' }))._id);
  // Bruno n'est pas touché.
  await call('POST', '/hikes', { token: bruno.token, body: { title: 'Bruno' } });
  await settle();
  assert.ok(await Log.exists({ userId: anna.id }), 'Anna a des logs');

  const footprint = await call('GET', `/admin/users/${anna.id}/footprint`, { token: admin });
  assert.deepEqual(footprint.body, { hikes: 1, bivouacs: 2, pois: 0, otherHikes: 1, kept: 1, keptHikes: 0, reviews: 0 });

  const res = await call('DELETE', `/admin/users/${anna.id}`, { token: admin });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.deleted, { hikes: 1, bivouacs: 2, pois: 0, photos: 1, reviews: 0, detachedHikes: 1 });
  await settle();

  assert.equal(await User.exists({ _id: anna.id }), null);
  assert.equal(await Hike.countDocuments({ owner: anna.id }), 0);
  assert.equal(await Bivouac.countDocuments({ creator: anna.id }), 0);
  assert.equal(await Bivouac.exists({ _id: isolated.id }), null);
  // Le POI (communautaire) et sa photo restent, « Utilisateur supprimé » (décision de Gregory, 18/12/2026).
  assert.equal(await Poi.countDocuments({ creator: anna.id }), 1);
  assert.equal(await Photo.countDocuments({}), 1);
  assert.equal(await AuthToken.countDocuments({ userId: anna.id }), 0);
  assert.equal(await Log.countDocuments({ userId: anna.id }), 0, 'logs d\'Anna supprimés');
  // Son ancien jeton ne marche plus.
  assert.equal((await call('GET', '/auth/me', { token: anna.token })).status, 401);

  // La randonnée de l'admin reste : le point devient une fin d'étape sans bivouac.
  const kept = await Hike.findById(copy.id);
  assert.equal(kept.waypoints[1].stop, 'end');
  assert.equal(kept.waypoints[1].bivouac, null);
  assert.deepEqual(kept.bivouacs, []);
  assert.equal(await Hike.countDocuments({ owner: bruno.id }), 1);

  // Journalisée, par l'admin, sans pseudo ni e-mail d'Anna, avec son identifiant interne.
  const entry = await Log.findOne({ action: 'user.deleted' }).lean();
  assert.ok(entry);
  assert.equal(entry.details.by, 'admin');
  assert.equal(entry.details.deletedUserId, anna.id);
  assert.doesNotMatch(JSON.stringify(entry.details), /anna/);

  // Deuxième fois : introuvable.
  assert.equal((await call('DELETE', `/admin/users/${anna.id}`, { token: admin })).status, 404);
});

test('le contenu publié (phase B) et les bivouacs communautaires sont conservés à la suppression du compte', { skip }, async () => {
  const anna = await signup('anna');
  const admin = await adminToken();
  const hike = (await call('POST', '/hikes', { token: anna.token, body: { title: 'Publique' } })).body.hike;
  await Hike.updateOne({ _id: hike.id }, { visibility: 'public' });
  const biv = await Bivouac.create({ creator: anna.id, lat: 45, lon: 6, name: 'Lac', createdAt: new Date(Date.now() - 25 * 3600 * 1000) });
  await call('DELETE', `/admin/users/${anna.id}`, { token: admin });
  assert.equal(await Hike.countDocuments({ owner: anna.id }), 1);
  assert.equal(await Bivouac.countDocuments({ creator: anna.id }), 1);
  // Seul l'administrateur la modifie ou la rend privée (ADM-08).
  const bruno = await signup('bruno');
  assert.equal((await call('PATCH', `/hikes/${hike.id}`, { token: bruno.token, body: { title: 'À moi' } })).status, 403);
  assert.equal((await call('PATCH', `/hikes/${hike.id}`, { token: admin, body: { visibility: 'private' } })).body.hike.visibility, 'private');
  // Affichée sans pseudo dans la liste globale ; la fiche du bivouac aussi (« Utilisateur supprimé »).
  const list = await call('GET', '/admin/hikes', { token: admin });
  assert.deepEqual(list.body.hikes[0].owner, { id: anna.id, login: null });
  const sheet = await call('GET', `/bivouacs/${biv._id}`, { token: admin });
  assert.deepEqual(sheet.body.bivouac.creator, { id: anna.id, login: null });
});

test('le compte administrateur ne peut pas être supprimé', { skip }, async () => {
  const admin = await adminToken();
  const me = (await call('GET', '/auth/me', { token: admin })).body.user;
  const res = await call('DELETE', `/admin/users/${me.id}`, { token: admin });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'CANNOT_DELETE_ADMIN');
  assert.equal((await call('DELETE', '/admin/users/pas-un-id', { token: admin })).status, 404);
});

test('logs : filtres type, utilisateur, période, pagination', { skip }, async () => {
  const anna = await signup('anna');
  await signup('bruno');
  const admin = await adminToken();
  await call('POST', '/hikes', { token: anna.token, body: { title: 'A' } });
  await settle();

  const all = await call('GET', '/admin/logs', { token: admin });
  assert.equal(all.status, 200);
  assert.ok(all.body.logs.length > 3);
  const dates = all.body.logs.map((l) => new Date(l.date).getTime());
  assert.deepEqual(dates, [...dates].sort((a, b) => b - a), 'plus récents d\'abord');

  const annaLogs = await call('GET', '/admin/logs?user=ANNA', { token: admin });
  assert.ok(annaLogs.body.logs.length > 0);
  assert.ok(annaLogs.body.logs.every((l) => l.user?.login === 'anna'));

  const activities = await call('GET', '/admin/logs?type=activity&user=anna', { token: admin });
  assert.ok(activities.body.logs.every((l) => l.type === 'activity'));
  assert.ok(activities.body.logs.some((l) => l.action === 'create'));

  const requests = await call('GET', '/admin/logs?type=request', { token: admin });
  assert.ok(requests.body.logs.every((l) => l.type === 'request' && l.method && l.url));

  const visitors = await call('GET', '/admin/logs?user=-', { token: admin });
  assert.ok(visitors.body.logs.every((l) => l.user === null));

  assert.deepEqual((await call('GET', '/admin/logs?user=personne', { token: admin })).body.logs, []);

  // Adresse IP : tout ou partie, prise à la lettre, combinée aux autres filtres.
  await Log.create([
    { type: 'request', ip: '192.0.2.15', method: 'GET', url: '/a' },
    { type: 'error', ip: '192.0.2.150', message: 'b' },
    { type: 'request', ip: '2001:db8::A1', method: 'GET', url: '/c' },
  ]);
  const byIp = async (query) => (await call('GET', `/admin/logs?${query}`, { token: admin })).body.logs.map((l) => l.ip).sort();
  assert.deepEqual(await byIp('ip=192.0.2.15'), ['192.0.2.15', '192.0.2.150']);
  assert.deepEqual(await byIp('ip=192.0.2.15&type=request'), ['192.0.2.15']);
  assert.deepEqual(await byIp('ip=%202001:DB8%20'), ['2001:db8::A1']);
  assert.deepEqual(await byIp('ip=192.0.2.1.'), []);
  assert.deepEqual(await byIp('ip=(.*'), []);
  assert.equal((await call('GET', '/admin/logs?ip=a&ip=b', { token: admin })).body.error.code, 'INVALID_LOG_FILTER');

  const future = new Date(Date.now() + 3600e3).toISOString();
  assert.deepEqual((await call('GET', `/admin/logs?from=${future}`, { token: admin })).body.logs, []);
  const past = await call('GET', `/admin/logs?to=${future}&from=2020-01-01T00:00:00Z`, { token: admin });
  assert.ok(past.body.logs.length > 0);

  // Pagination : pages de 2 jusqu'au bout, sans doublon ni oubli.
  const total = (await call('GET', '/admin/logs?limit=500', { token: admin })).body.logs.length;
  const seen = new Set();
  let before = '';
  for (let i = 0; i < 100; i += 1) {
    const page = await call('GET', `/admin/logs?limit=2${before ? `&before=${encodeURIComponent(before)}` : ''}`, { token: admin });
    for (const l of page.body.logs) seen.add(l.id);
    if (!page.body.next) break;
    before = page.body.next;
  }
  assert.ok(seen.size >= total);

  for (const bad of ['type=xx', 'from=hier', 'limit=0', 'before=nimporte']) {
    const res = await call('GET', `/admin/logs?${bad}`, { token: admin });
    assert.equal(res.status, 400, bad);
    assert.equal(res.body.error.code, 'INVALID_LOG_FILTER');
  }
});

test('paramètres BRouter : changer SAC_scale_limit modifie le calcul suivant sans redémarrage', { skip }, async () => {
  const { token } = await signup('marcheur');
  const admin = await adminToken();
  const route = () => call('POST', '/route', { token, body: { from: { lat: 45, lon: 6 }, to: { lat: 45.01, lon: 6.01 } } });

  const initial = await call('GET', '/admin/routing-settings', { token: admin });
  assert.deepEqual(initial.body.settings, ROUTING_DEFAULTS);
  assert.deepEqual(initial.body.defaults, ROUTING_DEFAULTS);

  assert.equal((await route()).status, 200);
  assert.equal(lastSettings.SAC_scale_limit, 3);

  const put = await call('PUT', '/admin/routing-settings', { token: admin, body: { SAC_scale_limit: 5, iswet: true, hiking_routes_preference: 0.456 } });
  assert.equal(put.status, 200);
  assert.equal(put.body.settings.SAC_scale_limit, 5);
  assert.equal(put.body.settings.hiking_routes_preference, 0.46);

  assert.equal((await route()).status, 200);
  assert.equal(lastSettings.SAC_scale_limit, 5);
  assert.equal(lastSettings.iswet, true);
  assert.equal(lastSettings.allow_steps, true, 'les autres gardent leur valeur');

  await settle();
  const entry = await Log.findOne({ action: 'admin.routing_settings' }).lean();
  assert.deepEqual(entry.details.changed, { SAC_scale_limit: 5, iswet: true, hiking_routes_preference: 0.46 });

  // Retour aux valeurs par défaut.
  const reset = await call('PUT', '/admin/routing-settings', { token: admin, body: ROUTING_DEFAULTS });
  assert.deepEqual(reset.body.settings, ROUTING_DEFAULTS);

  for (const body of [{ SAC_scale_limit: 7 }, { SAC_scale_limit: 2.5 }, { iswet: 'oui' }, { hiking_routes_preference: 0 }, { inconnu: 1 }, { SAC_scale_preferred: 4 }, []]) {
    const res = await call('PUT', '/admin/routing-settings', { token: admin, body });
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(res.body.error.code, 'INVALID_ROUTING_SETTINGS');
  }
});

test('listes globales : randonnées et bivouacs / POI de tous, privés compris, avec leur auteur', { skip }, async () => {
  const anna = await signup('anna');
  const bruno = await signup('bruno');
  const admin = await adminToken();
  await call('POST', '/hikes', { token: anna.token, body: { title: 'Rando d\'Anna' } });
  await call('POST', '/hikes', { token: bruno.token, body: { title: 'Rando de Bruno' } });
  const biv = (await call('POST', '/bivouacs', { token: anna.token, body: { lat: 45, lon: 6, name: 'Lac' } })).body.bivouac;
  await call('POST', '/pois', { token: bruno.token, body: { lat: 45, lon: 6, type: 'viewpoint', name: 'Vue' } });

  const hikes = await call('GET', '/admin/hikes', { token: admin });
  assert.equal(hikes.status, 200);
  assert.deepEqual(hikes.body.hikes.map((h) => [h.title, h.owner.login]).sort(), [['Rando d\'Anna', 'anna'], ['Rando de Bruno', 'bruno']]);
  assert.equal(hikes.body.truncated, false);

  const places = await call('GET', '/admin/places', { token: admin });
  assert.deepEqual(places.body.places.map((p) => [p.kind, p.creator.login]).sort(), [['bivouac', 'anna'], ['viewpoint', 'bruno']]);
  assert.equal(places.body.places.find((p) => p.kind === 'bivouac').hikes, 0);

  // L'admin ouvre et modifie le bivouac d'Anna par l'API habituelle.
  const patched = await call('PATCH', `/bivouacs/${biv.id}`, { token: admin, body: { name: 'Lac bleu' } });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.bivouac.name, 'Lac bleu');
});
