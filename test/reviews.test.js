// Tests des avis (lot B5, B-30, B-31, B-35, et le filtre « note moyenne » de B-11). Ils demandent une
// vraie base MongoDB : ignorés sans TEST_MONGODB_URI, base propre au fichier (suffixe « -reviews »),
// VIDÉE par ces tests.

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../server/app.js';
import { NO_LIMITS } from './no-limits.js';
import { createMemoryMailer } from '../server/mail/mailer.js';
import { ensureAdmin } from '../server/auth/admin.js';
import { User } from '../server/models/user.js';
import { AuthToken, EmailToken } from '../server/models/auth-token.js';
import { Hike } from '../server/models/hike.js';
import { Bivouac } from '../server/models/bivouac.js';
import { Poi } from '../server/models/poi.js';
import { Review } from '../server/models/review.js';
import { buildAccountExport } from '../server/services/account-export.js';
import { deleteAccount } from '../server/services/account-deletion.js';
import { REVIEWS_PAGE_SIZE } from '../server/routes/reviews.js';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';
const ADMIN = { login: 'chef', password: 'mot-de-passe-admin' };
const DAY_MS = 24 * 60 * 60 * 1000;
const MODELS = [User, AuthToken, EmailToken, Hike, Bivouac, Poi, Review];

let server;
let baseUrl;
let alice;
let bob;
let carl;
let admin;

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
  return { token: res.body.token, id: res.body.user.id ?? (await User.findOne({ login }))._id.toString() };
}

const addHike = (extra = {}) => Hike.create({
  owner: alice.id,
  title: 'Tour des Écrins',
  description: 'Une description',
  visibility: 'public',
  publishedAt: new Date(),
  segments: [{ mode: 'free', status: 'computed', coordinates: [[6, 45], [6.1, 45.1]] }],
  stats: { distance: 10000 },
  ...extra,
});
const addBivouac = (extra = {}) => Bivouac.create({ creator: alice.id, name: 'Replat', lat: 45, lon: 6, communityAt: new Date(Date.now() - DAY_MS), ...extra });

