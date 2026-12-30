// Tests des bivouacs et POI du lot 8 (bivouac isolé, attributs, altitude BRouter, suppression, POI),
// revus pour les bivouacs et POI communautaires (18/12/2026 ; règles propres : community.test.js),
// contre une vraie base MongoDB. Ignorés sauf si TEST_MONGODB_URI est défini.
// La base indiquée est VIDÉE par ces tests (nom suffixé « -places ») : ne jamais pointer vers une
// base réelle. BRouter est simulé.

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
import { RoutingError } from '../server/services/routing.js';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';
const ADMIN = { login: 'chef', password: 'mot-de-passe-admin' };

let server;
let baseUrl;
const logs = [];
// BRouter simulé : altitude = 1000 + lat × 10 ; 'down' → panne.
const brouter = {
  state: 'up',
  calls: 0,
  async route() {
    throw new RoutingError('unavailable', 'non utilisé');
  },
  async elevation(point) {
    brouter.calls += 1;
    if (brouter.state === 'down') throw new RoutingError('unavailable', 'test');
    return Math.round((1000 + point.lat * 10) * 10) / 10;
  },
};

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
  return (await call('POST', '/auth/login', { body: ADMIN })).body.token;
}

const free = (a, b) => ({ mode: 'free', status: 'computed', coordinates: [[a.lon, a.lat], [b.lon, b.lat]] });
const routed = (a, b) => ({ mode: 'routed', status: 'computed', coordinates: [[a.lon, a.lat, 500], [b.lon, b.lat, 600]] });
function trackOf(points, seg = free) {
  return { waypoints: points, segments: points.slice(1).map((p, i) => seg(points[i], p)) };
}
// Fait vieillir un point de plus de 24 h : il devient communautaire.
async function age(model, id) {
  const past = new Date(Date.now() - 25 * 60 * 60 * 1000);
  await model.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { createdAt: past, communityAt: new Date(past.getTime() + 24 * 60 * 60 * 1000) } });
}

