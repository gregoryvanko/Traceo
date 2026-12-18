// Tests des bivouacs et POI communautaires (décisions de Gregory, 18/12/2026) contre une vraie base
// MongoDB : privé tant que sans nom, communautaire une fois nommé (définitivement), POI toujours
// communautaire, fiche modifiable par tous, déplacement / suppression / retrait de photo demandés à
// l'administrateur (créateur libre pendant 24 h), règle des 50 m, export.
// Ignorés sauf si TEST_MONGODB_URI est défini. La base indiquée est VIDÉE par ces tests (nom suffixé
// « -community ») : ne jamais pointer vers une base réelle. BRouter est simulé.

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { createApp } from '../server/app.js';
import { createLogger } from '../server/logging/logger.js';
import { createMemoryMailer } from '../server/mail/mailer.js';
import { ensureAdmin } from '../server/auth/admin.js';
import { User } from '../server/models/user.js';
import { AuthToken, EmailToken } from '../server/models/auth-token.js';
import { Hike } from '../server/models/hike.js';
import { Bivouac } from '../server/models/bivouac.js';
import { Poi } from '../server/models/poi.js';
import { Photo } from '../server/models/photo.js';
import { PlaceRequest } from '../server/models/place-request.js';
import { CREATOR_FREE_MS } from '../server/models/place-rights.js';
import { RoutingError } from '../server/services/routing.js';
import { buildAccountExport } from '../server/services/account-export.js';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';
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
// Le créateur a dépassé ses 24 h de liberté, comptées depuis la création (choix 1 de la PR 64).
const age = (model, id) => model.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { createdAt: new Date(Date.now() - CREATOR_FREE_MS - 1000) } });

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-community`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), AuthToken.init(), EmailToken.init(), Hike.init(), Bivouac.init(), Poi.init(), Photo.init(), PlaceRequest.init()]);
  const app = createApp({
    isDatabaseConnected: () => true,
    logger: createLogger({ store: { insert: async (e) => logs.push(e) } }),
    router: brouter,
    elevationSettings: async () => ({}),
    maxPhotos: 2,
    auth: { tokenTtlDays: 30, appUrl: 'http://traceo.test', adminLogin: ADMIN.login, mailer: createMemoryMailer() },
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
  await Promise.all([User, AuthToken, EmailToken, Hike, Bivouac, Poi, Photo, PlaceRequest].map((m) => m.deleteMany({})));
  await ensureAdmin(ADMIN);
  logs.length = 0;
});

test('bivouac : privé sans nom, communautaire une fois nommé, nom gardé pour toujours', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const created = (await call('POST', '/bivouacs', { token: alice, body: { lat: 45, lon: 6 } })).body.bivouac;
  assert.equal(created.private, true);
  assert.equal(created.communityAt, null);
  assert.equal(created.creator.login, 'alice');
  assert.equal(typeof created.creator.id, 'string');
  assert.equal((await call('GET', `/bivouacs/${created.id}`, { token: bob })).status, 404);

  const named = await call('PATCH', `/bivouacs/${created.id}`, { token: alice, body: { name: 'Pré du lac' } });
  assert.equal(named.body.bivouac.private, false);
  assert.ok(named.body.bivouac.communityAt);
  assert.ok(logs.some((l) => l.action === 'update' && l.details?.community === true));

  // Visible et modifiable par toute la communauté ; le nom ne peut plus être vidé, sauf par l'admin.
  const seen = await call('GET', `/bivouacs/${created.id}`, { token: bob });
  assert.equal(seen.status, 200);
  assert.equal(seen.body.bivouac.canMove, false);
  const edited = await call('PATCH', `/bivouacs/${created.id}`, { token: bob, body: { remarks: 'Source à 200 m', attributes: { water: 'yes' } } });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.bivouac.remarks, 'Source à 200 m');
  for (const token of [alice, bob]) {
    const res = await call('PATCH', `/bivouacs/${created.id}`, { token, body: { name: '' } });
    assert.equal(res.body.error.code, 'NAME_REQUIRED');
  }
  const cleared = await call('PATCH', `/bivouacs/${created.id}`, { token: await adminToken(), body: { name: '' } });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.bivouac.name, '');
  assert.equal(cleared.body.bivouac.private, false); // reste communautaire
});

test('déplacer et supprimer : créateur libre 24 h, puis demande ; jamais directement pour un autre', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const biv = (await call('POST', '/bivouacs', { token: alice, body: { lat: 45, lon: 6, name: 'Col' } })).body.bivouac;
  assert.equal(biv.canMove, true);
  assert.equal(biv.canDelete, true);

  // Un autre : 403 PLACE_LOCKED.
  let res = await call('PATCH', `/bivouacs/${biv.id}`, { token: bob, body: { lat: 45.1, lon: 6 } });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'PLACE_LOCKED');
  assert.equal((await call('DELETE', `/bivouacs/${biv.id}`, { token: bob })).body.error.code, 'PLACE_LOCKED');

  // Le créateur, dans les 24 h : direct.
  res = await call('PATCH', `/bivouacs/${biv.id}`, { token: alice, body: { lat: 45.01, lon: 6 } });
  assert.equal(res.status, 200);
  assert.equal(res.body.bivouac.lat, 45.01);
  // Une demande n'a alors pas de sens.
  assert.equal((await call('POST', `/bivouacs/${biv.id}/requests`, { token: alice, body: { kind: 'delete' } })).body.error.code, 'REQUEST_NOT_NEEDED');

  // Après 24 h : le créateur aussi demande ; l'admin agit toujours directement.
  await age(Bivouac, biv.id);
  assert.equal((await call('GET', `/bivouacs/${biv.id}`, { token: alice })).body.bivouac.canMove, false);
  assert.equal((await call('PATCH', `/bivouacs/${biv.id}`, { token: alice, body: { lat: 45.02, lon: 6 } })).status, 403);
  const admin = await adminToken();
  assert.equal((await call('PATCH', `/bivouacs/${biv.id}`, { token: admin, body: { lat: 45.02, lon: 6 } })).status, 200);

  // Bivouac privé créé il y a plus de 24 h puis nommé : le délai est déjà écoulé.
  const old = (await call('POST', '/bivouacs', { token: alice, body: { lat: 46, lon: 6 } })).body.bivouac;
  await age(Bivouac, old.id);
  assert.equal((await call('GET', `/bivouacs/${old.id}`, { token: alice })).body.bivouac.canMove, true); // privé : libre
  const named = await call('PATCH', `/bivouacs/${old.id}`, { token: alice, body: { name: 'Vieux pré' } });
  assert.equal(named.body.bivouac.canMove, false);

  // POI : mêmes règles.
  const poi = (await call('POST', '/pois', { token: alice, body: { type: 'water', lat: 45, lon: 6, name: 'Source' } })).body.poi;
  assert.equal((await call('DELETE', `/pois/${poi.id}`, { token: bob })).body.error.code, 'PLACE_LOCKED');
  assert.equal((await call('PATCH', `/pois/${poi.id}`, { token: bob, body: { remarks: 'Coule bien' } })).status, 200);
  assert.equal((await call('DELETE', `/pois/${poi.id}`, { token: alice })).status, 204);
});

test('demandes : déplacement et suppression validés par l\'administrateur', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const admin = await adminToken();
  // Bivouac d'Alice utilisé par une randonnée de Bob.
  const biv = (await call('POST', '/bivouacs', { token: alice, body: { lat: 50.01, lon: 5, name: 'Clairière' } })).body.bivouac;
  const bobHike = (await hikeWith(bob, 'Boucle de Bob', [{ lat: 50, lon: 5 }, { lat: 50.01, lon: 5, stop: 'bivouac', bivouac: biv.id }])).hike;
  await age(Bivouac, biv.id);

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
  // Les randonnées listées sur la fiche : celles du lecteur seulement.
  assert.deepEqual(sheet.hikes, []);
  assert.equal(sheet.otherHikes, 1); // celle de Bob : nombre seulement (choix 10)
  assert.deepEqual((await call('GET', `/bivouacs/${biv.id}`, { token: bob })).body.bivouac.hikes.map((h) => h.title), ['Boucle de Bob']);

  // Réservé à l'admin.
  assert.equal((await call('GET', '/admin/requests', { token: bob })).status, 403);
  const list = await call('GET', '/admin/requests', { token: admin });
  assert.equal(list.body.requests.length, 2);
  const request = list.body.requests[0];
  assert.deepEqual([request.kind, request.place.name, request.requester.login, request.lat], ['move', 'Clairière', 'bob', 50.012]);

  // Acceptée : déplacé, pour la randonnée de Bob aussi ; les demandes de déplacement disparaissent.
  const accepted = await call('POST', `/admin/requests/${request.id}/accept`, { token: admin });
  assert.equal(accepted.status, 200);
  assert.equal((await Bivouac.findById(biv.id)).lat, 50.012);
  assert.equal((await Bivouac.findById(biv.id)).elevation, 1500);
  assert.equal((await Hike.findById(bobHike.id)).waypoints[1].lat, 50.012);
  assert.equal(await PlaceRequest.countDocuments(), 0);
  assert.ok(logs.some((l) => l.action === 'request.accept'));

  // Suppression demandée puis refusée : rien ne change.
  const del = (await call('POST', `/bivouacs/${biv.id}/requests`, { token: bob, body: { kind: 'delete' } })).body.request;
  assert.equal((await call('POST', `/admin/requests/${del.id}/refuse`, { token: admin })).status, 204);
  assert.equal(await Bivouac.countDocuments({ _id: biv.id }), 1);

  // Annulée par son auteur ; personne d'autre ne peut l'annuler.
  const again = (await call('POST', `/bivouacs/${biv.id}/requests`, { token: bob, body: { kind: 'delete' } })).body.request;
  assert.equal((await call('DELETE', `/bivouacs/${biv.id}/requests/${again.id}`, { token: alice })).status, 404);
  assert.deepEqual((await call('DELETE', `/bivouacs/${biv.id}/requests/${again.id}`, { token: bob })).body.requests, []);

  // Acceptée : supprimé ; dans la randonnée de Bob, le point devient une fin d'étape.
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
  const sent = await call('POST', `/pois/${poi.id}/photos`, { token: bob, raw: await jpeg() });
  assert.equal(sent.status, 201);
  assert.equal(sent.body.photo.owner, sent.body.photos[1].owner);
  assert.deepEqual(sent.body.photos.map((p) => [p.mine, p.canDelete]), [[false, false], [true, true]]);
  // Limite partagée (2 ici).
  assert.equal((await call('POST', `/pois/${poi.id}/photos`, { token: alice, raw: await jpeg() })).body.error.code, 'PHOTO_LIMIT_REACHED');

  // Alice (créatrice) ne retire pas directement la photo de Bob : elle le demande.
  assert.equal((await call('DELETE', `/pois/${poi.id}/photos/${sent.body.photo.id}`, { token: alice })).body.error.code, 'PHOTO_LOCKED');
  assert.equal((await call('POST', `/pois/${poi.id}/requests`, { token: alice, body: { kind: 'photo', photo: mine.id } })).body.error.code, 'REQUEST_NOT_NEEDED');
  const asked = await call('POST', `/pois/${poi.id}/requests`, { token: alice, body: { kind: 'photo', photo: sent.body.photo.id } });
  assert.equal(asked.status, 201);
  const [request] = (await call('GET', '/admin/requests', { token: admin })).body.requests;
  assert.equal(request.photo, sent.body.photo.id);
  await call('POST', `/admin/requests/${request.id}/accept`, { token: admin });
  assert.equal(await Photo.countDocuments(), 1);

  // Chacun retire la sienne.
  assert.equal((await call('DELETE', `/pois/${poi.id}/photos/${mine.id}`, { token: alice })).status, 200);
  assert.equal(await Photo.countDocuments(), 0);
});

test('règle des 50 m : création refusée, en traçant le bivouac existant est repris', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  await call('POST', '/bivouacs', { token: alice, body: { lat: 45, lon: 6, name: 'Lac' } });
  await call('POST', '/pois', { token: alice, body: { type: 'water', lat: 45, lon: 6, name: 'Source' } });

  // ~33 m : refusé, même type ; autre type accepté.
  const close = await call('POST', '/bivouacs', { token: bob, body: { lat: 45.0003, lon: 6, name: 'Lac bis' } });
  assert.equal(close.status, 409);
  assert.equal(close.body.error.code, 'PLACE_TOO_CLOSE');
  assert.equal(close.body.error.near.name, 'Lac');
  assert.equal((await call('POST', '/pois', { token: bob, body: { type: 'water', lat: 45.0003, lon: 6, name: 'Autre' } })).status, 409);
  assert.equal((await call('POST', '/pois', { token: bob, body: { type: 'danger', lat: 45.0003, lon: 6, name: 'Pente' } })).status, 201);
  // ~110 m : accepté.
  assert.equal((await call('POST', '/bivouacs', { token: bob, body: { lat: 45.001, lon: 6 } })).status, 201);
  // Le bivouac privé d'un autre ne compte pas.
  assert.equal((await call('POST', '/bivouacs', { token: alice, body: { lat: 45.0013, lon: 6 } })).status, 201);

  // En traçant : un point converti en bivouac à ~22 m du « Lac » reprend le Lac, et le point le rejoint.
  const { hike, created } = await hikeWith(bob, 'Tour', [{ lat: 44.99, lon: 6 }, { lat: 45.0002, lon: 6, stop: 'bivouac', bivouac: 'new:1' }]);
  const lac = await Bivouac.findOne({ name: 'Lac' });
  assert.equal(created['new:1'], lac._id.toString());
  assert.deepEqual([hike.waypoints[1].lat, hike.waypoints[1].lon], [45, 6]);
  assert.equal(hike.bivouacs[0].canMove, false);

  // Point d'un bivouac verrouillé déplacé dans la trace : le bivouac ne bouge pas, le point revient.
  const moved = await call('PUT', `/hikes/${hike.id}/track`, {
    token: bob,
    body: trackOf([{ lat: 44.99, lon: 6 }, { lat: 45.0005, lon: 6.0005, stop: 'bivouac', bivouac: lac._id.toString() }]),
  });
  assert.equal(moved.status, 200);
  assert.deepEqual([moved.body.hike.waypoints[1].lat, moved.body.hike.waypoints[1].lon], [45, 6]);
  assert.deepEqual([(await Bivouac.findById(lac._id)).lat], [45]);
});

test('export : mes créations et les bivouacs de mes randonnées, photos des autres comprises', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const biv = (await call('POST', '/bivouacs', { token: bob, body: { lat: 50.01, lon: 5, name: 'Chez Bob' } })).body.bivouac;
  await call('POST', `/bivouacs/${biv.id}/photos`, { token: bob, raw: await jpeg() });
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

test('compte supprimé : ses demandes en attente restent, anonymes (choix 13 de la PR 64)', { skip }, async () => {
  const alice = await signup('alice');
  const bob = await signup('bob');
  const admin = await adminToken();
  const poi = (await call('POST', '/pois', { token: alice, body: { type: 'water', lat: 44, lon: 5, name: 'Source' } })).body.poi;
  await age(Poi, poi.id);
  assert.equal((await call('POST', `/pois/${poi.id}/requests`, { token: bob, body: { kind: 'delete', comment: 'Tarie' } })).status, 201);
  assert.equal((await call('POST', '/account/delete', { token: bob, body: { login: 'bob' } })).status, 200);
  const list = (await call('GET', '/admin/requests', { token: admin })).body.requests;
  assert.deepEqual(list.map((r) => [r.kind, r.comment, r.requester.login]), [['delete', 'Tarie', null]]);
  assert.equal((await call('POST', `/admin/requests/${list[0].id}/accept`, { token: admin })).status, 200);
  assert.equal(await Poi.countDocuments({ _id: poi.id }), 0);
});
