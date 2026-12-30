// Tests des bivouacs et POI communautaires (décisions de Gregory, 18/12/2026, règle simplifiée) contre
// une vraie base MongoDB : nom obligatoire ; 24 h visible du créateur seul, qui en fait ce qu'il veut ;
// ensuite communautaire, et toute modification, tout déplacement, toute suppression, tout retrait de la
// photo d'un autre est demandé à l'administrateur ; règle des 50 m ; export ; compte supprimé.
// Ignorés sauf si TEST_MONGODB_URI est défini. La base indiquée est VIDÉE par ces tests (nom suffixé
// « -community ») : ne jamais pointer vers une base réelle. BRouter est simulé.

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { createApp } from '../server/app.js';
import { NO_LIMITS } from './no-limits.js';
import { createLogger } from '../server/logging/logger.js';
import { createMemoryMailer } from '../server/mail/mailer.js';
import { ensureAdmin } from '../server/auth/admin.js';
import { User } from '../server/models/user.js';
import { AuthToken, EmailToken } from '../server/models/auth-token.js';
import { Hike } from '../server/models/hike.js';
import { Bivouac } from '../server/models/bivouac.js';
import { Poi } from '../server/models/poi.js';
import { Photo } from '../server/models/photo.js';
import { Favorite } from '../server/models/favorite.js';
import { PlaceRequest } from '../server/models/place-request.js';
import { AppSettings, appDefaults, HOUR_MS } from '../server/models/app-settings.js';
import { RoutingError } from '../server/services/routing.js';
import { buildAccountExport } from '../server/services/account-export.js';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';
const CREATOR_FREE_MS = appDefaults().placeDelayHours * HOUR_MS;
const ADMIN = { login: 'chef', password: 'mot-de-passe-admin' };

let server;
let baseUrl;
const logs = [];
const brouter = {
  async route() {
    throw new RoutingError('unavailable', 'non utilisé');
  },
  async elevation(point) {
    return Math.round(1000 + point.lat * 10);
  },
};

