// Accès sans compte (lot B7, B-09) : route par route, seul le contenu public ou communautaire sort sans
// jeton. Les tests d'API demandent une vraie base MongoDB : ignorés sans TEST_MONGODB_URI, base propre au
// fichier (suffixe « -visitor »), VIDÉE par ces tests.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../server/app.js';
import { NO_LIMITS } from './no-limits.js';
import { createMemoryMailer } from '../server/mail/mailer.js';
import { isVisitorRoute } from '../server/middleware/auth.js';
import { clientKey, visitorLimit } from '../server/middleware/visitor-limit.js';
import { User } from '../server/models/user.js';
import { AuthToken, EmailToken } from '../server/models/auth-token.js';
import { Hike } from '../server/models/hike.js';
import { Bivouac } from '../server/models/bivouac.js';
import { Poi } from '../server/models/poi.js';
import { Photo } from '../server/models/photo.js';
import { Review } from '../server/models/review.js';
import { refreshReviewStats } from '../server/services/reviews.js';
import { PlaceRequest } from '../server/models/place-request.js';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';
const DAY_MS = 24 * 60 * 60 * 1000;
const BBOX = '5,44,7,46';

let server;
let baseUrl;
let alice;
let bob;
const ids = {};

const appOptions = () => ({
  isDatabaseConnected: () => true,
  limits: NO_LIMITS, auth: { tokenTtlDays: 30, appUrl: 'http://traceo.test', adminLogin: 'chef', mailer: createMemoryMailer() },
});
const listen = (app) => new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});

async function call(path, { method = 'GET', token, headers = {}, body, base = baseUrl } = {}) {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const json = response.headers.get('content-type')?.includes('json');
  return { status: response.status, headers: response.headers, text, body: json ? JSON.parse(text) : null };
}
async function read(path) {
  const res = await call(path);
  assert.equal(res.status, 200, `${path} ${res.text.slice(0, 200)}`);
  return res;
}

async function signup(login) {
  const res = await call('/auth/signup', {
    method: 'POST', body: { login, email: `${login}@example.com`, password: 'sentier-des-cretes', acceptCgu: true },
  });
  assert.equal(res.status, 201);
  return { token: res.body.token, id: res.body.user.id };
}