async function hikeWith(token, title, points, seg) {
  const { id } = (await call('POST', '/hikes', { token, body: { title } })).body.hike;
  const res = await call('PUT', `/hikes/${id}/track`, { token, body: trackOf(points, seg) });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-places`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), AuthToken.init(), EmailToken.init(), Hike.init(), Bivouac.init(), Poi.init()]);
  const logger = createLogger({ store: { insert: async (e) => logs.push(e) } });
  const app = createApp({
    isDatabaseConnected: () => true,
    logger,
    router: brouter,
    elevationSettings: async () => ({}),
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
  await Promise.all([User.deleteMany({}), AuthToken.deleteMany({}), EmailToken.deleteMany({}), Hike.deleteMany({}), Bivouac.deleteMany({}), Poi.deleteMany({})]);
  await ensureAdmin(ADMIN);
  logs.length = 0;
  brouter.state = 'up';
});

// Lecture des points communautaires sans compte (lot B7) : visitor.test.js.
test('visiteur sans jeton : ni création, ni modification, ni suppression', { skip }, async () => {
  const id = '0123456789abcdef01234567';
  for (const [method, path] of ['/bivouacs', '/pois'].flatMap((p) => [['POST', p], ['PATCH', `${p}/${id}`], ['DELETE', `${p}/${id}`]])) {
    assert.equal((await call(method, path, { body: method === 'DELETE' ? undefined : {} })).status, 401, `${method} ${path}`);
  }
});

test('bivouac isolé : créé seul, altitude BRouter, attributs, liste de la zone visible', { skip }, async () => {
  const token = await signup('bivouaqueur');
  const res = await call('POST', '/bivouacs', {
    token,
    body: { lat: 45, lon: 6, name: ' Lac Vert ', attributes: { water: 'yes', tentCapacity: 3 }, remarks: 'Abrité du vent' },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const b = res.body.bivouac;
  assert.equal(b.kind, 'bivouac');
  assert.equal(b.name, 'Lac Vert');
  assert.equal(b.elevation, 1450, 'altitude demandée à BRouter (A-51)');
  assert.deepEqual(b.attributes, { water: 'yes', shelter: 'unknown', flat: 'unknown', tentCapacity: 3 });
  assert.equal(b.remarks, 'Abrité du vent');
  assert.deepEqual(b.hikes, []);
  assert.ok(logs.some((l) => l.type === 'activity' && l.action === 'create' && l.details?.object === 'bivouac'));

  // Liste = zone visible (décision de Gregory, 18/12/2026) ; pendant 24 h, sablier (pending), l'admin le voit.
  assert.equal((await call('GET', '/bivouacs', { token })).body.error.code, 'INVALID_BBOX');
  const list = await call('GET', '/bivouacs?bbox=5.9,44.9,6.1,45.1', { token });
  assert.deepEqual(list.body.bivouacs.map((x) => [x.name, x.elevation, x.pending]), [['Lac Vert', 1450, true]]);
  assert.equal((await call('GET', '/bivouacs?bbox=5.9,44.9,6.1,45.1', { token: await adminToken() })).body.bivouacs.length, 1);

  // Modifier les attributs : seuls ceux envoyés changent.
  const patched = await call('PATCH', `/bivouacs/${b.id}`, { token, body: { attributes: { flat: 'no' }, description: 'Près du lac' } });
  assert.deepEqual(patched.body.bivouac.attributes, { water: 'yes', shelter: 'unknown', flat: 'no', tentCapacity: 3 });
  assert.equal(patched.body.bivouac.description, 'Près du lac');

  // Valeurs refusées.
  for (const body of [{ attributes: { water: 'peut-être' } }, { attributes: { tentCapacity: -1 } }, { attributes: { tentCapacity: 1.5 } }, { name: 'x'.repeat(121) }, { lat: 'a', lon: 6 }]) {
    assert.equal((await call('PATCH', `/bivouacs/${b.id}`, { token, body })).status, 400, JSON.stringify(body));
  }
  assert.equal((await call('POST', '/bivouacs', { token, body: { lat: 95, lon: 6, name: 'x' } })).body.error.code, 'INVALID_POSITION');
  // Nom obligatoire (règle simplifiée du 18/12/2026).
  assert.equal((await call('POST', '/bivouacs', { token, body: { lat: 47, lon: 6 } })).body.error.code, 'NAME_REQUIRED');
  assert.equal((await call('PATCH', `/bivouacs/${b.id}`, { token, body: { name: ' ' } })).body.error.code, 'NAME_REQUIRED');

  // BRouter en panne : bivouac créé quand même, sans altitude, panne journalisée.
  brouter.state = 'down';
  const down = await call('POST', '/bivouacs', { token, body: { lat: 46, lon: 6, name: 'Col' } });
  assert.equal(down.status, 201);
  assert.equal(down.body.bivouac.elevation, null);
  assert.ok(logs.some((l) => l.type === 'error'));
});

test('bivouac de moins de 24 h : fiche et modification réservées au créateur et à l\'administrateur', { skip }, async () => {
  const token = await signup('bivouaqueur');
  const other = await signup('voisin');
  const { id } = (await call('POST', '/bivouacs', { token, body: { lat: 45, lon: 6, name: 'Caché' } })).body.bivouac;
  for (const [method, body] of [['GET'], ['PATCH', { name: 'x' }], ['DELETE']]) {
    const res = await call(method, `/bivouacs/${id}`, { token: other, body });
    assert.equal(res.status, 404, method);
    assert.equal(res.body.error.code, 'BIVOUAC_NOT_FOUND');
  }
  const admin = await adminToken();
  assert.equal((await call('GET', `/bivouacs/${id}`, { token: admin })).status, 200);
  assert.equal((await call('PATCH', `/bivouacs/${id}`, { token: admin, body: { name: 'Vu' } })).body.bivouac.name, 'Vu');
});

test('bivouac déplacé depuis sa fiche : toutes ses randonnées suivent, segments à recalculer', { skip }, async () => {
  const token = await signup('bivouaqueur');
  const pts = [{ lat: 50, lon: 5 }, { lat: 50.01, lon: 5, stop: 'bivouac', bivouac: 'n', stageName: 'Jour 1' }, { lat: 50.02, lon: 5 }];
  const first = await hikeWith(token, 'A', pts, routed);
  const bivId = first.created.n;
  assert.equal((await Bivouac.findById(bivId)).elevation, 1500.1, 'altitude du bivouac créé par la trace');
  const copy = await cloneHike(first.hike.id);

  const moved = await call('PATCH', `/bivouacs/${bivId}`, { token, body: { lat: 50.012, lon: 5.001 } });
  assert.equal(moved.status, 200);
  assert.equal(moved.body.bivouac.elevation, 1500.1);
  assert.deepEqual(moved.body.bivouac.hikes.map((h) => h.title).sort(), ['A', 'A']);
  for (const hikeId of [first.hike.id, copy.id]) {
    const hike = (await call('GET', `/hikes/${hikeId}`, { token })).body.hike;
    assert.deepEqual([hike.waypoints[1].lat, hike.waypoints[1].lon], [50.012, 5.001]);
    assert.deepEqual(hike.segments.map((s) => s.status), ['pending', 'pending'], 'recalculés à l\'ouverture');
    assert.deepEqual(hike.segments[0].coordinates.at(-1), [5.001, 50.012]);
  }

  // Déplacé par le point d'une randonnée : l'autre suit aussi (lot 7, maintenant appliqué en base).
  const again = [pts[0], { ...pts[1], bivouac: bivId, lat: 50.015 }, pts[2]];
  await call('PUT', `/hikes/${first.hike.id}/track`, { token, body: trackOf(again) });
  const other = (await call('GET', `/hikes/${copy.id}`, { token })).body.hike;
  assert.equal(other.waypoints[1].lat, 50.015);
  assert.equal((await Bivouac.findById(bivId)).elevation, 1500.2);
});

test('supprimer un bivouac utilisé : le point devient une fin d\'étape, les étapes restent', { skip }, async () => {
  const token = await signup('bivouaqueur');
  const pts = [{ lat: 50, lon: 5 }, { lat: 50.01, lon: 5, stop: 'bivouac', bivouac: 'n', stageName: 'Crêtes', stageNote: 'long' }, { lat: 50.02, lon: 5 }];
  const { hike, created } = await hikeWith(token, 'Traversée', pts);
  const bivId = created.n;
  assert.deepEqual((await call('GET', `/bivouacs/${bivId}`, { token })).body.bivouac.hikes, [{ id: hike.id, title: 'Traversée' }]);

  const res = await call('DELETE', `/bivouacs/${bivId}`, { token });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.detached, [{ id: hike.id, title: 'Traversée' }]);
  assert.equal(await Bivouac.countDocuments({ _id: bivId }), 0);
  const after = (await call('GET', `/hikes/${hike.id}`, { token })).body.hike;
  assert.equal(after.waypoints[1].stop, 'end');
  assert.equal(after.waypoints[1].bivouac, null);
  assert.equal(after.waypoints[1].stageName, 'Crêtes');
  assert.equal(after.stageCount, 2);
  assert.deepEqual(after.bivouacs, []);
});

test('bivouac isolé ajouté puis retiré d\'une randonnée : gardé dans la liste', { skip }, async () => {
  const token = await signup('bivouaqueur');
  const iso = (await call('POST', '/bivouacs', { token, body: { lat: 50.01, lon: 5, name: 'Seul' } })).body.bivouac;
  const { hike } = await hikeWith(token, 'A', [{ lat: 50, lon: 5 }, { lat: 50.01, lon: 5, stop: 'bivouac', bivouac: iso.id }]);
  assert.equal(hike.bivouacs[0].id, iso.id);
  await call('PUT', `/hikes/${hike.id}/track`, { token, body: trackOf([{ lat: 50, lon: 5 }, { lat: 50.01, lon: 5 }]) });
  assert.equal(await Bivouac.countDocuments({ _id: iso.id }), 1);
});

test('POI : créer, lister par zone, filtrer par type, modifier, supprimer', { skip }, async () => {
  const token = await signup('marcheur');
  const other = await signup('voisin');
  const water = await call('POST', '/pois', { token, body: { type: 'water', lat: 45, lon: 6, name: 'Source', remarks: 'Tarie en août' } });
  assert.equal(water.status, 201, JSON.stringify(water.body));
  assert.equal(water.body.poi.kind, 'water');
  assert.equal(water.body.poi.elevation, 1450);
  // Nom obligatoire (décision de Gregory, 18/12/2026).
  assert.equal((await call('POST', '/pois', { token, body: { type: 'danger', lat: 45.5, lon: 6 } })).body.error.code, 'NAME_REQUIRED');
  assert.equal((await call('POST', '/pois', { token, body: { type: 'danger', lat: 45.5, lon: 6, name: '  ' } })).body.error.code, 'NAME_REQUIRED');
  await call('POST', '/pois', { token, body: { type: 'danger', lat: 45.5, lon: 6, name: 'Éboulis' } });
  assert.equal((await call('POST', '/pois', { token, body: { type: 'refuge', lat: 45, lon: 6, name: 'x' } })).body.error.code, 'INVALID_POI_TYPE');

  const zone = await call('GET', '/pois?bbox=5.9,44.9,6.1,45.1', { token });
  assert.deepEqual(zone.body.pois.map((p) => p.name), ['Source']);
  assert.equal((await call('GET', '/pois?bbox=5.9,44.9,6.1,45.6', { token })).body.pois.length, 2);
  // Caché des autres pendant 24 h, puis communautaire (règle simplifiée du 18/12/2026).
  assert.equal((await call('GET', '/pois?bbox=5.9,44.9,6.1,45.6', { token: other })).body.pois.length, 0);
  assert.equal((await call('PATCH', `/pois/${water.body.poi.id}`, { token, body: { name: '' } })).body.error.code, 'NAME_REQUIRED');
  const patched = await call('PATCH', `/pois/${water.body.poi.id}`, { token, body: { type: 'viewpoint', lat: 45.1, lon: 6 } });
  assert.equal(patched.body.poi.kind, 'viewpoint');
  assert.equal(patched.body.poi.elevation, 1451);
  for (const p of await Poi.find()) await age(Poi, p._id.toString());
  assert.equal((await call('GET', '/pois?bbox=5.9,44.9,6.1,45.6', { token: other })).body.pois.length, 2);
  const seen = await call('GET', `/pois/${water.body.poi.id}`, { token: other });
  assert.equal(seen.status, 200);
  assert.deepEqual(seen.body.poi.creator, { id: water.body.poi.creator.id, login: 'marcheur' });
  assert.equal(seen.body.poi.canMove, false, 'un autre demande à l\'administrateur');
  assert.equal(seen.body.poi.canEdit, false);
  assert.equal((await call('DELETE', `/pois/${water.body.poi.id}`, { token: await adminToken() })).status, 204);
  assert.equal(await Poi.countDocuments({}), 1);
});

test('altitude corrigée à la main, puis recalculée par BRouter au déplacement', { skip }, async () => {
  const token = await signup('altiste');
  for (const [path, extra] of [['/bivouacs', {}], ['/pois', { type: 'water' }]]) {
    const created = await call('POST', path, { token, body: { lat: 45, lon: 6, ...extra, name: 'Source' } });
    const item = created.body.bivouac ?? created.body.poi;
    let res = await call('PATCH', `${path}/${item.id}`, { token, body: { elevation: 1532.4 } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal((res.body.bivouac ?? res.body.poi).elevation, 1532, 'arrondie au mètre');
    res = await call('PATCH', `${path}/${item.id}`, { token, body: { elevation: null } });
    assert.equal((res.body.bivouac ?? res.body.poi).elevation, null, 'null = inconnue');
    for (const bad of [10000, -600, 'haut']) {
      res = await call('PATCH', `${path}/${item.id}`, { token, body: { elevation: bad } });
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'INVALID_ELEVATION');
    }
    await call('PATCH', `${path}/${item.id}`, { token, body: { elevation: 2000 } });
    res = await call('PATCH', `${path}/${item.id}`, { token, body: { lat: 46, lon: 6 } });
    assert.equal((res.body.bivouac ?? res.body.poi).elevation, 1460, 'un déplacement recalcule l\'altitude (BRouter)');
  }
});

// Règle simplifiée (décisions de Gregory, 18/12/2026) : sur la carte, chacun voit les points
// communautaires (plus de 24 h) et les siens ; l'administrateur voit tout (comme les traces, 17/12/2026).
test('carte : points communautaires pour tous, points de moins de 24 h pour leur créateur et l\'admin', { skip }, async () => {
  const alice = await signup('alice-carte');
  const bob = await signup('bob-carte');
  const admin = await adminToken();
  const old = (await call('POST', '/bivouacs', { token: alice, body: { lat: 45, lon: 6, name: 'Bivouac Alice' } })).body.bivouac;
  await call('POST', '/bivouacs', { token: alice, body: { lat: 45.03, lon: 6, name: 'Récent' } });
  const source = (await call('POST', '/pois', { token: alice, body: { type: 'water', lat: 45.01, lon: 6, name: 'Source Alice' } })).body.poi;
  const adm = (await call('POST', '/bivouacs', { token: admin, body: { lat: 45.02, lon: 6, name: 'Bivouac Admin' } })).body.bivouac;
  await call('POST', '/bivouacs', { token: alice, body: { lat: 47, lon: 6, name: 'Hors zone' } });
  for (const id of [old.id, adm.id]) await age(Bivouac, id);
  await age(Poi, source.id);
  const bbox = 'bbox=5.9,44.9,6.1,45.1';

  const names = (res, key) => res.body[key].map((x) => x.name).sort();
  assert.deepEqual(names(await call('GET', `/bivouacs?${bbox}`, { token: admin }), 'bivouacs'), ['Bivouac Admin', 'Bivouac Alice', 'Récent']);
  assert.deepEqual(names(await call('GET', `/bivouacs?${bbox}`, { token: alice }), 'bivouacs'), ['Bivouac Admin', 'Bivouac Alice', 'Récent']);
  assert.deepEqual(names(await call('GET', `/bivouacs?${bbox}`, { token: bob }), 'bivouacs'), ['Bivouac Admin', 'Bivouac Alice']);
  assert.deepEqual(names(await call('GET', `/pois?${bbox}`, { token: bob }), 'pois'), ['Source Alice']);
  const own = (await call('GET', `/bivouacs?${bbox}`, { token: alice })).body.bivouacs.find((b) => b.name === 'Récent');
  assert.equal(own.pending, true, 'sablier sur la carte');
  assert.ok(own.creator?.id, 'créateur renvoyé (filtre « créés par moi »)');
  // Pseudo du créateur, montré dans la liste « Sur la carte » ; null pour un compte supprimé.
  assert.equal(own.creator.login, 'alice-carte');
  const poiOf = async () => (await call('GET', `/pois?${bbox}`, { token: bob })).body.pois[0].creator.login;
  assert.equal(await poiOf(), 'alice-carte');
  await User.deleteOne({ login: 'alice-carte' });
  assert.equal(await poiOf(), null);
});