async function call(method, path, { body, raw, token } = {}) {
  const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (raw !== undefined) headers['Content-Type'] = 'image/jpeg';
  const response = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers,
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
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
const adminToken = async () => (await call('POST', '/auth/login', { body: ADMIN })).body.token;
const jpeg = () => sharp({ create: { width: 40, height: 30, channels: 3, background: '#3366aa' } }).jpeg().toBuffer();

const free = (a, b) => ({ mode: 'free', status: 'computed', coordinates: [[a.lon, a.lat], [b.lon, b.lat]] });
const trackOf = (points) => ({ waypoints: points, segments: points.slice(1).map((p, i) => free(points[i], p)) });
async function hikeWith(token, title, points) {
  const { id } = (await call('POST', '/hikes', { token, body: { title } })).body.hike;
  const res = await call('PUT', `/hikes/${id}/track`, { token, body: trackOf(points) });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}
// Le point a dépassé ses 24 h : il devient communautaire.
const age = (model, id) => {
  const createdAt = new Date(Date.now() - CREATOR_FREE_MS - 1000);
  return model.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { createdAt, communityAt: new Date(createdAt.getTime() + CREATOR_FREE_MS) } });
};

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-community`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), AuthToken.init(), EmailToken.init(), Hike.init(), Bivouac.init(), Poi.init(), Photo.init(), PlaceRequest.init(), Favorite.init()]);
  const app = createApp({
    isDatabaseConnected: () => true,
    logger: createLogger({ store: { insert: async (e) => logs.push(e) } }),
    router: brouter,
    elevationSettings: async () => ({}),
    maxPhotos: 2,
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
  await Promise.all([User, AuthToken, EmailToken, Hike, Bivouac, Poi, Photo, PlaceRequest, Favorite].map((m) => m.deleteMany({})));
  await ensureAdmin(ADMIN);
  logs.length = 0;
});

test('nom obligatoire ; 24 h visible du créateur seul, puis communautaire et verrouillé', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const admin = await adminToken();
  assert.equal((await call('POST', '/bivouacs', { token: alice, body: { lat: 45, lon: 6 } })).body.error.code, 'NAME_REQUIRED');
  const created = (await call('POST', '/bivouacs', { token: alice, body: { lat: 45, lon: 6, name: 'Pré du lac' } })).body.bivouac;
  assert.equal(created.pending, true, 'sablier');
  const left = new Date(created.communityAt) - new Date(created.createdAt);
  assert.equal(left, CREATOR_FREE_MS, 'communautaire 24 h après la création');
  assert.equal(created.creator.login, 'alice');
  assert.deepEqual([created.canEdit, created.canMove, created.canDelete], [true, true, true]);
  // Caché des autres pendant 24 h (fiche et carte), pas de l'admin.
  assert.equal((await call('GET', `/bivouacs/${created.id}`, { token: bob })).status, 404);
  assert.equal((await call('GET', '/bivouacs?bbox=5.9,44.9,6.1,45.1', { token: bob })).body.bivouacs.length, 0);
  assert.equal((await call('GET', `/bivouacs/${created.id}`, { token: admin })).status, 200);
  // La créatrice modifie librement.
  assert.equal((await call('PATCH', `/bivouacs/${created.id}`, { token: alice, body: { remarks: 'Calme' } })).status, 200);
  assert.equal((await call('POST', `/bivouacs/${created.id}/requests`, { token: alice, body: { kind: 'edit', changes: { remarks: 'x' } } })).body.error.code, 'REQUEST_NOT_NEEDED');

  // Après 24 h : visible de tous, plus aucune modification directe, sauf l'admin.
  await age(Bivouac, created.id);
  const seen = (await call('GET', `/bivouacs/${created.id}`, { token: bob })).body.bivouac;
  assert.equal(seen.pending, false);
  assert.deepEqual([seen.canEdit, seen.canMove, seen.canDelete], [false, false, false]);
  for (const token of [alice, bob]) {
    const res = await call('PATCH', `/bivouacs/${created.id}`, { token, body: { remarks: 'Source à 200 m' } });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'PLACE_LOCKED');
  }
  assert.equal((await call('PATCH', `/bivouacs/${created.id}`, { token: admin, body: { name: 'Pré' } })).body.bivouac.name, 'Pré');
  assert.equal((await call('PATCH', `/bivouacs/${created.id}`, { token: admin, body: { name: '' } })).body.error.code, 'NAME_REQUIRED');
});

test('modification demandée : fiche proposée, comparée et appliquée par l\'administrateur', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const admin = await adminToken();
  const biv = (await call('POST', '/bivouacs', { token: alice, body: { lat: 45, lon: 6, name: 'Col', remarks: 'Venté' } })).body.bivouac;
  await age(Bivouac, biv.id);
  const url = `/bivouacs/${biv.id}/requests`;
  // Valeurs vérifiées comme sur la fiche ; seuls les champs qui changent sont gardés.
  assert.equal((await call('POST', url, { token: bob, body: { kind: 'edit', changes: { name: '' } } })).body.error.code, 'NAME_REQUIRED');
  assert.equal((await call('POST', url, { token: bob, body: { kind: 'edit', changes: { name: 'Col' } } })).body.error.code, 'INVALID_REQUEST');
  assert.equal((await call('POST', url, { token: bob, body: { kind: 'edit' } })).body.error.code, 'INVALID_REQUEST');
  const asked = await call('POST', url, {
    token: bob,
    body: { kind: 'edit', changes: { name: 'Col', remarks: 'Abrité derrière le rocher', attributes: { water: 'yes' }, lat: 1 }, comment: 'Vu hier' },
  });
  assert.equal(asked.status, 201, JSON.stringify(asked.body));
  assert.deepEqual(asked.body.request.changes, {
    remarks: 'Abrité derrière le rocher',
    attributes: { water: 'yes', shelter: 'unknown', flat: 'unknown', tentCapacity: null },
  });
  assert.equal((await Bivouac.findById(biv.id)).remarks, 'Venté', 'rien ne change avant la validation');
  assert.equal((await call('POST', url, { token: bob, body: { kind: 'edit', changes: { remarks: 'x' } } })).body.error.code, 'REQUEST_PENDING');

  // L'admin voit la proposition et la fiche actuelle.
  const [request] = (await call('GET', '/admin/requests', { token: admin })).body.requests;
  assert.equal(request.kind, 'edit');
  assert.equal(request.current.remarks, 'Venté');
  assert.equal(request.changes.remarks, 'Abrité derrière le rocher');
  // La fiche a changé entre-temps (admin) : les champs proposés remplacent quand même les actuels.
  await call('PATCH', `/bivouacs/${biv.id}`, { token: admin, body: { remarks: 'Changé', description: 'Gardée' } });
  assert.equal((await call('POST', `/admin/requests/${request.id}/accept`, { token: admin })).status, 200);
  const after = await Bivouac.findById(biv.id);
  assert.deepEqual([after.remarks, after.description, after.attributes.water], ['Abrité derrière le rocher', 'Gardée', 'yes']);
  assert.equal(await PlaceRequest.countDocuments(), 0);

  // POI : changer de type, règle des 50 m vérifiée à la demande et à l'acceptation.
  const water = (await call('POST', '/pois', { token: alice, body: { type: 'water', lat: 46, lon: 6, name: 'Source' } })).body.poi;
  const view = (await call('POST', '/pois', { token: alice, body: { type: 'viewpoint', lat: 46.0002, lon: 6, name: 'Vue' } })).body.poi;
  for (const id of [water.id, view.id]) await age(Poi, id);
  assert.equal((await call('POST', `/pois/${water.id}/requests`, { token: bob, body: { kind: 'edit', changes: { type: 'viewpoint' } } })).body.error.code, 'PLACE_TOO_CLOSE');
  const typed = await call('POST', `/pois/${water.id}/requests`, { token: bob, body: { kind: 'edit', changes: { type: 'danger', name: 'Source tarie' } } });
  assert.deepEqual(typed.body.request.changes, { type: 'danger', name: 'Source tarie' });
  await call('POST', `/admin/requests/${typed.body.request.id}/accept`, { token: admin });
  assert.deepEqual([(await Poi.findById(water.id)).type, (await Poi.findById(water.id)).name], ['danger', 'Source tarie']);
});

test('déplacer et supprimer : créateur libre 24 h, puis demande ; jamais directement pour un autre', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const biv = (await call('POST', '/bivouacs', { token: alice, body: { lat: 45, lon: 6, name: 'Col' } })).body.bivouac;

  // Le créateur, dans les 24 h : direct.
  let res = await call('PATCH', `/bivouacs/${biv.id}`, { token: alice, body: { lat: 45.01, lon: 6 } });
  assert.equal(res.status, 200);
  assert.equal(res.body.bivouac.lat, 45.01);
  assert.equal((await call('POST', `/bivouacs/${biv.id}/requests`, { token: alice, body: { kind: 'delete' } })).body.error.code, 'REQUEST_NOT_NEEDED');

  // Après 24 h : un autre comme le créateur, 403 PLACE_LOCKED ; l'admin agit toujours directement.
  await age(Bivouac, biv.id);
  for (const token of [alice, bob]) {
    res = await call('PATCH', `/bivouacs/${biv.id}`, { token, body: { lat: 45.1, lon: 6 } });
    assert.equal(res.body.error.code, 'PLACE_LOCKED');
    assert.equal((await call('DELETE', `/bivouacs/${biv.id}`, { token })).body.error.code, 'PLACE_LOCKED');
  }
  const admin = await adminToken();
  assert.equal((await call('PATCH', `/bivouacs/${biv.id}`, { token: admin, body: { lat: 45.02, lon: 6 } })).status, 200);

  // POI : mêmes règles.
  const poi = (await call('POST', '/pois', { token: alice, body: { type: 'water', lat: 45, lon: 6, name: 'Source' } })).body.poi;
  assert.equal((await call('DELETE', `/pois/${poi.id}`, { token: bob })).status, 404, 'caché pendant 24 h');
  assert.equal((await call('DELETE', `/pois/${poi.id}`, { token: alice })).status, 204);
});

test('demandes : déplacement et suppression validés par l\'administrateur', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const admin = await adminToken();
  // Bivouac d'Alice, devenu communautaire, utilisé par une randonnée de Bob.
  const biv = (await call('POST', '/bivouacs', { token: alice, body: { lat: 50.01, lon: 5, name: 'Clairière' } })).body.bivouac;
  await age(Bivouac, biv.id);
  const bobHike = (await hikeWith(bob, 'Boucle de Bob', [{ lat: 50, lon: 5 }, { lat: 50.01, lon: 5, stop: 'bivouac', bivouac: biv.id }])).hike;

  // Bob demande un déplacement : rien ne bouge avant la validation.
  const asked = await call('POST', `/bivouacs/${biv.id}/requests`, { token: bob, body: { kind: 'move', lat: 50.012, lon: 5.001, comment: 'Le pré est plus haut' } });
  assert.equal(asked.status, 201, JSON.stringify(asked.body));
  assert.equal(asked.body.request.mine, true);
  assert.equal((await Bivouac.findById(biv.id)).lat, 50.01);
  // Une par utilisateur et par action ; un autre utilisateur ajoute la sienne (choix 2 de la PR 64).
  assert.equal((await call('POST', `/bivouacs/${biv.id}/requests`, { token: bob, body: { kind: 'move', lat: 50.02, lon: 5 } })).body.error.code, 'REQUEST_PENDING');
  assert.equal((await call('POST', `/bivouacs/${biv.id}/requests`, { token: alice, body: { kind: 'move', lat: 50.02, lon: 5 } })).status, 201);
  // La fiche montre les demandes en attente, à tous.
  const sheet = (await call('GET', `/bivouacs/${biv.id}`, { token: alice })).body.bivouac;
  assert.deepEqual(sheet.requests.map((r) => [r.kind, r.mine, r.comment]), [['move', false, 'Le pré est plus haut'], ['move', true, '']]);
  assert.deepEqual(sheet.hikes, []);
  // La randonnée privée de Bob n'est pas comptée (B-14, décision de Gregory, 18/12/2026).
  assert.deepEqual([sheet.publicHikes, sheet.otherHikes], [0, undefined]);
  assert.deepEqual((await call('GET', `/bivouacs/${biv.id}`, { token: bob })).body.bivouac.hikes.map((h) => h.title), ['Boucle de Bob']);

  assert.equal((await call('GET', '/admin/requests', { token: bob })).status, 403);
  const list = await call('GET', '/admin/requests', { token: admin });
  assert.equal(list.body.requests.length, 2);
  const request = list.body.requests[0];
  assert.deepEqual([request.kind, request.place.name, request.requester.login, request.lat], ['move', 'Clairière', 'bob', 50.012]);

  const accepted = await call('POST', `/admin/requests/${request.id}/accept`, { token: admin });
  assert.equal(accepted.status, 200);
  assert.equal((await Bivouac.findById(biv.id)).lat, 50.012);
  assert.equal((await Bivouac.findById(biv.id)).elevation, 1500);
  assert.equal((await Hike.findById(bobHike.id)).waypoints[1].lat, 50.012);
  assert.equal(await PlaceRequest.countDocuments(), 0);
  assert.ok(logs.some((l) => l.action === 'request.accept'));

  const del = (await call('POST', `/bivouacs/${biv.id}/requests`, { token: bob, body: { kind: 'delete' } })).body.request;
  assert.equal((await call('POST', `/admin/requests/${del.id}/refuse`, { token: admin })).status, 204);
  assert.equal(await Bivouac.countDocuments({ _id: biv.id }), 1);

  const again = (await call('POST', `/bivouacs/${biv.id}/requests`, { token: bob, body: { kind: 'delete' } })).body.request;
  assert.equal((await call('DELETE', `/bivouacs/${biv.id}/requests/${again.id}`, { token: alice })).status, 404);
  assert.deepEqual((await call('DELETE', `/bivouacs/${biv.id}/requests/${again.id}`, { token: bob })).body.requests, []);

  const last = (await call('POST', `/bivouacs/${biv.id}/requests`, { token: alice, body: { kind: 'delete' } })).body.request;
  assert.equal((await call('POST', `/admin/requests/${last.id}/accept`, { token: admin })).status, 200);
  assert.equal(await Bivouac.countDocuments({ _id: biv.id }), 0);
  assert.equal((await Hike.findById(bobHike.id)).waypoints[1].stop, 'end');
  assert.equal((await call('POST', `/admin/requests/${last.id}/accept`, { token: admin })).body.error.code, 'REQUEST_NOT_FOUND');
});

test('photos : tous en ajoutent, chacun retire les siennes, celles des autres par demande', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const admin = await adminToken();
  const poi = (await call('POST', '/pois', { token: alice, body: { type: 'viewpoint', lat: 45, lon: 6, name: 'Belvédère' } })).body.poi;
  const mine = (await call('POST', `/pois/${poi.id}/photos`, { token: alice, raw: await jpeg() })).body.photo;
  assert.equal((await call('POST', `/pois/${poi.id}/photos`, { token: bob, raw: await jpeg() })).status, 404, 'caché pendant 24 h');
  await age(Poi, poi.id);
  // Après 24 h, ajouter une photo reste libre (N3).
  const sent = await call('POST', `/pois/${poi.id}/photos`, { token: bob, raw: await jpeg() });
  assert.equal(sent.status, 201);
  assert.equal(sent.body.photo.owner, sent.body.photos[1].owner);
  assert.deepEqual(sent.body.photos.map((p) => [p.mine, p.canDelete]), [[false, false], [true, true]]);
  assert.equal((await call('POST', `/pois/${poi.id}/photos`, { token: alice, raw: await jpeg() })).body.error.code, 'PHOTO_LIMIT_REACHED');

  assert.equal((await call('DELETE', `/pois/${poi.id}/photos/${sent.body.photo.id}`, { token: alice })).body.error.code, 'PHOTO_LOCKED');
  assert.equal((await call('POST', `/pois/${poi.id}/requests`, { token: alice, body: { kind: 'photo', photo: mine.id } })).body.error.code, 'REQUEST_NOT_NEEDED');
  const asked = await call('POST', `/pois/${poi.id}/requests`, { token: alice, body: { kind: 'photo', photo: sent.body.photo.id } });
  assert.equal(asked.status, 201);
  const [request] = (await call('GET', '/admin/requests', { token: admin })).body.requests;
  assert.equal(request.photo, sent.body.photo.id);
  await call('POST', `/admin/requests/${request.id}/accept`, { token: admin });
  assert.equal(await Photo.countDocuments(), 1);
  assert.equal((await call('DELETE', `/pois/${poi.id}/photos/${mine.id}`, { token: alice })).status, 200);
  assert.equal(await Photo.countDocuments(), 0);
});

test('règle des 50 m : points cachés comptés sans détail ; en traçant, l\'existant est repris, même caché', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const lac = (await call('POST', '/bivouacs', { token: alice, body: { lat: 45, lon: 6, name: 'Lac' } })).body.bivouac;
  const src = (await call('POST', '/pois', { token: alice, body: { type: 'water', lat: 45, lon: 6, name: 'Source' } })).body.poi;
  await age(Bivouac, lac.id);
  await age(Poi, src.id);

  // ~33 m : refusé, même type ; autre type accepté.
  const close = await call('POST', '/bivouacs', { token: bob, body: { lat: 45.0003, lon: 6, name: 'Lac bis' } });
  assert.equal(close.status, 409);
  assert.equal(close.body.error.code, 'PLACE_TOO_CLOSE');
  assert.equal(close.body.error.near.name, 'Lac');
  assert.equal((await call('POST', '/pois', { token: bob, body: { type: 'water', lat: 45.0003, lon: 6, name: 'Autre' } })).status, 409);
  assert.equal((await call('POST', '/pois', { token: bob, body: { type: 'danger', lat: 45.0003, lon: 6, name: 'Pente' } })).status, 201);
  // ~110 m : accepté.
  assert.equal((await call('POST', '/bivouacs', { token: bob, body: { lat: 45.001, lon: 6, name: 'Pré' } })).status, 201);

  // Le point encore caché d'un autre compte aussi, mais le refus n'en dit rien (N6).
  const hidden = (await call('POST', '/bivouacs', { token: alice, body: { lat: 46, lon: 6, name: 'Récent' } })).body.bivouac;
  const refused = await call('POST', '/bivouacs', { token: bob, body: { lat: 46.0003, lon: 6, name: 'Doublon' } });
  assert.equal(refused.body.error.code, 'PLACE_TOO_CLOSE');
  assert.equal(refused.body.error.hidden, true);
  assert.equal(refused.body.error.near, undefined);

  // En traçant : un point converti en bivouac à ~22 m du « Lac » reprend le Lac, et le point le rejoint.
  const { hike, created } = await hikeWith(bob, 'Tour', [{ lat: 44.99, lon: 6 }, { lat: 45.0002, lon: 6, stop: 'bivouac', bivouac: 'new:1' }]);
  assert.equal(created['new:1'], lac.id);
  assert.deepEqual([hike.waypoints[1].lat, hike.waypoints[1].lon], [45, 6]);
  assert.equal(hike.bivouacs[0].canMove, false);

  // Point d'un bivouac verrouillé déplacé dans la trace : le bivouac ne bouge pas, le point revient.
  const moved = await call('PUT', `/hikes/${hike.id}/track`, {
    token: bob,
    body: trackOf([{ lat: 44.99, lon: 6 }, { lat: 45.0005, lon: 6.0005, stop: 'bivouac', bivouac: lac.id }]),
  });
  assert.equal(moved.status, 200);
  assert.deepEqual([moved.body.hike.waypoints[1].lat, moved.body.hike.waypoints[1].lon], [45, 6]);
  assert.equal((await Bivouac.findById(lac.id)).lat, 45);

  // Près du bivouac caché d'Alice : repris quand même (N7) ; Bob le voit alors (fiche, carte).
  const second = await hikeWith(bob, 'Tour 2', [{ lat: 45.99, lon: 6 }, { lat: 46.0002, lon: 6, stop: 'bivouac', bivouac: 'new:2' }]);
  assert.equal(second.created['new:2'], hidden.id);
  assert.equal(second.hike.bivouacs[0].name, 'Récent');
  assert.equal(second.hike.bivouacs[0].canMove, false);
  assert.equal((await call('GET', `/bivouacs/${hidden.id}`, { token: bob })).status, 200);
  assert.deepEqual((await call('GET', '/bivouacs?bbox=5.9,45.9,6.1,46.1', { token: bob })).body.bivouacs.map((b) => b.name), ['Récent']);

  // Fiche ouverte dans l'éditeur (forTrack) : le bivouac proche est repris au lieu d'un refus.
  const viaSheet = await call('POST', '/bivouacs', { token: bob, body: { lat: 46.0001, lon: 6, name: 'Mon nom', forTrack: true } });
  assert.equal(viaSheet.status, 200);
  assert.equal(viaSheet.body.reused, true);
  assert.equal(viaSheet.body.bivouac.id, hidden.id);
  const fresh = await call('POST', '/bivouacs', { token: bob, body: { lat: 48, lon: 6, name: 'Neuf', forTrack: true } });
  assert.equal(fresh.status, 201);
  assert.equal((await Bivouac.findById(fresh.body.bivouac.id)).origin, 'track');

  // Sans fiche (clé temporaire d'un autre client) : nom automatique (N4).
  const auto = await hikeWith(bob, 'Tour 3', [{ lat: 47, lon: 6 }, { lat: 47.01, lon: 6, stop: 'bivouac', bivouac: 'new:3' }]);
  assert.equal(auto.hike.bivouacs[0].name, 'Tour 3 – étape 1');
});

test('export : mes créations et les bivouacs de mes randonnées, photos des autres comprises', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const biv = (await call('POST', '/bivouacs', { token: bob, body: { lat: 50.01, lon: 5, name: 'Chez Bob' } })).body.bivouac;
  await call('POST', `/bivouacs/${biv.id}/photos`, { token: bob, raw: await jpeg() });
  await age(Bivouac, biv.id);
  await hikeWith(alice, 'Rando', [{ lat: 50, lon: 5 }, { lat: 50.01, lon: 5, stop: 'bivouac', bivouac: biv.id }]);
  await call('POST', '/bivouacs', { token: bob, body: { lat: 46, lon: 6, name: 'Ailleurs' } });

  const aliceId = (await User.findOne({ login: 'alice' }))._id;
  const { files } = await buildAccountExport(aliceId);
  const data = JSON.parse(files[0].content);
  assert.deepEqual(data.bivouacs.map((b) => [b.name, b.createdByMe]), [['Chez Bob', false]]);
  assert.equal(data.bivouacs[0].photos.length, 1);
  assert.equal(data.bivouacs[0].photos[0].mine, false);
  assert.ok(files.some((f) => f.name === `photos/bivouac-${biv.id}/1.jpg`));
});

test('compte supprimé : points de moins de 24 h effacés, les autres gardés ; ses demandes restent, anonymes', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const admin = await adminToken();
  const poi = (await call('POST', '/pois', { token: alice, body: { type: 'water', lat: 44, lon: 5, name: 'Source' } })).body.poi;
  await age(Poi, poi.id);
  assert.equal((await call('POST', `/pois/${poi.id}/requests`, { token: bob, body: { kind: 'delete', comment: 'Tarie' } })).status, 201);
  // Bob : un POI ancien (gardé), un POI récent et un bivouac récent repris par Alice (effacés, N8).
  const oldPoi = (await call('POST', '/pois', { token: bob, body: { type: 'danger', lat: 43, lon: 5, name: 'Falaise' } })).body.poi;
  await age(Poi, oldPoi.id);
  await call('POST', '/pois', { token: bob, body: { type: 'danger', lat: 42, lon: 5, name: 'Récent' } });
  const recent = (await call('POST', '/bivouacs', { token: bob, body: { lat: 50.01, lon: 5, name: 'Neuf' } })).body.bivouac;
  const aliceHike = await hikeWith(alice, 'Rando', [{ lat: 50, lon: 5 }, { lat: 50.0101, lon: 5, stop: 'bivouac', bivouac: 'new:1' }]);
  assert.equal(aliceHike.created['new:1'], recent.id);
  const footprint = (await call('GET', '/account/footprint', { token: bob })).body;
  assert.deepEqual([footprint.bivouacs, footprint.pois, footprint.otherHikes, footprint.kept], [1, 1, 1, 1]);

  assert.equal((await call('POST', '/account/delete', { token: bob, body: { login: 'bob' } })).status, 200);
  assert.deepEqual((await Poi.find().sort({ name: 1 })).map((p) => p.name), ['Falaise', 'Source']);
  assert.equal(await Bivouac.countDocuments(), 0);
  assert.equal((await Hike.findById(aliceHike.hike.id)).waypoints[1].stop, 'end');
  const list = (await call('GET', '/admin/requests', { token: admin })).body.requests;
  assert.deepEqual(list.map((r) => [r.kind, r.comment, r.requester.login]), [['delete', 'Tarie', null]]);
  assert.equal((await call('POST', `/admin/requests/${list[0].id}/accept`, { token: admin })).status, 200);
  assert.equal(await Poi.countDocuments({ _id: poi.id }), 0);
});

test('lot B2 : bivouac de moins de 24 h lu par une randonnée publique (B-26), nombre de randonnées publiques (B-14)', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const { hike } = await hikeWith(alice, 'Crêtes', [{ lat: 45, lon: 6 }, { lat: 45.01, lon: 6, stop: 'bivouac', bivouac: 'new:1' }, { lat: 45.02, lon: 6 }]);
  const id = hike.bivouacs[0].id;
  const photo = (await call('POST', `/bivouacs/${id}/photos`, { token: alice, raw: await jpeg() })).body.photo;
  const thumb = async (token) => (await fetch(`${baseUrl}/api/bivouacs/${id}/photos/${photo.id}/thumb`, { headers: { Authorization: `Bearer ${token}` } })).status;
  assert.equal((await call('GET', `/bivouacs/${id}`, { token: bob })).status, 404);
  assert.equal(await thumb(bob), 404);

  const publish = (visibility) => call('PATCH', `/hikes/${hike.id}`, { token: alice, body: { visibility, description: 'Belle vue' } });
  assert.equal((await publish('public')).status, 200);
  const read = (await call('GET', `/hikes/${hike.id}`, { token: bob })).body.hike;
  assert.deepEqual(read.bivouacs.map((b) => [b.id, b.pending, b.canMove, b.otherHikes]), [[id, true, false, undefined]]);
  const sheet = (await call('GET', `/bivouacs/${id}`, { token: bob })).body.bivouac;
  assert.deepEqual([sheet.readOnly, sheet.canEdit, sheet.publicHikes, sheet.hikes, sheet.otherHikes, sheet.photos.length], [true, false, 1, [], undefined, 1]);
  assert.equal(await thumb(bob), 200);
  // Lecture seulement, et toujours absent de la couche communautaire.
  assert.equal((await call('PATCH', `/bivouacs/${id}`, { token: bob, body: { name: 'x' } })).status, 404);
  assert.equal((await call('POST', `/bivouacs/${id}/photos`, { token: bob, raw: await jpeg() })).status, 404);
  assert.equal((await call('POST', `/bivouacs/${id}/requests`, { token: bob, body: { kind: 'delete' } })).status, 404);
  assert.deepEqual((await call('GET', '/bivouacs?bbox=5.9,44.9,6.1,45.1', { token: bob })).body.bivouacs, []);

  // Communautaire : une randonnée privée qui l'utilise n'est jamais comptée pour les autres.
  await age(Bivouac, id);
  await hikeWith(alice, 'Secrète', [{ lat: 45.005, lon: 6 }, { lat: 45.01, lon: 6, stop: 'bivouac', bivouac: id }]);
  const shared = (await call('GET', `/bivouacs/${id}`, { token: bob })).body.bivouac;
  assert.deepEqual([shared.readOnly, shared.publicHikes, shared.otherHikes], [false, 1, undefined]);
  const reused = await hikeWith(bob, 'À bob', [{ lat: 45.005, lon: 6 }, { lat: 45.01, lon: 6, stop: 'bivouac', bivouac: id }]);
  assert.equal(reused.hike.bivouacs[0].otherHikes, 1, 'la publique, pas la privée');
  await publish('private');
  assert.equal((await call('GET', `/bivouacs/${id}`, { token: bob })).body.bivouac.publicHikes, 0);
});

test('favoris : bivouacs et POI communautaires des autres, avec les randonnées', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const favorites = async (token) => (await call('GET', '/account/favorites', { token })).body.favorites;
  const bivouac = (await call('POST', '/bivouacs', { token: alice, body: { lat: 45, lon: 6, name: 'Pré du lac' } })).body.bivouac.id;
  const poi = (await call('POST', '/pois', { token: alice, body: { type: 'water', lat: 45.1, lon: 6, name: 'Source' } })).body.poi.id;
  // Moins de 24 h : invisible des autres ; jamais son propre point.
  assert.equal((await call('PUT', `/bivouacs/${bivouac}/favorite`, { token: bob })).status, 404);
  assert.equal((await call('PUT', `/bivouacs/${bivouac}/favorite`, { token: alice })).body.error.code, 'FAVORITE_NOT_ALLOWED');
  // Visible de l'admin, mais pas encore communautaire.
  assert.equal((await call('PUT', `/pois/${poi}/favorite`, { token: await adminToken() })).body.error.code, 'FAVORITE_NOT_ALLOWED');
  await age(Bivouac, bivouac);
  await age(Poi, poi);
  assert.equal((await call('PUT', `/pois/${poi}/favorite`, { token: alice })).body.error.code, 'FAVORITE_NOT_ALLOWED');
  assert.equal((await call('GET', `/pois/${poi}`, { token: alice })).body.poi.canFavorite, false);

  let sheet = (await call('GET', `/bivouacs/${bivouac}`, { token: bob })).body.bivouac;
  assert.deepEqual([sheet.canFavorite, sheet.favorite], [true, false]);
  logs.length = 0;
  for (const path of [`/bivouacs/${bivouac}/favorite`, `/bivouacs/${bivouac}/favorite`, `/pois/${poi}/favorite`]) {
    const res = await call('PUT', path, { token: bob });
    assert.deepEqual([res.status, res.body], [200, { favorite: true }]);
  }
  assert.equal(logs.filter((l) => l.type === 'activity' && l.action === 'favorite').length, 2, 'une fois par favori');
  sheet = (await call('GET', `/bivouacs/${bivouac}`, { token: bob })).body.bivouac;
  assert.equal(sheet.favorite, true);
  assert.deepEqual((await favorites(bob)).map((f) => [f.id, f.kind, f.name, f.author.login]), [
    [poi, 'water', 'Source', 'alice'],
    [bivouac, 'bivouac', 'Pré du lac', 'alice'],
  ], 'derniers ajoutés d\'abord');
  assert.deepEqual(await favorites(alice), []);


  // Retrait ; point supprimé : son favori aussi.
  assert.equal((await call('DELETE', `/pois/${poi}/favorite`, { token: bob })).status, 204);
  assert.equal((await call('DELETE', `/pois/${poi}/favorite`, { token: bob })).status, 204, 'sans effet la seconde fois');
  assert.deepEqual((await favorites(bob)).map((f) => f.id), [bivouac]);
  assert.equal((await call('DELETE', `/bivouacs/${bivouac}`, { token: await adminToken() })).status, 200);
  assert.equal(await Favorite.countDocuments({}), 0);
});

test('délai avant publication (ADM-16) : 24 h par défaut, réglable ; un point déjà communautaire le reste', { skip }, async () => {
  await AppSettings.deleteMany({});
  const anna = await signup('anna');
  const bob = await signup('bob');
  const admin = await adminToken();
  const add = async (name, lat) => (await call('POST', '/pois', { token: anna, body: { type: 'water', name, lat, lon: 6 } })).body.poi;
  const delayOf = (poi) => (new Date(poi.communityAt) - new Date(poi.createdAt)) / HOUR_MS;
  const read = async (id) => (await call('GET', `/pois/${id}`, { token: admin })).body.poi;
  const seenByBob = async (id) => (await call('GET', `/pois/${id}`, { token: bob })).status === 200;

  // Réservé à l'administrateur.
  assert.equal((await call('GET', '/admin/settings', { token: bob })).status, 403);
  assert.equal((await call('PUT', '/admin/settings', { token: bob, body: { placeDelayHours: 1 } })).status, 403);

  const initial = await call('GET', '/admin/settings', { token: admin });
  assert.deepEqual(initial.body, {
    settings: { placeDelayHours: 24, logRetentionDays: 90 },
    defaults: { placeDelayHours: 24, logRetentionDays: 90 },
    limits: { placeDelayHours: { min: 1, max: 720 }, logRetentionDays: { min: 1, max: 365 } },
  });
  assert.equal((await call('GET', '/legal')).body.placeDelayHours, 24);

  const old = await add('Ancien', 45); // communautaire depuis longtemps
  await age(Poi, old.id);
  const recent = await add('Récent', 45.1); // créé à l'instant
  const middle = await add('Entre deux', 45.2); // créé il y a 5 h
  const created = new Date(Date.now() - 5 * HOUR_MS);
  await Poi.collection.updateOne({ _id: new mongoose.Types.ObjectId(middle.id) }, { $set: { createdAt: created, communityAt: new Date(created.getTime() + CREATOR_FREE_MS) } });

  // Délai plus long : l'ancien reste public, les autres attendent plus.
  assert.equal((await call('PUT', '/admin/settings', { token: admin, body: { placeDelayHours: 72 } })).status, 200);
  assert.equal(await seenByBob(old.id), true);
  assert.equal(delayOf(await read(recent.id)), 72);
  assert.equal(delayOf(await read(middle.id)), 72);
  assert.equal(delayOf(await add('Nouveau', 45.3)), 72);
  assert.equal((await call('GET', '/legal')).body.placeDelayHours, 72);

  // Délai plus court : celui de 5 h devient public aussitôt, le récent non.
  assert.equal((await call('PUT', '/admin/settings', { token: admin, body: { placeDelayHours: 2 } })).status, 200);
  assert.equal(await seenByBob(middle.id), true);
  assert.equal(await seenByBob(recent.id), false);
  const entry = logs.filter((l) => l.action === 'admin.app_settings').at(-1);
  assert.deepEqual(entry.details, { object: 'settings', changed: { placeDelayHours: 2 }, published: 1 });

  for (const body of [{ placeDelayHours: 0 }, { placeDelayHours: 721 }, { placeDelayHours: 1.5 }, { placeDelayHours: '24' }, { placeDelayHours: null }, { inconnu: 1 }, []]) {
    const res = await call('PUT', '/admin/settings', { token: admin, body });
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(res.body.error.code, 'INVALID_SETTINGS');
  }
  await AppSettings.deleteMany({});
});

test('création rejouée avec le même clientId (point créé sans réseau) : un seul point', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  for (const [path, key, model, extra] of [['/bivouacs', 'bivouac', Bivouac, {}], ['/pois', 'poi', Poi, { type: 'water' }]]) {
    const body = { ...extra, lat: 45, lon: 6, name: 'Point', clientId: 'a'.repeat(32) };
    const first = await call('POST', path, { token: alice, body });
    assert.equal(first.status, 201);
    const again = await call('POST', path, { token: alice, body });
    assert.equal(again.status, 200);
    assert.equal(again.body.known, true);
    assert.equal(again.body[key].id, first.body[key].id);
    // Deux envois en même temps.
    const both = await Promise.all([1, 2].map(() => call('POST', path, { token: alice, body: { ...body, lat: 46, clientId: 'b'.repeat(32) } })));
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 201]);
    // Le même identifiant chez un autre compte n'ouvre pas le point d'alice.
    assert.equal((await call('POST', path, { token: bob, body })).body.error.code, 'PLACE_TOO_CLOSE');
    assert.equal(await model.countDocuments(), 2);
    assert.equal((await call('POST', path, { token: alice, body: { ...body, clientId: 'x y' } })).body.error.code, 'INVALID_CLIENT_ID');
    // Sans clientId : plusieurs points par compte, comme avant.
    assert.equal((await call('POST', path, { token: alice, body: { ...extra, lat: 47, lon: 6, name: 'A' } })).status, 201);
    assert.equal((await call('POST', path, { token: alice, body: { ...extra, lat: 48, lon: 6, name: 'B' } })).status, 201);
  }
});
