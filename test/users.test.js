// Tests du profil public (lot B6, B-40). Demandent une vraie base MongoDB : ignorés sans
// TEST_MONGODB_URI, base propre au fichier (suffixe « -users »), VIDÉE par ces tests.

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
import { PUBLIC_PAGE_SIZE } from '../server/services/public-content.js';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';
const ADMIN = { login: 'chef', password: 'mot-de-passe-admin' };
const DAY_MS = 24 * 60 * 60 * 1000;

let server;
let baseUrl;
let alice;
let bob;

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

const profile = async (login, token = bob.token) => {
  const res = await call('GET', `/users/${login}`, { token });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.user;
};
const list = async (login, kind, token = bob.token) => (await call('GET', `/users/${login}/${kind}`, { token })).body[kind];

let clock = 0;
function addHike(title, { description = 'Une description', visibility = 'public', owner = alice.id } = {}) {
  clock += 1000;
  return Hike.create({
    owner, title, description, visibility,
    publishedAt: visibility === 'public' ? new Date(Date.UTC(2026, 0, 1) + clock) : null,
    stats: { distance: 10000, ascent: 300, stageCount: 2 },
    reviewStats: { average: 4, count: 1, lastAt: new Date() },
  });
}
const community = () => new Date(Date.now() - DAY_MS);
const addBivouac = (name, extra = {}) => Bivouac.create({ creator: alice.id, name, lat: 45, lon: 6, communityAt: community(), ...extra });
const addPoi = (name, extra = {}) => Poi.create({ creator: alice.id, type: 'water', name, lat: 45, lon: 6, communityAt: community(), ...extra });

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-users`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await mongoose.connection.dropDatabase();
  await Promise.all([User, AuthToken, EmailToken, Hike, Bivouac, Poi].map((m) => m.createIndexes()));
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
  await Promise.all([User, AuthToken, EmailToken, Hike, Bivouac, Poi].map((m) => m.deleteMany({})));
  await ensureAdmin(ADMIN);
  alice = await signup('alice');
  bob = await signup('bob');
});

test('profil : pseudo, mois d\'inscription, nombres ; rien de privé, le même pour tous', { skip }, async () => {
  await User.updateOne({ _id: alice.id }, { $set: { createdAt: new Date('2026-03-31T12:00:00Z') } }, { timestamps: false, overwriteImmutable: true });
  await addHike('Publique');
  await addHike('Privée', { visibility: 'private' });
  await addHike('De bob', { owner: bob.id });
  await addBivouac('Partagé');
  await addBivouac('Récent', { communityAt: new Date(Date.now() + DAY_MS) });
  await addPoi('Source');
  await addPoi('Source de bob', { creator: bob.id });

  const expected = { id: alice.id, login: 'alice', since: '2026-03', hikes: 1, places: 2 };
  const admin = (await call('POST', '/auth/login', { body: ADMIN })).body.token;
  for (const token of [bob.token, alice.token, admin]) {
    assert.deepEqual(await profile('alice', token), expected);
    assert.deepEqual((await list('alice', 'hikes', token)).map((h) => h.title), ['Publique']);
    assert.deepEqual((await list('alice', 'places', token)).map((p) => p.name).sort(), ['Partagé', 'Source']);
  }
  assert.equal((await profile('ALICE')).login, 'alice');
});

test('profil : formes courtes de la recherche, plus récents d\'abord', { skip }, async () => {
  await addHike('Ancienne');
  await addHike('Nouvelle');
  const hikes = await list('alice', 'hikes');
  assert.deepEqual(hikes.map((h) => h.title), ['Nouvelle', 'Ancienne']);
  assert.deepEqual(hikes[0].author, { id: alice.id, login: 'alice' });
  assert.equal(hikes[0].mine, false);
  assert.equal(hikes[0].reviews.average, 4);
  assert.equal((await list('alice', 'hikes', alice.token))[0].mine, true);
});

test('profil : compte sans contenu public et administrateur, vides mais visibles', { skip }, async () => {
  for (const login of ['bob', ADMIN.login]) {
    const user = await profile(login, alice.token);
    assert.equal(user.hikes + user.places, 0);
    assert.deepEqual(Object.keys(user).sort(), ['hikes', 'id', 'login', 'places', 'since']);
    assert.deepEqual(await list(login, 'places', alice.token), []);
  }
});

test('profil : pages', { skip }, async () => {
  for (let i = 0; i <= PUBLIC_PAGE_SIZE; i += 1) await addPoi(`Source ${i}`);
  const first = (await call('GET', '/users/alice/places', { token: bob.token })).body;
  assert.equal(first.places.length, PUBLIC_PAGE_SIZE);
  assert.equal(first.more, true);
  const second = (await call('GET', '/users/alice/places?page=2', { token: bob.token })).body;
  assert.equal(second.places.length, 1);
  assert.equal(second.more, false);
  assert.equal(new Set([...first.places, ...second.places].map((p) => p.id)).size, PUBLIC_PAGE_SIZE + 1);
  for (const page of ['0', 'x', '21']) {
    const res = await call('GET', `/users/alice/hikes?page=${page}`, { token: bob.token });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_PAGE');
  }
});

test('profil : pseudo inconnu ou compte supprimé introuvable, contenus gardés sans pseudo', { skip }, async () => {
  const hike = await addHike('Gardée');
  assert.equal((await call('POST', '/account/delete', { token: alice.token, body: { login: 'alice' } })).status, 200);
  for (const path of ['alice', 'alice/hikes', 'alice/places', 'inconnu', 'a', '%24ne']) {
    const res = await call('GET', `/users/${path}`, { token: bob.token });
    assert.equal(res.status, 404, path);
    assert.equal(res.body.error.code, 'USER_NOT_FOUND');
  }
  const kept = await call('GET', `/hikes/${hike.id}`, { token: bob.token });
  assert.equal(kept.body.hike.author.login, null);
});

test('profil : lisible sans compte (lot B7), même réponse que pour un membre', { skip }, async () => {
  for (const path of ['alice', 'alice/hikes', 'alice/places']) {
    const visitor = await call('GET', `/users/${path}`);
    assert.equal(visitor.status, 200, path);
  }
});
