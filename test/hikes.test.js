// Tests de l'API des randonnées (lot 4) contre une vraie base MongoDB.
// Ignorés sauf si TEST_MONGODB_URI est défini, par exemple avec le docker-compose de dev :
//   TEST_MONGODB_URI=mongodb://localhost:27017/traceo-test npm test
// La base indiquée est VIDÉE par ces tests : ne jamais pointer vers une base réelle.
// Ces tests utilisent leur propre base (nom suffixé « -hikes ») : node --test lance les fichiers
// en parallèle et auth.test.js vide la sienne de son côté.

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../server/app.js';
import { NO_LIMITS } from './no-limits.js';
import { createLogger } from '../server/logging/logger.js';
import { createMemoryMailer } from '../server/mail/mailer.js';
import { ensureAdmin } from '../server/auth/admin.js';
import { User } from '../server/models/user.js';
import { AuthToken, EmailToken } from '../server/models/auth-token.js';
import { Hike } from '../server/models/hike.js';
import { Bivouac } from '../server/models/bivouac.js';
import { Favorite } from '../server/models/favorite.js';
import { cloneHike } from './clone-hike.js';
import { deleteAccount } from '../server/services/account-deletion.js';
import { buildAccountExport } from '../server/services/account-export.js';
import { RoutingSettings, loadRoutingSettings, ROUTING_DEFAULTS } from '../server/models/routing-settings.js';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';

const ADMIN = { login: 'chef', password: 'mot-de-passe-admin' };

let server;
let baseUrl;
const logs = [];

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
  return res.body.token;
}

async function adminToken() {
  const res = await call('POST', '/auth/login', { body: ADMIN });
  assert.equal(res.status, 200);
  return res.body.token;
}

