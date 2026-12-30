// Tests des données personnelles (lot 12, T-07) : export ZIP et suppression de son propre compte,
// contre une vraie base MongoDB. Ignorés sauf si TEST_MONGODB_URI est défini (voir hikes.test.js).
// Base propre (suffixe « -account »).

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import mongoose from 'mongoose';
import sharp from 'sharp';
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
import { Review } from '../server/models/review.js';
import { Favorite } from '../server/models/favorite.js';
import { Log } from '../server/models/log.js';
import { createZip } from '../server/services/zip.js';
import { exportFileName } from '../server/services/account-export.js';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';

const ADMIN = { login: 'chef', password: 'mot-de-passe-admin' };
const PASSWORD = 'sentier-des-cretes';

let server;
let baseUrl;

async function call(method, path, { body, token, raw, type } = {}) {
  const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  if (raw) headers['Content-Type'] = type ?? 'image/jpeg';
  else if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers,
    body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const buffer = Buffer.from(await response.arrayBuffer());
  const isJson = (response.headers.get('content-type') ?? '').includes('json');
  return { status: response.status, headers: response.headers, buffer, body: isJson && buffer.length ? JSON.parse(buffer) : null };
}

// Lecteur ZIP minimal (répertoire central), pour vérifier l'archive : { nom: Buffer }.
function readZip(zip) {
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  const count = zip.readUInt16LE(end + 10);
  let p = zip.readUInt32LE(end + 16);
  const files = {};
  for (let i = 0; i < count; i += 1) {
    assert.equal(zip.readUInt32LE(p), 0x02014b50);
    const method = zip.readUInt16LE(p + 10);
    const size = zip.readUInt32LE(p + 20);
    const nameLength = zip.readUInt16LE(p + 28);
    const offset = zip.readUInt32LE(p + 42);
    const name = zip.subarray(p + 46, p + 46 + nameLength).toString('utf8');
    const local = offset + 30 + zip.readUInt16LE(offset + 26) + zip.readUInt16LE(offset + 28);
    const data = zip.subarray(local, local + size);
    files[name] = method === 0 ? Buffer.from(data) : inflateRawSync(data);
    p += 46 + nameLength;
  }
  return files;
}

async function signup(login) {
  const res = await call('POST', '/auth/signup', {
    body: { login, email: `${login}@example.com`, password: PASSWORD, acceptCgu: true },
  });
  assert.equal(res.status, 201);
  return { token: res.body.token, id: res.body.user.id };
}

async function adminToken() {
  const res = await call('POST', '/auth/login', { body: ADMIN });
  assert.equal(res.status, 200);
  return res.body.token;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 150));
const jpeg = () => sharp({ create: { width: 640, height: 480, channels: 3, background: '#3366aa' } }).jpeg().toBuffer();