const post = (path, who, body = {}) => call('POST', `${path}/reviews`, { token: who.token, body: { rating: 4, comment: 'Belle vue', ...body } });
const list = async (path, who, query = '') => {
  const res = await call('GET', `${path}/reviews${query}`, { token: who.token });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
};
const refused = (res, status, code) => assert.deepEqual([res.status, res.body?.error?.code], [status, code]);

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-reviews`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await mongoose.connection.dropDatabase();
  await Promise.all(MODELS.map((m) => m.createIndexes()));
  const app = createApp({
    isDatabaseConnected: () => true,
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
  await Promise.all(MODELS.map((m) => m.deleteMany({})));
  await ensureAdmin(ADMIN);
  [alice, bob, carl] = [await signup('alice'), await signup('bob'), await signup('carl')];
  admin = { token: (await call('POST', '/auth/login', { body: ADMIN })).body.token };
});

test('avis sur une randonnée publique : créé, lu par tous, moyenne et nombre à jour', { skip }, async () => {
  const hike = await addHike();
  const path = `/hikes/${hike._id}`;
  assert.deepEqual(await list(path, bob), { summary: { average: null, count: 0, lastAt: null }, canReview: true, mine: null, reviews: [], page: 1, more: false });

  const created = await post(path, bob, { comment: '  Sentier bien balisé  ', visitedOn: '2026-08-14' });
  assert.equal(created.status, 201);
  assert.equal(created.body.review.comment, 'Sentier bien balisé');
  assert.equal(created.body.review.visitedOn, '2026-08-14');
  assert.equal((await post(path, carl, { rating: 5 })).body.summary.average, 4.5);

  const seen = await list(path, alice);
  assert.equal(seen.canReview, false, 'pas sur sa propre randonnée');
  assert.deepEqual(seen.reviews.map((r) => [r.author.login, r.rating, r.mine, r.canDelete]), [['carl', 5, false, false], ['bob', 4, false, false]]);
  const own = await list(path, bob);
  assert.deepEqual([own.mine.mine, own.mine.canDelete, own.canReview, own.reviews.length], [true, true, false, 1]);

  const sheet = (await call('GET', path, { token: bob.token })).body.hike;
  assert.deepEqual([sheet.reviews.average, sheet.reviews.count], [4.5, 2]);
  assert.equal(sheet.updatedAt, hike.updatedAt.toISOString(), 'un avis ne modifie pas la randonnée');
});

test('un seul avis par personne, même envoyé deux fois en même temps', { skip }, async () => {
  const path = `/hikes/${(await addHike())._id}`;
  const both = await Promise.all([post(path, bob), post(path, bob)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  refused(await post(path, bob), 409, 'REVIEW_EXISTS');
  assert.equal((await list(path, carl)).summary.count, 1);
});

test('avis refusés : le sien, privé, POI, bivouac de moins de 24 h, visiteur', { skip }, async () => {
  const hike = await addHike();
  refused(await post(`/hikes/${hike._id}`, alice), 400, 'REVIEW_NOT_ALLOWED');
  refused(await call('POST', `/hikes/${hike._id}/reviews`, { body: { rating: 4, comment: 'Beau' } }), 401, 'UNAUTHENTICATED');

  const secret = await addHike({ visibility: 'private', publishedAt: null });
  refused(await post(`/hikes/${secret._id}`, bob), 404, 'HIKE_NOT_FOUND');
  refused(await call('GET', `/hikes/${secret._id}/reviews`, { token: bob.token }), 404, 'HIKE_NOT_FOUND');
  refused(await post(`/hikes/${secret._id}`, admin), 400, 'REVIEW_NOT_ALLOWED');

  const fresh = await addBivouac({ communityAt: new Date(Date.now() + DAY_MS) });
  refused(await post(`/bivouacs/${fresh._id}`, alice), 400, 'REVIEW_NOT_ALLOWED');
  refused(await post(`/bivouacs/${fresh._id}`, bob), 404, 'BIVOUAC_NOT_FOUND');

  const poi = await Poi.create({ creator: alice.id, type: 'water', name: 'Source', lat: 45, lon: 6, communityAt: new Date(Date.now() - DAY_MS) });
  assert.equal((await post(`/pois/${poi._id}`, bob)).status, 404);
  assert.equal(await Review.countDocuments(), 0);
});

test('champs invalides', { skip }, async () => {
  const path = `/hikes/${(await addHike())._id}`;
  for (const rating of [0, 6, 3.5, '4', null]) refused(await post(path, bob, { rating }), 400, 'INVALID_RATING');
  refused(await post(path, bob, { comment: '   ' }), 400, 'COMMENT_REQUIRED');
  refused(await post(path, bob, { comment: 'a'.repeat(2001) }), 400, 'INVALID_COMMENT');
  const future = new Date(Date.now() + 3 * DAY_MS).toISOString().slice(0, 10);
  for (const visitedOn of ['14/08/2026', '2026-02-30', future, 20260814]) refused(await post(path, bob, { visitedOn }), 400, 'INVALID_VISIT_DATE');
  refused(await call('GET', `${path}/reviews?page=0`, { token: bob.token }), 400, 'INVALID_PAGE');
});

test('bivouac communautaire : son créateur aussi donne un avis ; date du dernier avis (B-31)', { skip }, async () => {
  const bivouac = await addBivouac();
  const path = `/bivouacs/${bivouac._id}`;
  assert.equal((await post(path, alice, { rating: 5 })).status, 201);
  const { review } = (await post(path, bob, { rating: 2 })).body;
  const sheet = (await call('GET', path, { token: carl.token })).body.bivouac;
  assert.deepEqual(sheet.reviews, { average: 3.5, count: 2, lastAt: review.updatedAt });
});

test('modifier : son auteur seul, moyenne et date à jour', { skip }, async () => {
  const path = `/hikes/${(await addHike())._id}`;
  const { review } = (await post(path, bob, { visitedOn: '2026-08-14' })).body;
  const patch = (who, body) => call('PATCH', `${path}/reviews/${review.id}`, { token: who.token, body });
  refused(await patch(carl, { rating: 1 }), 403, 'REVIEW_LOCKED');
  refused(await patch(admin, { rating: 1 }), 403, 'REVIEW_LOCKED');
  refused(await patch(bob, { comment: '' }), 400, 'COMMENT_REQUIRED');
  const res = await patch(bob, { rating: 2, visitedOn: null });
  assert.equal(res.status, 200);
  assert.deepEqual([res.body.review.rating, res.body.review.comment, res.body.review.visitedOn], [2, 'Belle vue', null]);
  assert.deepEqual([res.body.summary.average, res.body.summary.lastAt], [2, res.body.review.updatedAt]);
});

test('supprimer : son auteur ou l\'administrateur (B-35), moyenne recalculée', { skip }, async () => {
  const path = `/hikes/${(await addHike())._id}`;
  const first = (await post(path, bob, { rating: 1 })).body.review;
  const second = (await post(path, carl, { rating: 5 })).body.review;
  const remove = (who, id, base = path) => call('DELETE', `${base}/reviews/${id}`, { token: who.token });
  refused(await remove(alice, first.id), 403, 'REVIEW_LOCKED');
  refused(await remove(bob, first.id, `/hikes/${(await addHike())._id}`), 404, 'REVIEW_NOT_FOUND');
  assert.equal((await list(path, admin)).reviews.every((r) => r.canDelete), true);
  assert.deepEqual((await remove(admin, first.id)).body.summary.average, 5);
  assert.deepEqual((await remove(carl, second.id)).body.summary, { average: null, count: 0, lastAt: null });
  refused(await remove(carl, second.id), 404, 'REVIEW_NOT_FOUND');
});

test('liste globale de l\'administration (B-35) : tous les avis, derniers d\'abord, randonnée redevenue privée comprise', { skip }, async () => {
  const hike = await addHike();
  const bivouac = await addBivouac();
  await post(`/hikes/${hike._id}`, bob, { rating: 2, comment: 'Trop long' });
  await post(`/bivouacs/${bivouac._id}`, carl, { rating: 5 });
  await Hike.updateOne({ _id: hike._id }, { visibility: 'private' });
  refused(await call('GET', '/admin/reviews', { token: bob.token }), 403, 'FORBIDDEN');

  const read = async () => (await call('GET', '/admin/reviews', { token: admin.token })).body;
  const { reviews, truncated } = await read();
  assert.equal(truncated, false);
  assert.deepEqual(reviews.map((r) => [r.author.login, r.rating, r.target]), [
    ['carl', 5, { kind: 'bivouac', id: bivouac._id.toString(), title: 'Replat' }],
    ['bob', 2, { kind: 'hike', id: hike._id.toString(), title: 'Tour des Écrins', visibility: 'private' }],
  ]);

  const removed = await call('DELETE', `/hikes/${hike._id}/reviews/${reviews[1].id}`, { token: admin.token });
  assert.equal(removed.status, 200);
  await deleteAccount(carl.id, { by: 'admin' });
  assert.deepEqual((await read()).reviews, []);
});

test('randonnée redevenue privée : avis cachés, gardés, revus à la republication', { skip }, async () => {
  const hike = await addHike();
  const path = `/hikes/${hike._id}`;
  const { review } = (await post(path, bob)).body;
  await post(path, carl);
  await call('PATCH', path, { token: alice.token, body: { visibility: 'private' } });
  refused(await call('GET', `${path}/reviews`, { token: bob.token }), 404, 'HIKE_NOT_FOUND');
  refused(await call('PATCH', `${path}/reviews/${review.id}`, { token: bob.token, body: { rating: 1 } }), 404, 'HIKE_NOT_FOUND');
  refused(await call('DELETE', `${path}/reviews/${review.id}`, { token: carl.token }), 404, 'HIKE_NOT_FOUND');
  assert.equal((await call('DELETE', `${path}/reviews/${review.id}`, { token: bob.token })).status, 200, 'son auteur le retire quand même');
  await call('PATCH', path, { token: alice.token, body: { visibility: 'public' } });
  assert.equal((await list(path, bob)).summary.count, 1);
});

test('contenu supprimé : ses avis aussi', { skip }, async () => {
  const hike = await addHike();
  const bivouac = await addBivouac();
  await post(`/hikes/${hike._id}`, bob);
  await post(`/bivouacs/${bivouac._id}`, bob);
  assert.equal((await call('DELETE', `/hikes/${hike._id}`, { token: alice.token })).status, 204);
  assert.equal(await Review.countDocuments(), 1);
  assert.equal((await call('DELETE', `/bivouacs/${bivouac._id}`, { token: admin.token })).status, 200);
  assert.equal(await Review.countDocuments(), 0);
});

test('pages, sans mon avis dans la liste', { skip }, async () => {
  const hike = await addHike();
  const path = `/hikes/${hike._id}`;
  await post(path, bob);
  const others = Array.from({ length: REVIEWS_PAGE_SIZE + 1 }, () => ({ kind: 'hike', target: hike._id, author: new mongoose.Types.ObjectId(), rating: 3, comment: 'ok' }));
  await Review.insertMany(others);
  const first = await list(path, bob);
  const second = await list(path, bob, '?page=2');
  assert.deepEqual([first.reviews.length, first.more, second.reviews.length, second.more], [REVIEWS_PAGE_SIZE, true, 1, false]);
  assert.equal(new Set([...first.reviews, ...second.reviews].map((r) => r.id)).size, REVIEWS_PAGE_SIZE + 1);
});

test('recherche : note moyenne minimale (B-11)', { skip }, async () => {
  const good = await addHike({ title: 'Bien notée' });
  const poor = await addHike({ title: 'Mal notée' });
  await addHike({ title: 'Sans avis' });
  await post(`/hikes/${good._id}`, bob, { rating: 4 });
  await post(`/hikes/${good._id}`, carl, { rating: 5 });
  await post(`/hikes/${poor._id}`, bob, { rating: 2 });
  const search = (rating) => call('GET', `/search?rating=${rating}`, { token: bob.token });
  const found = (await search(4.5)).body.hikes;
  assert.deepEqual(found.map((h) => [h.title, h.reviews.average, h.reviews.count]), [['Bien notée', 4.5, 2]]);
  assert.equal((await search(1)).body.hikes.length, 2, 'une randonnée sans avis n\'a pas de note');
  for (const bad of ['0', '6', 'abc', '4,5']) refused(await search(bad), 400, 'INVALID_SEARCH');
});

test('compte supprimé : ses avis disparaissent, les moyennes suivent ; export de ses avis', { skip }, async () => {
  const hike = await addHike();
  const hidden = await addHike({ title: 'Bientôt privée' });
  await post(`/hikes/${hike._id}`, bob, { rating: 1 });
  await post(`/hikes/${hike._id}`, carl, { rating: 5 });
  await post(`/hikes/${hidden._id}`, bob);
  await Hike.updateOne({ _id: hidden._id }, { visibility: 'private' });

  const { files } = await buildAccountExport(bob.id);
  const data = JSON.parse(files.find((f) => f.name === 'donnees.json').content);
  assert.deepEqual(data.reviews.map((r) => [r.kind, r.title, r.rating]), [['hike', 'Tour des Écrins', 1], ['hike', null, 4]]);

  assert.equal((await call('GET', '/account/footprint', { token: bob.token })).body.reviews, 2);
  assert.equal((await deleteAccount(bob.id, { by: 'self' })).reviews, 2);
  assert.deepEqual((await list(`/hikes/${hike._id}`, alice)).summary.average, 5);

  // Randonnée publiée gardée avec ses avis quand son auteur part ; la privée part avec les siens.
  await Review.create({ kind: 'hike', target: hidden._id, author: carl.id, rating: 3, comment: 'ok' });
  await deleteAccount(alice.id, { by: 'self' });
  assert.deepEqual((await Review.find()).map((r) => r.target.toString()), [hike._id.toString()]);
});