const create = (token, body) => call('POST', '/hikes', { token, body });

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-hikes`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), AuthToken.init(), EmailToken.init(), Hike.init(), Bivouac.init(), Favorite.init()]);
  const logger = createLogger({ store: { insert: async (e) => logs.push(e) } });
  const app = createApp({
    isDatabaseConnected: () => true,
    logger,
    limits: NO_LIMITS, auth: { tokenTtlDays: 30, appUrl: 'http://traceo.test', adminLogin: ADMIN.login, mailer: createMemoryMailer() },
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
  await Promise.all([User.deleteMany({}), AuthToken.deleteMany({}), EmailToken.deleteMany({}), Hike.deleteMany({}), Bivouac.deleteMany({}), Favorite.deleteMany({})]);
  await ensureAdmin(ADMIN);
  logs.length = 0;
});

// Lecture des randonnées publiques sans compte (lot B7) : visitor.test.js.
test('visiteur sans jeton : ni liste personnelle, ni écriture', { skip }, async () => {
  const id = new mongoose.Types.ObjectId();
  for (const [method, path] of [['GET', '/hikes'], ['POST', '/hikes'], ['PATCH', `/hikes/${id}`], ['DELETE', `/hikes/${id}`]]) {
    const res = await call(method, path, { body: method === 'POST' ? { title: 'x' } : undefined });
    assert.equal(res.status, 401, `${method} ${path}`);
  }
});

test('créer, lister, ouvrir, renommer, supprimer', { skip }, async () => {
  const token = await signup('marcheur');

  const created = await create(token, { title: '  Tour du Mont Blanc  ', description: 'En 7 jours' });
  assert.equal(created.status, 201);
  const hike = created.body.hike;
  assert.equal(hike.title, 'Tour du Mont Blanc');
  assert.equal(hike.description, 'En 7 jours');
  assert.equal(hike.visibility, 'private');
  assert.deepEqual([hike.distance, hike.ascent, hike.stageCount], [0, 0, 0]);
  assert.deepEqual(hike.waypoints, []);

  await create(token, { title: 'GR 20' });
  const list = await call('GET', '/hikes', { token });
  assert.equal(list.status, 200);
  // Les plus récentes d'abord.
  assert.deepEqual(list.body.hikes.map((h) => h.title), ['GR 20', 'Tour du Mont Blanc']);
  assert.equal(list.body.hikes[0].description, undefined, 'forme courte dans la liste');

  const opened = await call('GET', `/hikes/${hike.id}`, { token });
  assert.equal(opened.status, 200);
  assert.equal(opened.body.hike.title, 'Tour du Mont Blanc');

  const renamed = await call('PATCH', `/hikes/${hike.id}`, { token, body: { title: 'TMB' } });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.hike.title, 'TMB');
  assert.equal(renamed.body.hike.description, 'En 7 jours');

  const deleted = await call('DELETE', `/hikes/${hike.id}`, { token });
  assert.equal(deleted.status, 204);
  assert.equal((await call('GET', `/hikes/${hike.id}`, { token })).status, 404);
  assert.equal((await call('GET', '/hikes', { token })).body.hikes.length, 1);

  const actions = logs.filter((l) => l.type === 'activity' && l.details?.object === 'hike').map((l) => l.action);
  assert.deepEqual(actions, ['create', 'create', 'update', 'delete']);
});

test('tri au choix : date de modification, titre, distance', { skip }, async () => {
  const token = await signup('marcheur');
  const ids = {};
  for (const [title, distance] of [['été', 5000], ['Bravo', 20000], ['alpha', 12000]]) {
    ids[title] = (await create(token, { title })).body.hike.id;
    await Hike.updateOne({ _id: ids[title] }, { $set: { 'stats.distance': distance } }, { timestamps: false });
  }
  const titles = async (sort) => (await call('GET', `/hikes${sort ? `?sort=${sort}` : ''}`, { token })).body.hikes.map((h) => h.title);
  assert.deepEqual(await titles(), ['alpha', 'Bravo', 'été']);
  assert.deepEqual(await titles('updated'), ['alpha', 'Bravo', 'été']);
  assert.deepEqual(await titles('title'), ['alpha', 'Bravo', 'été']);
  assert.deepEqual(await titles('distance'), ['Bravo', 'alpha', 'été']);
  // Modifier une randonnée la fait remonter dans le tri par date.
  await call('PATCH', `/hikes/${ids['été']}`, { token, body: { description: 'x' } });
  assert.deepEqual(await titles('updated'), ['été', 'alpha', 'Bravo']);
  const bad = await call('GET', '/hikes?sort=hasard', { token });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'INVALID_SORT');
});

test('titre obligatoire et limité, description limitée', { skip }, async () => {
  const token = await signup('marcheur');
  assert.equal((await create(token, {})).body.error.code, 'INVALID_TITLE');
  assert.equal((await create(token, { title: '   ' })).body.error.code, 'INVALID_TITLE');
  assert.equal((await create(token, { title: 'x'.repeat(121) })).body.error.code, 'INVALID_TITLE');
  assert.equal((await create(token, { title: 'ok', description: 'x'.repeat(5001) })).body.error.code, 'INVALID_DESCRIPTION');
  assert.equal((await create(token, { title: 'ok', description: 42 })).status, 400);
  const id = (await create(token, { title: 'ok' })).body.hike.id;
  assert.equal((await call('PATCH', `/hikes/${id}`, { token, body: { title: '' } })).body.error.code, 'INVALID_TITLE');
});

test('un utilisateur ne voit ni ne modifie jamais la randonnée d\'un autre', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const id = (await create(alice, { title: 'Secrète' })).body.hike.id;

  assert.deepEqual((await call('GET', '/hikes', { token: bob })).body.hikes, []);
  for (const [method, path, body] of [
    ['GET', `/hikes/${id}`],
    ['PATCH', `/hikes/${id}`, { title: 'Volée' }],
    ['DELETE', `/hikes/${id}`],
  ]) {
    const res = await call(method, path, { token: bob, body });
    assert.equal(res.status, 404, `${method} ${path}`);
    assert.equal(res.body.error.code, 'HIKE_NOT_FOUND');
  }
  assert.equal((await Hike.findById(id)).title, 'Secrète');
  // Identifiant mal formé : même réponse.
  assert.equal((await call('GET', '/hikes/pas-un-id', { token: bob })).status, 404);
});

test('l\'administrateur fait tout sur la randonnée d\'un autre, sans la voir dans sa propre liste', { skip }, async () => {
  const alice = await signup('alice');
  const id = (await create(alice, { title: 'Privée' })).body.hike.id;
  const admin = await adminToken();
  const opened = await call('GET', `/hikes/${id}`, { token: admin });
  assert.equal(opened.status, 200);
  assert.equal(opened.body.hike.title, 'Privée');
  assert.deepEqual((await call('GET', '/hikes', { token: admin })).body.hikes, []);
  // Décision de Gregory (14/12/2026) : l'admin modifie et supprime comme l'auteur.
  const renamed = await call('PATCH', `/hikes/${id}`, { token: admin, body: { title: 'Renommée' } });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.hike.owner, (await Hike.findById(id)).owner.toString(), 'l\'auteur ne change pas');
  assert.equal((await call('DELETE', `/hikes/${id}`, { token: admin })).status, 204);
  assert.deepEqual((await call('GET', '/hikes', { token: alice })).body.hikes, []);
});

test('aucune randonnée ne se duplique ; supprimer garde les bivouacs partagés', { skip }, async () => {
  const token = await signup('marcheur');
  const source = (await create(token, { title: 'Original', description: 'desc' })).body.hike;

  // Trace et bivouac posés directement en base (l'édition arrive aux lots 5 à 8).
  const hikeDoc = await Hike.findById(source.id);
  const shared = await Bivouac.create({ creator: hikeDoc.owner, lat: 45.9, lon: 6.8, name: 'Lac' });
  const own = await Bivouac.create({ creator: hikeDoc.owner, lat: 45.8, lon: 6.9, name: 'Col' });
  hikeDoc.waypoints = [{ lat: 45.8, lon: 6.7 }, { lat: 45.9, lon: 6.8, stop: 'bivouac', bivouac: shared._id, stageName: 'Jour 1' }, { lat: 46, lon: 6.9 }];
  hikeDoc.segments = [
    { mode: 'free', status: 'computed', coordinates: [[6.7, 45.8], [6.8, 45.9]] },
    { mode: 'free', status: 'computed', coordinates: [[6.8, 45.9], [6.9, 46]] },
  ];
  hikeDoc.stats.stageCount = 2;
  hikeDoc.stats.distance = 25000;
  hikeDoc.bivouacs = [shared._id];
  await hikeDoc.save();

  // Fonction retirée (décision de Gregory, 22/12/2026).
  assert.equal((await call('POST', `/hikes/${source.id}/duplicate`, { token, body: {} })).status, 404);
  assert.equal(await Hike.countDocuments(), 1);
  // Bivouac partagé par deux randonnées.
  const copy = await cloneHike(source.id);
  const opened = (await call('GET', `/hikes/${copy.id}`, { token })).body.hike;
  assert.equal(opened.bivouacs[0].otherHikes, 1);

  // Supprimer les randonnées garde les bivouacs (décision de Gregory, 14/12/2026).
  await Hike.updateOne({ _id: source.id }, { $push: { bivouacs: own._id } });
  await call('DELETE', `/hikes/${source.id}`, { token });
  await call('DELETE', `/hikes/${copy.id}`, { token });
  assert.equal(await Hike.countDocuments(), 0);
  assert.equal(await Bivouac.countDocuments(), 2);
});

// ---- Trace (lot 5) -------------------------------------------------------------------------

const TRACK = {
  waypoints: [{ lat: 50.0, lon: 5.0 }, { lat: 50.01, lon: 5.0 }, { lat: 50.01, lon: 5.01 }],
  segments: [
    { mode: 'routed', status: 'computed', coordinates: [[5.0, 50.0, 300], [5.0, 50.005, 310.5], [5.0, 50.01, 320]] },
    { mode: 'free', status: 'not_found', coordinates: [[5.0, 50.01], [5.01, 50.01]] },
  ],
};

test('enregistrer la trace : géométrie gardée, statistiques recalculées, dernier enregistrement gagne', { skip }, async () => {
  const token = await signup('traceur');
  const { id } = (await create(token, { title: 'Ardennes' })).body.hike;

  const saved = await call('PUT', `/hikes/${id}/track`, { token, body: TRACK });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.hike.waypoints.map(({ lat, lon }) => ({ lat, lon })), TRACK.waypoints);
  assert.deepEqual(saved.body.hike.segments, TRACK.segments);
  // 0,01° de latitude ≈ 1 112 m ; 0,01° de longitude à 50° N ≈ 715 m.
  assert.ok(Math.abs(saved.body.hike.distance - 1827) <= 3, `distance ${saved.body.hike.distance}`);
  assert.ok(logs.some((l) => l.type === 'activity' && l.action === 'update' && l.details?.part === 'track'));
  // Lot 6 : D+ (seuil de 5 m), D- et altitudes extrêmes ; la ligne droite reprend la dernière altitude.
  assert.deepEqual(
    [saved.body.hike.ascent, saved.body.hike.descent, saved.body.hike.minElevation, saved.body.hike.maxElevation],
    [20, 0, 300, 320],
  );

  // Dernier enregistrement gagne (décision 12) : pas de contrôle de version.
  const emptied = await call('PUT', `/hikes/${id}/track`, { token, body: { waypoints: [], segments: [] } });
  assert.equal(emptied.status, 200);
  assert.equal(emptied.body.hike.distance, 0);
  assert.deepEqual([emptied.body.hike.ascent, emptied.body.hike.minElevation], [0, null]);
});

test('enregistrer la trace : refus des données incohérentes et des autres utilisateurs', { skip }, async () => {
  const token = await signup('traceur');
  const other = await signup('voisin');
  const { id } = (await create(token, { title: 'Ardennes' })).body.hike;

  const bad = [
    {},
    { waypoints: TRACK.waypoints, segments: TRACK.segments.slice(1) },
    { ...TRACK, segments: [{ ...TRACK.segments[0], mode: 'teleport' }, TRACK.segments[1]] },
    { ...TRACK, segments: [{ ...TRACK.segments[0], coordinates: [[5, 50]] }, TRACK.segments[1]] },
    { ...TRACK, segments: [{ ...TRACK.segments[0], coordinates: [[5, 95], [5, 50]] }, TRACK.segments[1]] },
    { ...TRACK, waypoints: [{ lat: 'x', lon: 5 }, ...TRACK.waypoints.slice(1)] },
    // 501 points de passage : au-delà de la limite (décision de Gregory, 14/12/2026).
    {
      waypoints: Array.from({ length: 501 }, (_, i) => ({ lat: 50 + i * 1e-4, lon: 5 })),
      segments: Array.from({ length: 500 }, (_, i) => ({ mode: 'free', status: 'computed', coordinates: [[5, 50 + i * 1e-4], [5, 50 + (i + 1) * 1e-4]] })),
    },
  ];
  for (const body of bad) {
    const res = await call('PUT', `/hikes/${id}/track`, { token, body });
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 80));
    assert.equal(res.body.error.code, 'INVALID_TRACK');
  }
  assert.equal((await call('PUT', `/hikes/${id}/track`, { token: other, body: TRACK })).status, 404);
  assert.equal((await call('PUT', `/hikes/${id}/track`, { body: TRACK })).status, 401);
  // L'administrateur peut modifier la trace d'un autre (décision de Gregory, 14/12/2026).
  assert.equal((await call('PUT', `/hikes/${id}/track`, { token: await adminToken(), body: TRACK })).status, 200);
});

test('enregistrer la trace : une grande trace (plus de 1 Mo) est acceptée', { skip }, async () => {
  const token = await signup('traceur');
  const { id } = (await create(token, { title: 'GR 5' })).body.hike;
  const coordinates = Array.from({ length: 60000 }, (_, i) => [5 + i * 6e-6, 50 + i * 6e-6, 300.5]);
  const body = { waypoints: [{ lat: 50, lon: 5 }, { lat: 50.4, lon: 5.4 }], segments: [{ mode: 'routed', status: 'computed', coordinates }] };
  assert.ok(JSON.stringify(body).length > 1024 * 1024);
  const res = await call('PUT', `/hikes/${id}/track`, { token, body });
  assert.equal(res.status, 200);
  // Les autres routes restent limitées à 1 Mo.
  const big = await call('PATCH', `/hikes/${id}`, { token, body: { title: 'x', pad: 'y'.repeat(1100000) } });
  assert.equal(big.status, 413);
});

// ---- Étapes et bivouacs (lot 7) ----------------------------------------------------------

const free = (a, b) => ({ mode: 'free', status: 'computed', coordinates: [[a.lon, a.lat], [b.lon, b.lat]] });
function trackOf(points, finalStage) {
  return { waypoints: points, segments: points.slice(1).map((p, i) => free(points[i], p)), ...(finalStage ? { finalStage } : {}) };
}

test('étapes : un point bivouac crée le bivouac, coupe la randonnée, garde nom et note', { skip }, async () => {
  const token = await signup('bivouaqueur');
  const { id } = (await create(token, { title: 'Traversée' })).body.hike;
  const pts = [
    { lat: 50, lon: 5 },
    { lat: 50.01, lon: 5, stop: 'bivouac', bivouac: 'new:1', stageName: 'Crêtes', stageNote: 'long' },
    { lat: 50.02, lon: 5, stop: 'end' },
    { lat: 50.03, lon: 5 },
  ];
  const res = await call('PUT', `/hikes/${id}/track`, { token, body: trackOf(pts, { name: 'Retour', note: '' }) });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const hike = res.body.hike;
  const newId = res.body.created['new:1'];
  assert.ok(newId);
  assert.equal(hike.stageCount, 3);
  assert.equal(hike.waypoints[1].bivouac, newId);
  assert.equal(hike.waypoints[1].stageName, 'Crêtes');
  assert.equal(hike.waypoints[2].stop, 'end');
  assert.deepEqual(hike.finalStage, { name: 'Retour', note: '' });
  assert.deepEqual(hike.bivouacs.map((b) => [b.id, b.lat, b.lon, b.canMove, b.otherHikes]), [[newId, 50.01, 5, true, 0]]);
  assert.equal((await call('GET', '/hikes', { token })).body.hikes[0].stageCount, 3);

  // Déplacer le point déplace le bivouac.
  pts[1] = { ...pts[1], bivouac: newId, lat: 50.015 };
  await call('PUT', `/hikes/${id}/track`, { token, body: trackOf(pts) });
  assert.equal((await Bivouac.findById(newId)).lat, 50.015);

  // Couche « mes bivouacs » de la zone visible.
  const layer = await call('GET', '/bivouacs?bbox=4.9,49.9,5.1,50.1', { token });
  assert.deepEqual(layer.body.bivouacs.map((b) => b.id), [newId]);
  assert.equal((await call('GET', '/bivouacs?bbox=6,49.9,7,50.1', { token })).body.bivouacs.length, 0);
  assert.equal((await call('GET', '/bivouacs?bbox=x', { token })).body.error.code, 'INVALID_BBOX');
  // L'administrateur voit ceux de tous sur la carte (décision de Gregory, 17/12/2026, qui remplace
  // « les miens seulement, même pour l'administrateur » du 15/12).
  assert.deepEqual((await call('GET', '/bivouacs?bbox=4.9,49.9,5.1,50.1', { token: await adminToken() })).body.bivouacs.map((b) => b.id), [newId]);

  // Le point redevient simple : bivouac inutilisé ailleurs → supprimé (décision de Gregory, 15/12/2026).
  pts[1] = { lat: 50.015, lon: 5 };
  await call('PUT', `/hikes/${id}/track`, { token, body: trackOf(pts) });
  assert.equal(await Bivouac.countDocuments({ _id: newId }), 0);
});

test('bivouacs : nom automatique, cachés 24 h, puis communautaires, gardés tant qu\'une randonnée les utilise', { skip }, async () => {
  const token = await signup('bivouaqueur');
  const other = await signup('voisin');
  const { id } = (await create(token, { title: 'A' })).body.hike;
  const pts = [{ lat: 50, lon: 5 }, { lat: 50.01, lon: 5, stop: 'bivouac', bivouac: 'tmp' }];
  const saved = await call('PUT', `/hikes/${id}/track`, { token, body: trackOf(pts) });
  const bivId = saved.body.created.tmp;
  // Clé temporaire sans fiche : nom automatique (décision de Gregory, 18/12/2026, N4).
  assert.equal(saved.body.hike.bivouacs[0].name, 'A – étape 1');
  assert.equal(saved.body.hike.bivouacs[0].pending, true);

  // Moins de 24 h : invisible et inutilisable pour un autre.
  assert.equal((await call('PATCH', `/bivouacs/${bivId}`, { token: other, body: { name: 'X' } })).status, 404);
  const theirs = (await create(other, { title: 'B' })).body.hike;
  // (Repris seulement par un point à moins de 50 m : N7, voir community.test.js.)
  const stolen = await call('PUT', `/hikes/${theirs.id}/track`, { token: other, body: trackOf([{ lat: 50, lon: 5 }, { ...pts[1], lat: 50.5, bivouac: bivId }]) });
  assert.equal(stolen.status, 400);
  const renamed = await call('PATCH', `/bivouacs/${bivId}`, { token, body: { name: '  Lac Noir ' } });
  assert.equal(renamed.body.bivouac.name, 'Lac Noir');

  // Utilisé par une copie : gardé quand le point redevient simple. Le déplacer depuis la copie (créateur,
  // moins de 24 h) le déplace pour toutes.
  const copy = await cloneHike(id);
  await call('PUT', `/hikes/${id}/track`, { token, body: trackOf([{ lat: 50, lon: 5 }, { lat: 50.01, lon: 5 }]) });
  assert.equal(await Bivouac.countDocuments({ _id: bivId }), 1, 'la copie l\'utilise encore');
  await call('PUT', `/hikes/${copy.id}/track`, { token, body: trackOf([{ lat: 50, lon: 5 }, { ...pts[1], lat: 50.02, bivouac: bivId }]) });
  assert.equal((await Bivouac.findById(bivId)).lat, 50.02, 'déplacé pour toutes');

  // Après 24 h : communautaire ; un autre peut l'utiliser (B-23), sans le déplacer.
  const past = new Date(Date.now() - 25 * 3600 * 1000);
  await Bivouac.collection.updateOne({ _id: new mongoose.Types.ObjectId(bivId) }, { $set: { createdAt: past, communityAt: new Date(past.getTime() + 24 * 3600 * 1000) } });
  const used = await call('PUT', `/hikes/${theirs.id}/track`, { token: other, body: trackOf([{ lat: 50, lon: 5 }, { ...pts[1], lat: 50.02, bivouac: bivId }]) });
  assert.equal(used.status, 200, JSON.stringify(used.body));
  assert.equal(used.body.hike.bivouacs[0].canMove, false, 'un autre ne le déplace pas directement');
  assert.equal(used.body.hike.bivouacs[0].pending, false);

  // Communautaire : jamais supprimé automatiquement, même quand plus aucune randonnée ne l'utilise.
  await call('PUT', `/hikes/${copy.id}/track`, { token, body: trackOf([{ lat: 50, lon: 5 }]) });
  await call('PUT', `/hikes/${theirs.id}/track`, { token: other, body: trackOf([{ lat: 50, lon: 5 }]) });
  assert.equal(await Bivouac.countDocuments({ _id: bivId }), 1);

  // Clé invalide, arrêt inconnu, nom trop long : refusés.
  for (const w of [{ stop: 'bivouac' }, { stop: 'hotel' }, { stageName: 'x'.repeat(121) }]) {
    const res = await call('PUT', `/hikes/${id}/track`, { token, body: trackOf([{ lat: 50, lon: 5 }, { lat: 50.01, lon: 5, ...w }]) });
    assert.equal(res.status, 400, JSON.stringify(w));
  }
});

test('bivouacs : seul le propriétaire les déplace, l\'administrateur a tous les droits', { skip }, async () => {
  const token = await signup('bivouaqueur');
  const { id } = (await create(token, { title: 'A' })).body.hike;
  const bivId = (await call('PUT', `/hikes/${id}/track`, { token, body: trackOf([{ lat: 50, lon: 5 }, { lat: 50.01, lon: 5, stop: 'bivouac', bivouac: 't' }]) })).body.created.t;
  const admin = await adminToken();
  const opened = await call('GET', `/hikes/${id}`, { token: admin });
  assert.equal(opened.body.hike.bivouacs[0].canMove, true);
  await call('PUT', `/hikes/${id}/track`, { token: admin, body: trackOf([{ lat: 50, lon: 5 }, { lat: 50.05, lon: 5, stop: 'bivouac', bivouac: bivId }]) });
  assert.equal((await Bivouac.findById(bivId)).lat, 50.05);
});

test('paramètres de routage : valeurs par défaut, puis celles de l\'administrateur sans redémarrage', { skip }, async () => {
  await RoutingSettings.deleteMany({});
  assert.deepEqual(await loadRoutingSettings(), ROUTING_DEFAULTS);
  await RoutingSettings.create({ _id: 'global', SAC_scale_limit: 5, iswet: true });
  assert.deepEqual(await loadRoutingSettings(), { ...ROUTING_DEFAULTS, SAC_scale_limit: 5, iswet: true });
  await RoutingSettings.deleteMany({});
});

test('traces de la zone visible : les miennes, toutes pour l\'admin, seulement celles qui y passent', { skip }, async () => {
  const token = await signup('cartographe');
  const other = await signup('voisin');
  const admin = await adminToken();
  // Une trace en L : son emprise couvre la zone [5.05..5.08, 50.05..50.08] mais la trace n'y passe pas.
  const mine = (await create(token, { title: 'En L' })).body.hike.id;
  await call('PUT', `/hikes/${mine}/track`, { token, body: trackOf([{ lat: 50, lon: 5 }, { lat: 50, lon: 5.1 }, { lat: 50.1, lon: 5.1 }]) });
  const later = (await create(token, { title: 'Droite' })).body.hike.id;
  await call('PUT', `/hikes/${later}/track`, { token, body: trackOf([{ lat: 49.99, lon: 5.02 }, { lat: 50.01, lon: 5.02 }]) });
  const theirs = (await create(other, { title: 'Voisine' })).body.hike.id;
  await call('PUT', `/hikes/${theirs}/track`, { token: other, body: trackOf([{ lat: 50, lon: 5.01 }, { lat: 50.02, lon: 5.01 }]) });
  await create(token, { title: 'Vide' });

  const ids = (res) => res.body.hikes.map((h) => h.id);
  const strip = await call('GET', '/hikes?bbox=4.99,49.99,5.11,50.005', { token });
  assert.equal(strip.status, 200);
  assert.deepEqual(ids(strip), [mine, later]); // les plus anciennes d'abord, jamais celles des autres
  assert.equal(strip.body.truncated, false);
  assert.equal(strip.body.hikes[0].title, 'En L');
  assert.deepEqual(strip.body.hikes[0].line[0], [5, 50]);
  // Chiffres du panneau « Sur la carte » : les mêmes que ceux de la randonnée ouverte.
  const figures = ({ distance, ascent, stageCount }) => ({ distance, ascent, stageCount });
  const opened = figures((await call('GET', `/hikes/${mine}`, { token })).body.hike);
  assert.ok(opened.distance > 0);
  assert.equal(opened.stageCount, 1);
  assert.deepEqual(figures(strip.body.hikes[0]), opened);
  assert.deepEqual((await call('GET', '/hikes?bbox=5.05,50.05,5.08,50.08', { token })).body.hikes, []);
  assert.deepEqual(ids(await call('GET', '/hikes?bbox=4.99,49.99,5.11,50.005', { token: admin })), [mine, later, theirs]);

  // Icônes sous le zoom 12 : le point de départ seulement, s'il est dans la zone.
  const markers = await call('GET', '/hikes?bbox=4.9,49.9,5.05,50.05&markers=1', { token });
  assert.deepEqual(markers.body.hikes.map((h) => [h.id, h.point]), [[mine, [5, 50]], [later, [5.02, 49.99]]]);
  assert.equal(markers.body.hikes[0].line, undefined);
  assert.deepEqual(figures(markers.body.hikes[0]), opened);
  assert.equal(markers.body.truncated, false);
  // La trace en L passe dans cette zone, mais elle n'en part pas : pas d'icône.
  assert.deepEqual((await call('GET', '/hikes?bbox=5.09,50.05,5.2,50.2&markers=1', { token })).body.hikes, []);
  assert.deepEqual(ids(await call('GET', '/hikes?bbox=4.9,49.9,5.05,50.05&markers=1', { token: admin })), [mine, later, theirs]);

  // Filtre « zone visible » retiré (19/12/2026) : ?area= est ignoré, la liste montre toutes les miennes.
  const all = await call('GET', '/hikes?sort=title&area=5.05,50.05,5.08,50.08', { token });
  assert.equal(all.status, 200);
  assert.deepEqual(ids(all), ids(await call('GET', '/hikes?sort=title', { token })));
  assert.ok(all.body.hikes.length >= 2);
  assert.equal((await call('GET', '/hikes?bbox=1,2,3', { token })).status, 400);
  assert.deepEqual(ids(await call('GET', '/hikes?bbox=4.99,49.99,5.11,50.005')), [], 'visiteur : aucune randonnée privée');

  // Contour recalculé quand la trace change, pas pour un simple renommage ; copie comprise.
  await call('PUT', `/hikes/${later}/track`, { token, body: trackOf([{ lat: 51, lon: 6 }, { lat: 51.01, lon: 6 }]) });
  assert.deepEqual(ids(await call('GET', '/hikes?bbox=4.99,49.99,5.11,50.005', { token })), [mine]);
  const copy = (await cloneHike(mine)).id;
  assert.deepEqual(ids(await call('GET', '/hikes?bbox=4.99,49.99,5.11,50.005', { token })), [mine, copy]);

  // Randonnée enregistrée avant le contour : calculé au démarrage, sans changer sa date de modification.
  await Hike.collection.updateOne({ _id: new mongoose.Types.ObjectId(theirs) }, { $unset: { outline: '' } });
  const before = (await Hike.findById(theirs)).updatedAt.getTime();
  assert.ok((await Hike.backfillOutlines()) >= 1);
  const filled = await Hike.findById(theirs);
  assert.equal(filled.outline.west, 5.01);
  assert.equal(filled.updatedAt.getTime(), before);
});

// ---- Publication (lot B1) -------------------------------------------------------------------

async function createTraced(token, body) {
  const { id } = (await create(token, body)).body.hike;
  const res = await call('PUT', `/hikes/${id}/track`, { token, body: TRACK });
  assert.equal(res.status, 200);
  return res.body.hike;
}

const hikeActions = () => logs.filter((l) => l.type === 'activity' && l.details?.object === 'hike').map((l) => l.action);

test('publier puis rendre privée : état, date et journal', { skip }, async () => {
  const alice = await signup('alice');
  const hike = await createTraced(alice, { title: 'Crêtes', description: 'Deux jours' });
  assert.equal(hike.publishedAt, null);
  logs.length = 0;

  const published = await call('PATCH', `/hikes/${hike.id}`, { token: alice, body: { visibility: 'public' } });
  assert.equal(published.status, 200);
  assert.equal(published.body.hike.visibility, 'public');
  const date = published.body.hike.publishedAt;
  assert.ok(Date.parse(date));
  const [listed] = (await call('GET', '/hikes', { token: alice })).body.hikes;
  assert.deepEqual([listed.visibility, listed.publishedAt], ['public', date]);

  // Déjà publique : la date de publication ne bouge pas ; la modification reste possible (B-25).
  const again = await call('PATCH', `/hikes/${hike.id}`, { token: alice, body: { visibility: 'public', title: 'Crêtes 2' } });
  assert.deepEqual([again.status, again.body.hike.publishedAt, again.body.hike.title], [200, date, 'Crêtes 2']);

  const hidden = await call('PATCH', `/hikes/${hike.id}`, { token: alice, body: { visibility: 'private' } });
  assert.deepEqual([hidden.body.hike.visibility, hidden.body.hike.publishedAt], ['private', null]);
  assert.deepEqual(hikeActions(), ['publish', 'update', 'unpublish']);
});

test('publier demande une description, et une randonnée publique la garde', { skip }, async () => {
  const alice = await signup('alice');
  const id = (await createTraced(alice, { title: 'Sans texte' })).id;
  const patch = (body) => call('PATCH', `/hikes/${id}`, { token: alice, body });

  for (const body of [{ visibility: 'public' }, { visibility: 'public', description: '   ' }]) {
    const res = await patch(body);
    assert.deepEqual([res.status, res.body.error.code], [400, 'PUBLISH_INCOMPLETE']);
  }
  assert.equal((await Hike.findById(id)).visibility, 'private');
  for (const visibility of ['secret', null, true]) {
    assert.equal((await patch({ visibility })).body.error.code, 'INVALID_VISIBILITY');
  }

  // Description et publication en un seul appel (dialogue « Publier »).
  assert.equal((await patch({ visibility: 'public', description: 'Au calme' })).status, 200);
  assert.equal((await patch({ description: '' })).body.error.code, 'PUBLISH_INCOMPLETE');
  assert.equal((await Hike.findById(id)).description, 'Au calme');
  // Rendre privée et vider la description en même temps : permis.
  assert.equal((await patch({ visibility: 'private', description: '' })).status, 200);
});

test('lot B2 : une randonnée publique se lit, sans se modifier ; privée, elle reste introuvable', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const id = (await createTraced(alice, { title: 'Crêtes', description: 'Deux jours' })).id;
  const writes = [
    ['PATCH', `/hikes/${id}`, { visibility: 'private' }],
    ['PUT', `/hikes/${id}/track`, TRACK],
    ['POST', `/hikes/${id}/import`, {}],
    ['DELETE', `/hikes/${id}`],
  ];
  const refused = async (status, code) => {
    for (const [method, path, body] of writes) {
      const res = await call(method, path, { token: bob, body });
      assert.deepEqual([res.status, res.body.error.code], [status, code], `${method} ${path}`);
    }
  };
  assert.equal((await call('GET', `/hikes/${id}`, { token: bob })).status, 404);
  await refused(404, 'HIKE_NOT_FOUND');

  await call('PATCH', `/hikes/${id}`, { token: alice, body: { visibility: 'public' } });
  const before = (await Hike.findById(id)).updatedAt.getTime();
  assert.equal((await call('GET', `/hikes/${id}`)).status, 200, 'sans compte aussi (lot B7)');
  assert.deepEqual((await call('GET', '/hikes', { token: bob })).body.hikes, []);
  const read = (await call('GET', `/hikes/${id}`, { token: bob })).body.hike;
  assert.deepEqual([read.title, read.description, read.author.login, read.mine, read.canEdit], ['Crêtes', 'Deux jours', 'alice', false, false]);
  assert.equal(read.waypoints.length, TRACK.waypoints.length);
  assert.ok(read.publishedAt);
  await refused(403, 'HIKE_READ_ONLY');
  assert.deepEqual([(await Hike.findById(id)).visibility, (await Hike.findById(id)).updatedAt.getTime()], ['public', before]);

  const own = (await call('GET', `/hikes/${id}`, { token: alice })).body.hike;
  assert.deepEqual([own.mine, own.canEdit], [true, true]);
  const asAdmin = (await call('GET', `/hikes/${id}`, { token: await adminToken() })).body.hike;
  assert.deepEqual([asAdmin.mine, asAdmin.canEdit], [false, true]);

  // Compte supprimé : la randonnée publique reste, sans pseudo (B-06).
  await User.deleteOne({ login: 'alice' });
  assert.equal((await call('GET', `/hikes/${id}`, { token: bob })).body.hike.author.login, null);
});

test('favoris (B-41) : randonnée publique d\'un autre seulement, sans copie', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const id = (await createTraced(alice, { title: 'Crêtes', description: 'Deux jours' })).id;
  const fav = (method, token, hikeId = id) => call(method, `/hikes/${hikeId}/favorite`, { token });
  const list = async (token) => (await call('GET', '/account/favorites', { token })).body.favorites;
  const setVisibility = (visibility) => call('PATCH', `/hikes/${id}`, { token: alice, body: { visibility } });

  // Privée : introuvable pour bob, refusée à son auteur et à l'admin.
  assert.equal((await fav('PUT', bob)).status, 404);
  for (const token of [alice, await adminToken()]) assert.equal((await fav('PUT', token)).body.error.code, 'FAVORITE_NOT_ALLOWED');
  await setVisibility('public');
  assert.equal((await fav('PUT', alice)).body.error.code, 'FAVORITE_NOT_ALLOWED');
  assert.deepEqual([(await fav('PUT')).status, (await call('GET', '/account/favorites')).status], [401, 401]);
  assert.equal((await fav('PUT', bob, 'zzz')).status, 404);
  assert.equal((await fav('DELETE', bob, 'zzz')).status, 404);

  const read = async () => (await call('GET', `/hikes/${id}`, { token: bob })).body.hike.favorite;
  assert.equal(await read(), false);
  // Deux ajouts en même temps : un seul favori.
  const added = await Promise.all([fav('PUT', bob), fav('PUT', bob)]);
  assert.deepEqual(added.map((r) => [r.status, r.body]), [[200, { favorite: true }], [200, { favorite: true }]]);
  assert.deepEqual([await read(), await Favorite.countDocuments(), await Hike.countDocuments()], [true, 1, 1]);
  const [hike] = await list(bob);
  assert.deepEqual([hike.id, hike.title, hike.author.login, hike.distance > 0, Boolean(hike.addedAt)], [id, 'Crêtes', 'alice', true, true]);
  assert.deepEqual([await list(alice), (await call('GET', '/hikes', { token: bob })).body.hikes], [[], []]);

  // Toujours la version actuelle de l'original.
  await call('PATCH', `/hikes/${id}`, { token: alice, body: { title: 'Grandes crêtes' } });
  assert.equal((await list(bob))[0].title, 'Grandes crêtes');
  // Redevenue privée : plus montrée ; publiée à nouveau, elle revient.
  await setVisibility('private');
  assert.deepEqual(await list(bob), []);
  await setVisibility('public');
  assert.equal((await list(bob)).length, 1);

  assert.equal((await fav('DELETE', bob)).status, 204);
  assert.equal((await fav('DELETE', bob)).status, 204);
  assert.deepEqual([await list(bob), await read()], [[], false]);

  // Supprimée : ses favoris aussi.
  await fav('PUT', bob);
  await call('DELETE', `/hikes/${id}`, { token: alice });
  assert.equal(await Favorite.countDocuments(), 0);
});

test('lot B3 : exporter le GPX d\'une randonnée publique d\'un autre (B-22)', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const id = (await createTraced(alice, { title: 'Crêtes', description: 'Deux jours' })).id;
  const gpx = async (token) => {
    const res = await fetch(`${baseUrl}/api/hikes/${id}/gpx`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return [res.status, (await res.text()).replace(/<time>.*?<\/time>/g, '')];
  };
  assert.equal((await gpx(bob))[0], 404);
  await call('PATCH', `/hikes/${id}`, { token: alice, body: { visibility: 'public' } });
  assert.equal((await gpx())[0], 401);
  const [status, content] = await gpx(bob);
  assert.equal(status, 200);
  assert.equal(content, (await gpx(alice))[1]);
});

test('favoris (B-41) : suppression de compte et export des données', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const publish = async (token, title) => {
    const { id } = await createTraced(token, { title, description: 'x' });
    await call('PATCH', `/hikes/${id}`, { token, body: { visibility: 'public' } });
    return id;
  };
  const kept = await publish(alice, 'Reste');
  const hidden = await publish(alice, 'Cachée');
  const bobs = await publish(bob, 'À bob');
  for (const [token, id] of [[bob, kept], [bob, hidden], [alice, bobs]]) assert.equal((await call('PUT', `/hikes/${id}/favorite`, { token })).status, 200);
  await call('PATCH', `/hikes/${hidden}`, { token: alice, body: { visibility: 'private' } });

  const { files } = await buildAccountExport((await User.findOne({ login: 'bob' }))._id);
  const data = JSON.parse(files.find((f) => f.name === 'donnees.json').content);
  assert.deepEqual(data.favorites.map((f) => [f.id, f.kind, f.title, f.author]), [[kept, 'hike', 'Reste', 'alice']]);

  // Compte d'alice supprimé : ses favoris et sa randonnée privée partent, la publique reste chez bob.
  await deleteAccount((await User.findOne({ login: 'alice' }))._id, { by: 'self', logger: createLogger({ store: { insert: async () => {} } }) });
  const left = (await call('GET', '/account/favorites', { token: bob })).body.favorites;
  assert.deepEqual(left.map((h) => [h.id, h.author.login]), [[kept, null]]);
  assert.equal(await Favorite.countDocuments(), 1);
});

test('l\'administrateur dépublie la randonnée d\'un autre, mais ne la publie pas', { skip }, async () => {
  const alice = await signup('alice');
  const admin = await adminToken();
  const id = (await createTraced(alice, { title: 'Crêtes', description: 'Deux jours' })).id;
  const patch = (visibility) => call('PATCH', `/hikes/${id}`, { token: admin, body: { visibility } });

  const refused = await patch('public');
  assert.deepEqual([refused.status, refused.body.error.code], [403, 'PUBLISH_FORBIDDEN']);
  await call('PATCH', `/hikes/${id}`, { token: alice, body: { visibility: 'public' } });
  // Modifier une randonnée publique d'un autre sans toucher à sa visibilité reste permis (ADM-08).
  assert.equal((await call('PATCH', `/hikes/${id}`, { token: admin, body: { title: 'Corrigé', visibility: 'public' } })).status, 200);
  assert.equal((await patch('private')).body.hike.visibility, 'private');

  // Les siennes : comme tout utilisateur (ADM-10).
  const own = (await createTraced(admin, { title: 'À moi', description: 'x' })).id;
  assert.equal((await call('PATCH', `/hikes/${own}`, { token: admin, body: { visibility: 'public' } })).status, 200);
});

test('publier demande une trace, et une randonnée publique la garde', { skip }, async () => {
  const alice = await signup('alice');
  const id = (await create(alice, { title: 'Vide', description: 'Sans trace' })).body.hike.id;
  const publish = () => call('PATCH', `/hikes/${id}`, { token: alice, body: { visibility: 'public' } });
  const track = (body) => call('PUT', `/hikes/${id}/track`, { token: alice, body });
  const empty = { waypoints: [], segments: [] };

  const refused = await publish();
  assert.deepEqual([refused.status, refused.body.error.code], [400, 'PUBLISH_WITHOUT_TRACK']);
  assert.equal((await Hike.findById(id)).visibility, 'private');
  assert.equal((await track(TRACK)).status, 200);
  assert.equal((await publish()).status, 200);

  // Vider la trace, ou n'en garder qu'un point : refusé, la version publique reste entière.
  for (const body of [empty, { waypoints: [TRACK.waypoints[0]], segments: [] }]) {
    const res = await track(body);
    assert.deepEqual([res.status, res.body.error.code], [400, 'PUBLISH_WITHOUT_TRACK']);
  }
  assert.equal((await Hike.findById(id)).waypoints.length, TRACK.waypoints.length);
  // Redevenue privée, elle peut être vidée.
  await call('PATCH', `/hikes/${id}`, { token: alice, body: { visibility: 'private' } });
  assert.equal((await track(empty)).status, 200);
});

test('lot B2 : carte, les miennes d\'abord, puis les publiques des autres', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const shared = (await createTraced(alice, { title: 'Publique', description: 'x' })).id;
  const secret = (await createTraced(alice, { title: 'Privée', description: 'x' })).id;
  await call('PATCH', `/hikes/${shared}`, { token: alice, body: { visibility: 'public' } });
  const own = (await createTraced(bob, { title: 'À bob' })).id;

  for (const extra of ['', '&markers=1']) {
    const list = async (token) => (await call('GET', `/hikes?bbox=-180,-90,180,90${extra}`, { token })).body.hikes;
    assert.deepEqual((await list(bob)).map((h) => [h.id, h.mine, h.author.login]), [[own, true, 'bob'], [shared, false, 'alice']]);
    assert.deepEqual((await list(alice)).map((h) => h.id), [shared, secret]);
    assert.deepEqual((await list(await adminToken())).map((h) => h.id), [shared, secret, own]);
  }

  // Dépubliée (B-03) : elle disparaît de la carte des autres et ne se lit plus.
  await call('PATCH', `/hikes/${shared}`, { token: alice, body: { visibility: 'private' } });
  assert.deepEqual((await call('GET', '/hikes?bbox=-180,-90,180,90', { token: bob })).body.hikes.map((h) => h.id), [own]);
  assert.equal((await call('GET', `/hikes/${shared}`, { token: bob })).status, 404);
});