const LINE = {
  waypoints: [{ lat: 45, lon: 6 }, { lat: 45.01, lon: 6.01, stop: 'bivouac', bivouac: 'k1' }, { lat: 45.02, lon: 6.02 }],
  segments: [
    { mode: 'free', status: 'computed', coordinates: [[6, 45], [6.01, 45.01]] },
    { mode: 'free', status: 'computed', coordinates: [[6.01, 45.01], [6.02, 45.02]] },
  ],
};

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-account`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), AuthToken.init(), EmailToken.init(), Hike.init(), Bivouac.init(), Poi.init(), Photo.init(), Log.init()]);
  const logger = createLogger({ store: { insert: (entry) => Log.create(entry) } });
  const app = createApp({
    isDatabaseConnected: () => true,
    logger,
    limits: NO_LIMITS, auth: { tokenTtlDays: 30, appUrl: 'http://traceo.test', adminLogin: ADMIN.login, mailer: createMemoryMailer() },
    router: {
      async route(from, to) { return [[from.lon, from.lat, 100], [to.lon, to.lat, 110]]; },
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
  await Promise.all([User, AuthToken, EmailToken, Hike, Bivouac, Poi, Photo, Log, Review, Favorite].map((m) => m.deleteMany({})));
  await ensureAdmin(ADMIN);
});

// Une randonnée avec trace et bivouac (avec photo), une sans trace, un POI avec photo.
async function fill(token) {
  const hike = await call('POST', '/hikes', { token, body: { title: 'Tour des Écrins' } });
  const track = await call('PUT', `/hikes/${hike.body.hike.id}/track`, { token, body: LINE });
  assert.equal(track.status, 200);
  const bivouacId = track.body.created.k1;
  assert.equal((await call('POST', `/bivouacs/${bivouacId}/photos`, { token, raw: await jpeg() })).status, 201);
  await call('POST', '/hikes', { token, body: { title: 'Tour des Écrins' } }); // même titre, sans trace
  const poi = await call('POST', '/pois', { token, body: { lat: 45.1, lon: 6.1, type: 'water', name: 'Source' } });
  assert.equal((await call('POST', `/pois/${poi.body.poi?.id ?? poi.body.id}/photos`, { token, raw: await jpeg() })).status, 201);
  // Le POI a plus de 24 h : communautaire, il restera à la suppression du compte (le bivouac, récent, part).
  const past = new Date(Date.now() - 25 * 3600 * 1000);
  await Poi.collection.updateOne({ _id: new mongoose.Types.ObjectId(poi.body.poi.id) }, { $set: { createdAt: past, communityAt: new Date(past.getTime() + 24 * 3600 * 1000) } });
  return { hikeId: hike.body.hike.id, bivouacId, poiId: poi.body.poi?.id ?? poi.body.id };
}

test('les routes /account exigent une connexion', { skip }, async () => {
  for (const [method, path] of [['GET', '/account/export'], ['GET', '/account/footprint'], ['GET', '/account/places'], ['GET', '/account/summary'], ['POST', '/account/help-seen'], ['POST', '/account/delete']]) {
    assert.equal((await call(method, path, { body: method === 'POST' ? { login: 'x' } : undefined })).status, 401, `${method} ${path}`);
  }
});

test('zip : un fichier rangé sans compression se relit tel quel', () => {
  const photo = Buffer.from([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
  const files = readZip(createZip([{ name: 'a.txt', content: 'bonjour' }, { name: 'p.jpg', content: photo, store: true }]));
  assert.equal(files['a.txt'].toString(), 'bonjour');
  assert.deepEqual(files['p.jpg'], photo);
});

test('nom de l\'archive : pseudo et date', () => {
  assert.equal(exportFileName('Anna_B', new Date('2026-12-17T10:00:00Z')), 'traceo-Anna-B-2026-12-17.zip');
});

test('export : données JSON, GPX et photos, sans journal, rien des autres', { skip }, async () => {
  const anna = await signup('anna');
  const bruno = await signup('bruno');
  const { hikeId, bivouacId, poiId } = await fill(anna.token);
  await call('POST', '/hikes', { token: bruno.token, body: { title: 'Rando de Bruno' } });
  await settle();

  const res = await call('GET', '/account/export?lang=fr', { token: anna.token });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/zip');
  assert.match(res.headers.get('content-disposition'), /attachment; filename="traceo-anna-\d{4}-\d{2}-\d{2}\.zip"/);
  assert.equal(res.headers.get('cache-control'), 'no-store');

  const files = readZip(res.buffer);
  const names = Object.keys(files).sort();
  assert.deepEqual(names, [
    'donnees.json',
    'gpx/Tour-des-Ecrins.gpx',
    `photos/bivouac-${bivouacId}/1.jpg`,
    `photos/poi-${poiId}/1.jpg`,
  ]);

  const data = JSON.parse(files['donnees.json']);
  assert.equal(data.format, 'traceo-account-export');
  assert.equal(data.account.login, 'anna');
  assert.equal(data.account.email, 'anna@example.com');
  assert.equal(data.account.passwordHash, undefined);
  assert.equal(data.account.failedLogins, undefined);
  assert.ok(data.account.cgu.version);
  assert.equal(data.sessions.length, 1);
  assert.equal(data.sessions[0].tokenHash, undefined);
  assert.equal(data.hikes.length, 2);
  const withTrack = data.hikes.find((h) => h.id === hikeId);
  assert.equal(withTrack.gpx, 'gpx/Tour-des-Ecrins.gpx');
  assert.equal(withTrack.waypoints.length, 3);
  assert.equal(data.hikes.find((h) => h.id !== hikeId).gpx, null);
  assert.equal(data.bivouacs.length, 1);
  assert.deepEqual(data.bivouacs[0].photos.map((p) => p.file), [`photos/bivouac-${bivouacId}/1.jpg`]);
  assert.equal(data.pois.length, 1);
  assert.equal(data.pois[0].name, 'Source');
  assert.equal(data.pois[0].photos.length, 1);
  assert.ok(!JSON.stringify(data).includes('Bruno'));

  const gpx = files['gpx/Tour-des-Ecrins.gpx'].toString();
  assert.match(gpx, /<gpx [^>]*creator="Traceo"/);
  assert.match(gpx, /<type>bivouac<\/type>/);

  const photo = await sharp(files[`photos/bivouac-${bivouacId}/1.jpg`]).metadata();
  assert.equal(photo.format, 'jpeg');

  // Pas de journal dans l'export (décision de Gregory, 17/12/2026).
  assert.ok(!names.some((n) => n.startsWith('journal')));

  // L'export lui-même est journalisé.
  await settle();
  const exported = await Log.findOne({ type: 'activity', action: 'export', 'details.object': 'account' });
  assert.equal(exported.userId.toString(), anna.id);
  assert.equal(exported.details.hikes, 2);
  assert.equal(exported.details.photos, 2);
});

test('export de l\'administrateur : ses propres données seulement', { skip }, async () => {
  const anna = await signup('anna');
  await fill(anna.token);
  const admin = await adminToken();
  const res = await call('GET', '/account/export', { token: admin });
  assert.equal(res.status, 200);
  const data = JSON.parse(readZip(res.buffer)['donnees.json']);
  assert.equal(data.account.role, 'admin');
  assert.deepEqual([data.hikes.length, data.bivouacs.length, data.pois.length], [0, 0, 0]);
});

test('places : mes bivouacs et POI, partout, rien des autres', { skip }, async () => {
  const anna = await signup('anna');
  const bruno = await signup('bruno');
  const { bivouacId, poiId } = await fill(anna.token);
  await call('POST', '/pois', { token: bruno.token, body: { lat: 46, lon: 7, type: 'danger', name: 'Éboulis' } });
  const res = await call('GET', '/account/places', { token: anna.token });
  assert.equal(res.status, 200);
  assert.equal(res.body.truncated, false);
  const ids = res.body.places.map((p) => p.id).sort();
  assert.deepEqual(ids, [bivouacId, poiId].sort());
  const bivouac = res.body.places.find((p) => p.id === bivouacId);
  assert.equal(bivouac.kind, 'bivouac');
  assert.equal(bivouac.hikes, 1);
  assert.equal((await call('GET', '/account/places', { token: bruno.token })).body.places.length, 1);
});

test('summary : mes chiffres, publics et privés, rien des autres', { skip }, async () => {
  const anna = await signup('anna');
  const bruno = await signup('bruno');
  const empty = await call('GET', '/account/summary', { token: anna.token });
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body, {
    since: new Date().toISOString().slice(0, 7),
    hikes: { public: 0, private: 0, distance: 0, ascent: 0 },
    bivouacs: 0, pois: 0, pending: 0, favorites: 0, reviews: 0,
  });

  const { hikeId, poiId } = await fill(anna.token);
  await call('POST', '/hikes', { token: bruno.token, body: { title: 'Rando de Bruno' } });
  const { hike } = (await call('PATCH', `/hikes/${hikeId}`, { token: anna.token, body: { visibility: 'public', description: 'Belle' } })).body;
  const mine = (await call('GET', '/account/summary', { token: anna.token })).body;
  assert.deepEqual([mine.hikes.public, mine.hikes.private], [1, 1]);
  assert.ok(mine.hikes.distance > 0);
  assert.equal(mine.hikes.distance, hike.distance);
  assert.equal(mine.hikes.ascent, hike.ascent);
  assert.deepEqual([mine.bivouacs, mine.pois, mine.pending], [1, 1, 1]); // le bivouac a moins de 24 h

  // Avis et favoris de Bruno sur le contenu d'Anna : comptés chez lui, pas chez elle.
  assert.ok((await call('PUT', `/hikes/${hikeId}/favorite`, { token: bruno.token })).status < 300);
  assert.ok((await call('PUT', `/pois/${poiId}/favorite`, { token: bruno.token })).status < 300);
  await Review.create({ kind: 'hike', target: hikeId, author: bruno.id, rating: 4, comment: 'Bien' });
  const summary = async (token) => (await call('GET', '/account/summary', { token })).body;
  const his = await summary(bruno.token);
  assert.deepEqual([his.favorites, his.reviews], [2, 1]);
  const hers = await summary(anna.token);
  assert.deepEqual([hers.favorites, hers.reviews], [0, 0]);

  // Randonnée redevenue privée : son favori sort du compte, comme de la liste.
  await call('PATCH', `/hikes/${hikeId}`, { token: anna.token, body: { visibility: 'private' } });
  const after = await summary(bruno.token);
  assert.equal(after.favorites, 1);
  assert.equal((await call('GET', '/account/favorites', { token: bruno.token })).body.favorites.length, 1);
});

test('footprint : ce que la suppression effacerait', { skip }, async () => {
  const anna = await signup('anna');
  const { hikeId } = await fill(anna.token);
  const res = await call('GET', '/account/footprint', { token: anna.token });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { hikes: 2, bivouacs: 1, pois: 0, otherHikes: 0, kept: 1, keptHikes: 0, reviews: 0 });

  // Une randonnée publiée (lot B1) reste après la suppression : elle est comptée à part.
  const published = await call('PATCH', `/hikes/${hikeId}`, { token: anna.token, body: { visibility: 'public', description: 'Belle' } });
  assert.equal(published.status, 200);
  const after = (await call('GET', '/account/footprint', { token: anna.token })).body;
  assert.deepEqual([after.hikes, after.keptHikes], [1, 1]);
});

test('suppression : pseudo exigé, puis plus rien du compte en base', { skip }, async () => {
  const anna = await signup('anna');
  const other = await call('POST', '/auth/login', { body: { login: 'anna', password: PASSWORD } }); // 2e appareil
  const bruno = await signup('bruno');
  await fill(anna.token);
  await call('POST', '/hikes', { token: bruno.token, body: { title: 'Rando de Bruno' } });

  const missing = await call('POST', '/account/delete', { token: anna.token, body: {} });
  assert.equal(missing.status, 400);
  assert.equal(missing.body.error.code, 'LOGIN_MISMATCH');
  const wrong = await call('POST', '/account/delete', { token: anna.token, body: { login: 'bruno' } });
  assert.equal(wrong.body.error.code, 'LOGIN_MISMATCH');
  assert.equal(await Hike.countDocuments({ owner: anna.id }), 2);

  // Majuscules et espaces autour ignorés (pseudo unique sans tenir compte de la casse, T-15).
  const res = await call('POST', '/account/delete', { token: anna.token, body: { login: ' Anna ' } });
  assert.equal(res.status, 200);
  // Le POI (communautaire, plus de 24 h) et sa photo restent (décisions de Gregory, 18/12/2026).
  assert.deepEqual(res.body.deleted, { hikes: 2, bivouacs: 1, pois: 0, photos: 1, reviews: 0, detachedHikes: 0 });
  await settle();

  const id = new mongoose.Types.ObjectId(anna.id);
  assert.equal(await User.countDocuments({ _id: id }), 0);
  assert.equal(await AuthToken.countDocuments({ userId: id }), 0);
  assert.equal(await EmailToken.countDocuments({ userId: id }), 0);
  assert.equal(await Hike.countDocuments({ owner: id }), 0);
  assert.equal(await Bivouac.countDocuments({ creator: id }), 0);
  assert.equal(await Poi.countDocuments({ creator: id }), 1, 'POI communautaire conservé');
  assert.equal(await Photo.countDocuments({ owner: id }), 1, 'sa photo du POI conservée');
  assert.equal(await Log.countDocuments({ userId: id }), 0, 'plus aucun log rattaché au compte');

  // Les jetons (les deux appareils) ne marchent plus ; le pseudo est libre.
  assert.equal((await call('GET', '/auth/me', { token: anna.token })).status, 401);
  assert.equal((await call('GET', '/auth/me', { token: other.body.token })).status, 401);
  assert.equal((await call('POST', '/auth/login', { body: { login: 'anna', password: PASSWORD } })).status, 401);

  // La suppression reste journalisée, sans pseudo ni e-mail.
  const line = await Log.findOne({ action: 'user.deleted' }).lean();
  assert.equal(line.userId, null);
  assert.equal(line.details.by, 'self');
  assert.equal(line.details.deletedUserId, anna.id);
  assert.ok(!JSON.stringify(line).includes('anna'));

  // Bruno n'est pas touché.
  assert.equal(await Hike.countDocuments({ owner: bruno.id }), 1);
});

test('suppression : le compte administrateur est refusé', { skip }, async () => {
  const admin = await adminToken();
  const res = await call('POST', '/account/delete', { token: admin, body: { login: ADMIN.login } });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'CANNOT_DELETE_ADMIN');
  assert.equal(await User.countDocuments({ role: 'admin' }), 1);
});

test('suppression : un bivouac utilisé par la randonnée de l\'admin y devient une fin d\'étape', { skip }, async () => {
  const anna = await signup('anna');
  const { hikeId, bivouacId } = await fill(anna.token);
  const copy = await cloneHike(hikeId, (await User.findOne({ role: 'admin' }))._id);
  const fp = await call('GET', '/account/footprint', { token: anna.token });
  assert.equal(fp.body.otherHikes, 1);

  const res = await call('POST', '/account/delete', { token: anna.token, body: { login: 'anna' } });
  assert.equal(res.body.deleted.detachedHikes, 1);
  const kept = await Hike.findById(copy.id);
  assert.equal(kept.waypoints[1].stop, 'end');
  assert.equal(kept.waypoints[1].bivouac ?? null, null);
  assert.equal(await Bivouac.countDocuments({ _id: bivouacId }), 0);
});

test('export : un par minute au plus', { skip }, async () => {
  const anna = await signup('anna');
  assert.equal((await call('GET', '/account/export', { token: anna.token })).status, 200);
  const again = await call('GET', '/account/export', { token: anna.token });
  assert.equal(again.status, 429);
  assert.equal(again.body.error.code, 'EXPORT_TOO_FREQUENT');
  assert.ok(Number(again.headers.get('retry-after')) > 0);
  // Une minute plus tard, c'est de nouveau possible.
  await User.updateOne({ loginLower: 'anna' }, { $set: { lastExportAt: new Date(Date.now() - 61_000) } });
  assert.equal((await call('GET', '/account/export', { token: anna.token })).status, 200);
});

test('aide du premier usage : gardée avec le compte, une seule fois chacune', { skip }, async () => {
  const body = { login: 'aidee', email: 'aidee@example.org', password: PASSWORD, acceptCgu: true, lang: 'fr' };
  const { token, user } = (await call('POST', '/auth/signup', { body })).body;
  assert.deepEqual(user.helpSeen, []);
  for (const help of ['map', 'map', 'hike']) {
    assert.equal((await call('POST', '/account/help-seen', { token, body: { help } })).status, 200);
  }
  assert.deepEqual((await call('GET', '/auth/me', { token })).body.user.helpSeen, ['map', 'hike']);
  for (const help of ['autre', undefined, { $ne: null }]) {
    const res = await call('POST', '/account/help-seen', { token, body: { help } });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_HELP');
  }
});