const track = (bivouac) => ({
  waypoints: [{ lat: 45, lon: 6 }, { lat: 45.05, lon: 6.05, ...(bivouac ? { stop: 'bivouac', bivouac } : {}) }, { lat: 45.1, lon: 6.1 }],
  segments: [
    { mode: 'free', status: 'computed', coordinates: [[6, 45, 1000], [6.05, 45.05, 1200]] },
    { mode: 'free', status: 'computed', coordinates: [[6.05, 45.05, 1200], [6.1, 45.1, 1100]] },
  ],
  stats: { distance: 13000, ascent: 200, stageCount: bivouac ? 2 : 1 },
});
const photo = (kind, parent) => Photo.create({
  owner: alice.id, parentKind: kind, parent, image: Buffer.from('grande'), thumb: Buffer.from('petite'), width: 10, height: 10,
});

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-visitor`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await mongoose.connection.dropDatabase();
  await Promise.all([User, AuthToken, EmailToken, Hike, Bivouac, Poi, Photo, Review, PlaceRequest].map((m) => m.createIndexes()));
  server = await listen(createApp({ ...appOptions(), visitorRateLimit: 100000 }));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  alice = await signup('alice');
  bob = await signup('bob');

  const past = new Date(Date.now() - DAY_MS);
  const place = { creator: alice.id, lat: 45.05, lon: 6.05 };
  const [shared, inPublic, hidden] = await Promise.all([
    Bivouac.create({ ...place, name: 'Partagé', communityAt: past }),
    Bivouac.create({ ...place, name: 'Récent-montré' }),
    Bivouac.create({ ...place, name: 'Récent-caché' }),
  ]);
  const [poi, poiHidden] = await Promise.all([
    Poi.create({ ...place, type: 'water', name: 'Source', communityAt: past }),
    Poi.create({ ...place, type: 'water', name: 'Source-cachée' }),
  ]);
  const [open, secret] = await Promise.all([
    Hike.create({ owner: alice.id, title: 'Tour public', description: 'Beau tour', visibility: 'public', publishedAt: past, ...track(inPublic._id), bivouacs: [inPublic._id, shared._id] }),
    Hike.create({ owner: alice.id, title: 'Tour secret', description: 'Rien à voir', ...track(hidden._id), bivouacs: [hidden._id, shared._id] }),
  ]);
  const photos = {
    shared: await photo('bivouac', shared._id), inPublic: await photo('bivouac', inPublic._id),
    hidden: await photo('bivouac', hidden._id), poi: await photo('poi', poi._id),
  };
  await Review.create([
    { kind: 'hike', target: open._id, author: bob.id, rating: 4, comment: 'Superbe' },
    { kind: 'bivouac', target: shared._id, author: bob.id, rating: 5, comment: 'Plat' },
  ]);
  await Promise.all([refreshReviewStats('hike', open._id), refreshReviewStats('bivouac', shared._id)]);
  await PlaceRequest.create({ kind: 'delete', placeKind: 'bivouac', place: shared._id, comment: 'message pour l\'admin', requester: bob.id });
  for (const [name, doc] of Object.entries({ shared, inPublic, hidden, poi, poiHidden, open, secret })) ids[name] = doc._id.toString();
  ids.photos = Object.fromEntries(Object.entries(photos).map(([name, doc]) => [name, doc._id.toString()]));
});

after(async () => {
  if (skip) return;
  await new Promise((resolve) => server.close(resolve));
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('seules des lectures sont ouvertes sans compte', () => {
  for (const path of ['/hikes', '/hikes/x', '/hikes/x/reviews', '/bivouacs', '/bivouacs/x', '/bivouacs/x/reviews', '/bivouacs/x/photos/y/thumb', '/pois/x/photos', '/search', '/users/bob', '/users/bob/places']) {
    assert.ok(isVisitorRoute('GET', path), path);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.ok(!isVisitorRoute(method, path), `${method} ${path}`);
  }
  for (const path of ['/hikes/x/gpx', '/hikes/x/favorite', '/bivouacs/x/requests', '/geocode', '/route', '/auth/me', '/account/export', '/account/favorites', '/admin/users', '/users', '/users/bob/favorites']) {
    assert.ok(!isVisitorRoute('GET', path), path);
  }
});

test('sans compte : toute autre route répond 401', { skip }, async () => {
  const closed = [
    ['GET', '/hikes'], ['GET', '/hikes?sort=title'], ['GET', `/hikes/${ids.open}/gpx`], ['PUT', `/hikes/${ids.open}/favorite`],
    ['POST', '/hikes'], ['PATCH', `/hikes/${ids.open}`], ['DELETE', `/hikes/${ids.open}`], ['PUT', `/hikes/${ids.open}/track`], ['POST', '/hikes/import'],
    ['POST', `/hikes/${ids.open}/reviews`], ['POST', '/bivouacs'], ['PATCH', `/bivouacs/${ids.shared}`], ['DELETE', `/bivouacs/${ids.shared}`],
    ['POST', `/bivouacs/${ids.shared}/requests`], ['POST', `/bivouacs/${ids.shared}/photos`], ['PUT', `/pois/${ids.poi}/favorite`], ['POST', '/pois'],
    ['GET', '/account/favorites'], ['GET', '/account/export'], ['GET', '/admin/users'], ['GET', '/admin/hikes'], ['GET', '/auth/me'], ['POST', '/route'], ['GET', '/geocode?q=Lyon'],
  ];
  for (const [method, path] of closed) {
    const res = await call(path, { method, ...(method === 'GET' ? {} : { body: {} }) });
    assert.equal(res.status, 401, `${method} ${path}`);
    assert.equal(res.body.error.code, 'UNAUTHENTICATED');
  }
  assert.equal(await Hike.countDocuments(), 2);
});

test('sans compte : aucune liste ne montre un contenu privé ou de moins de 24 h', { skip }, async () => {
  for (const path of [
    `/hikes?bbox=${BBOX}`, `/hikes?bbox=${BBOX}&markers=1`, `/bivouacs?bbox=${BBOX}`, `/pois?bbox=${BBOX}`,
    '/search?kind=hikes', '/search?kind=places', `/search?kind=hikes&bbox=${BBOX}`, '/search?q=secret', '/search?kind=places&q=cach',
    '/users/alice', '/users/alice/hikes', '/users/alice/places', `/hikes/${ids.open}`, `/hikes/${ids.open}/reviews`, `/bivouacs/${ids.shared}`,
  ]) {
    const { text } = await read(path);
    for (const word of ['secret', 'Rien à voir', 'caché', 'example.com', 'message pour', ids.secret, ids.hidden, ids.poiHidden]) {
      assert.ok(!text.includes(word), `${path} : ${word}`);
    }
  }
  assert.deepEqual((await read(`/hikes?bbox=${BBOX}`)).body.hikes.map((h) => [h.title, h.mine, h.author.login]), [['Tour public', false, 'alice']]);
  assert.deepEqual((await read(`/bivouacs?bbox=${BBOX}`)).body.bivouacs.map((b) => b.name), ['Partagé']);
  assert.deepEqual((await read(`/pois?bbox=${BBOX}`)).body.pois.map((p) => [p.name, p.creator.login]), [['Source', 'alice']]);
  assert.deepEqual((await read('/search?kind=hikes')).body.hikes.map((h) => [h.title, h.mine]), [['Tour public', false]]);
  assert.equal((await read('/users/alice')).body.user.hikes, 1);
});

test('sans compte : contenu privé, caché ou inexistant, même réponse 404', { skip }, async () => {
  const ghost = new mongoose.Types.ObjectId().toString();
  for (const path of [
    `/hikes/${ids.secret}`, `/hikes/${ids.secret}/reviews`, `/hikes/${ghost}`, `/bivouacs/${ids.hidden}`, `/bivouacs/${ids.hidden}/reviews`,
    `/bivouacs/${ids.hidden}/photos`, `/bivouacs/${ids.hidden}/photos/${ids.photos.hidden}/full`, `/bivouacs/${ghost}`, `/pois/${ids.poiHidden}`, `/pois/${ghost}`,
    `/bivouacs/${ids.shared}/photos/${ids.photos.hidden}/full`, '/users/personne',
  ]) {
    const res = await call(path);
    assert.equal(res.status, 404, path);
  }
});

test('sans compte : fiches en lecture seule', { skip }, async () => {
  const { hike } = (await read(`/hikes/${ids.open}`)).body;
  assert.deepEqual([hike.canEdit, hike.mine, hike.favorite, hike.author.login], [false, false, false, 'alice']);
  assert.ok(hike.bivouacs.every((b) => !b.canMove && b.otherHikes === undefined));

  const { bivouac } = (await read(`/bivouacs/${ids.shared}`)).body;
  assert.deepEqual([bivouac.canEdit, bivouac.canMove, bivouac.canDelete, bivouac.readOnly, bivouac.favorite], [false, false, false, false, false]);
  assert.deepEqual([bivouac.hikes, bivouac.publicHikes, bivouac.otherHikes, bivouac.requests], [[], 1, undefined, []]);
  assert.deepEqual(bivouac.photos.map((p) => [p.mine, p.canDelete]), [[false, false]]);
  // Le même bivouac pour un connecté : la demande en attente est là.
  assert.equal((await call(`/bivouacs/${ids.shared}`, { token: alice.token })).body.bivouac.requests.length, 1);

  const { poi } = (await read(`/pois/${ids.poi}`)).body;
  assert.deepEqual([poi.canEdit, poi.photos.length], [false, 1]);
});

test('sans compte : photos des points communautaires seulement', { skip }, async () => {
  for (const path of [`/bivouacs/${ids.shared}/photos/${ids.photos.shared}/thumb`, `/pois/${ids.poi}/photos/${ids.photos.poi}/full`]) {
    assert.equal((await read(path)).headers.get('cache-control'), 'private, max-age=300');
  }
  const member = await call(`/bivouacs/${ids.shared}/photos/${ids.photos.shared}/thumb`, { token: bob.token });
  assert.equal(member.headers.get('cache-control'), 'no-store');
  // Bivouac de moins de 24 h montré par une randonnée publique (B-26) : sa fiche se lit, pas ses photos.
  const { bivouac } = (await read(`/bivouacs/${ids.inPublic}`)).body;
  assert.deepEqual([bivouac.name, bivouac.readOnly, bivouac.photos], ['Récent-montré', true, []]);
  assert.equal((await call(`/bivouacs/${ids.inPublic}/photos`)).status, 404);
  assert.equal((await call(`/bivouacs/${ids.inPublic}/photos/${ids.photos.inPublic}/thumb`)).status, 404);
  assert.equal((await call(`/bivouacs/${ids.inPublic}/photos/${ids.photos.inPublic}/thumb`, { token: bob.token })).status, 200);
});

test('sans compte : avis lus, jamais attribués au visiteur', { skip }, async () => {
  for (const path of [`/hikes/${ids.open}/reviews`, `/bivouacs/${ids.shared}/reviews`]) {
    const { body } = await read(path);
    assert.equal(body.mine, null);
    assert.equal(body.summary.count, 1);
    assert.deepEqual(body.reviews.map((r) => [r.mine, r.canDelete, r.author.login]), [[false, false, 'bob']]);
  }
});

test('une randonnée dépubliée n\'est plus lisible sans compte', { skip }, async () => {
  const set = (visibility) => call(`/hikes/${ids.open}`, { method: 'PATCH', token: alice.token, body: { visibility } });
  assert.equal((await set('private')).status, 200);
  assert.equal((await call(`/hikes/${ids.open}`)).status, 404);
  assert.equal((await call(`/bivouacs/${ids.inPublic}`)).status, 404);
  assert.equal((await set('public')).status, 200);
  await read(`/hikes/${ids.open}`);
});

test('un jeton refusé reste un 401, même sur le contenu public', { skip }, async () => {
  for (const headers of [{ Authorization: `Bearer ${'x'.repeat(43)}` }, { Authorization: 'n\'importe quoi' }]) {
    assert.equal((await call(`/hikes?bbox=${BBOX}`, { headers })).status, 401);
  }
  assert.equal((await call('/legal', { headers: { Authorization: `Bearer ${'x'.repeat(43)}` } })).status, 200);
});

test('l\'API n\'est pas référencée par les moteurs de recherche', { skip }, async () => {
  assert.equal((await read('/search')).headers.get('x-robots-tag'), 'noindex');
});

test('limite des appels sans compte, sans effet sur les connectés', { skip }, async () => {
  const limited = await listen(createApp({ ...appOptions(), visitorRateLimit: 3 }));
  try {
    const base = `http://127.0.0.1:${limited.address().port}`;
    for (let i = 0; i < 3; i += 1) assert.equal((await call('/search', { base })).status, 200);
    const res = await call('/search', { base });
    assert.equal(res.status, 429);
    assert.equal(res.body.error.code, 'TOO_MANY_REQUESTS');
    assert.ok(Number(res.headers.get('retry-after')) >= 1);
    assert.equal((await call('/search', { base, token: bob.token })).status, 200);
    assert.equal((await call('/legal', { base })).status, 200);
  } finally {
    await new Promise((resolve) => limited.close(resolve));
  }
});

test('limite : une fenêtre par minute, comptée par adresse', () => {
  let time = 0;
  const limit = visitorLimit({ limit: 1, now: () => time });
  const hit = (ip) => {
    let error;
    limit({ user: { visitor: true }, ip }, { set() {} }, (err) => { error = err; });
    return error?.status ?? 200;
  };
  assert.deepEqual([hit('1.1.1.1'), hit('1.1.1.1'), hit('2.2.2.2')], [200, 429, 200]);
  time = 60000;
  assert.equal(hit('1.1.1.1'), 200);
});

test('limite : IPv4, IPv4 dans IPv6, réseau /64 en IPv6', () => {
  assert.equal(clientKey('::ffff:1.2.3.4'), '1.2.3.4');
  assert.equal(clientKey('2001:db8:1:2:3:4:5:6'), clientKey('2001:0db8:1:2::9'));
  assert.notEqual(clientKey('2001:db8:1:2::1'), clientKey('2001:db8:1:3::1'));
  assert.equal(clientKey('::1'), '0:0:0:0');
});
