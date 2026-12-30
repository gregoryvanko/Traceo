// Randonnées gardées sur l'appareil (lot C1-5) : zone emportée, téléchargement (coupure, limites, mise à
// jour), et API. Les tests d'API demandent une vraie base MongoDB : ignorés sans TEST_MONGODB_URI, base
// propre au fichier (suffixe « -offline »), VIDÉE par ces tests.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import mongoose from 'mongoose';
import { createApp } from '../server/app.js';
import { NO_LIMITS } from './no-limits.js';
import { createMemoryMailer } from '../server/mail/mailer.js';
import { isVisitorRoute } from '../server/middleware/auth.js';
import { User } from '../server/models/user.js';
import { AuthToken, EmailToken } from '../server/models/auth-token.js';
import { Hike } from '../server/models/hike.js';
import { Bivouac } from '../server/models/bivouac.js';
import { Poi } from '../server/models/poi.js';
import { Photo } from '../server/models/photo.js';
import { buildSavedGpx } from '../public/js/gpx-export.js';
import { zoneOf } from '../public/js/offline-zone.js';
import { downloadPack, gunzip } from '../public/js/offline-download.js';
import { createVectorSource } from '../public/js/vector-source.js';

// ---- Zone ---------------------------------------------------------------------------------------

const tileOf = (lat, lon, z) => {
  const rad = (lat * Math.PI) / 180;
  return [z, Math.floor(((lon + 180) / 360) * 2 ** z), Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * 2 ** z)].join('/');
};

test('zone : la surface entourée par la trace, plus 200 m', () => {
  // Boucle de 11 km de côté environ, sans rien au milieu.
  const zone = zoneOf([[45, 6], [45.1, 6], [45.1, 6.14], [45, 6.14]]);
  assert.ok(zone.contains({ lat: 45.05, lon: 6.07 }), 'milieu de la boucle');
  assert.ok(zone.contains({ lat: 44.9984, lon: 6.07 }), 'à 180 m au sud');
  assert.ok(!zone.contains({ lat: 44.9976, lon: 6.07 }), 'à 270 m au sud');
  const tiles = new Set(zone.tiles().map((tile) => tile.join('/')));
  for (let z = 7; z <= 14; z += 1) {
    for (const [lat, lon] of [[45, 6], [45.05, 6.07], [45.1, 6.14]]) assert.ok(tiles.has(tileOf(lat, lon, z)), `zoom ${z}`);
  }
  assert.ok(![...tiles].some((tile) => Number(tile.split('/')[0]) < 7));
  assert.ok(!tiles.has(tileOf(45.05, 6.3, 14)));
  assert.equal(zone.tiles(5), null);
});

test('zone : une trace en ligne droite ou un seul point ont aussi la leur', () => {
  assert.ok(zoneOf([[45, 6], [45.05, 6.05], [45.1, 6.1]]).contains({ lat: 45.05, lon: 6.051 }));
  assert.ok(zoneOf([[45, 6]]).tiles().length >= 8);
});

// ---- Téléchargement -------------------------------------------------------------------------------

function memoryStore() {
  const packs = new Map();
  const files = new Map();
  return {
    packs,
    files,
    listPacks: async () => [...packs.values()].map((p) => structuredClone(p)),
    putPack: async (pack) => { packs.set(pack.key, structuredClone(pack)); },
    deletePack: async (key) => {
      packs.delete(key);
      for (const path of [...files.keys()]) if (path.startsWith(`${key}/`)) files.delete(path);
    },
    putFile: async (key, path, data) => { files.set(`${key}/${path}`, data); },
    getFile: async (key, path) => files.get(`${key}/${path}`),
    deleteFile: async (key, path) => { files.delete(`${key}/${path}`); },
    listFiles: async (key) => [...files.keys()].filter((path) => path.startsWith(`${key}/`)).map((path) => path.slice(key.length + 1)),
    measure: async (key) => {
      const own = [...files].filter(([path]) => path.startsWith(`${key}/`));
      return { count: own.length, bytes: own.reduce((sum, [, data]) => sum + data.byteLength, 0) };
    },
  };
}

const planOf = (count, extra = {}) => ({
  hike: { id: 'h1', title: 'Tour' },
  version: '1',
  places: [{ id: 'b1', kind: 'bivouac', photos: [{ id: 'p1' }] }],
  zone: { tiles: Array.from({ length: count }, (_, x) => [14, x, 0]) },
  ...extra,
});

function setup(handler = () => new Response('tuile')) {
  const store = memoryStore();
  const calls = [];
  const download = (options = {}) => downloadPack({
    store,
    plan: planOf(10),
    user: 'u1',
    template: 'https://tuiles.test/2026/{z}/{x}/{y}',
    withPhotos: false,
    fetchPhoto: async (place, id, size) => new TextEncoder().encode(`${id}-${size}`).buffer,
    fetchImpl: async (url, { signal } = {}) => { signal?.throwIfAborted(); calls.push(url); return handler(url, calls.length); },
    retryMs: 0,
    ...options,
  });
  return { store, calls, download };
}

test('téléchargement : tuiles recompressées, contrôle final, 4 demandes à la fois au plus', async () => {
  let running = 0;
  let most = 0;
  const { store, calls, download } = setup(async (url) => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => { setTimeout(resolve, 2); });
    running -= 1;
    return url.includes('/3/') ? new Response('', { status: 404 }) : new Response('tuile');
  });
  const seen = [];
  assert.deepEqual(await download({ onProgress: (done, total) => seen.push([done, total]) }), { ready: true });
  assert.equal(most, 4);
  assert.equal(calls.length, 10);
  assert.deepEqual(seen.at(-1), [10, 10]);
  const [pack] = store.packs.values();
  assert.equal(pack.status, 'ready');
  assert.equal(pack.count, 10);
  assert.deepEqual(pack.places[0].photos, [], 'photos non demandées : pas annoncées sans réseau');
  const data = store.files.get(`${pack.key}/tile/14/0/0`);
  assert.equal(gunzipSync(Buffer.from(data)).toString(), 'tuile');
  assert.equal(Buffer.from(await gunzip(data)).toString(), 'tuile');
  assert.equal(store.files.get(`${pack.key}/tile/14/3/0`).byteLength, 0, 'tuile absente à la source : gardée vide');
});

test('coupure : ce qui est arrivé reste, seul le reste est redemandé', async () => {
  let cut = true;
  const { store, calls, download } = setup((url, n) => {
    if (cut && n > 5) throw new TypeError('réseau');
    return new Response('tuile');
  });
  await assert.rejects(download(), /réseau/);
  const [pack] = store.packs.values();
  assert.equal(pack.status, 'partial');
  const kept = (await store.listFiles(pack.key)).length;
  assert.ok(kept > 0 && kept <= 5);
  cut = false;
  calls.length = 0;
  assert.deepEqual(await download(), { ready: true });
  assert.equal(calls.length, 10 - kept);
  assert.equal(store.packs.size, 1);
});

test('pause demandée : rien n\'est perdu, et rien n\'est annoncé prêt', async () => {
  const controller = new AbortController();
  const { store, download } = setup((url, n) => {
    if (n === 6) controller.abort();
    return new Response('tuile');
  });
  await assert.rejects(download({ signal: controller.signal }), { name: 'AbortError' });
  assert.equal([...store.packs.values()][0].status, 'partial');
});

test('limites d\'OpenFreeMap : arrêt au nombre et au poids, la suite sur demande', async () => {
  const { store, calls, download } = setup();
  const limits = { tiles: 4, bytes: 1e9 };
  assert.deepEqual(await download({ limits }), { ready: false, done: 4, total: 10 });
  assert.equal((await download({ limits })).done, 8);
  assert.deepEqual(await download({ limits }), { ready: true });
  assert.equal(calls.length, 10);
  const heavy = setup();
  const { done } = await heavy.download({ limits: { tiles: 1000, bytes: 50 } });
  assert.ok(done >= 1 && done <= 5, String(done));
  assert.equal([...store.packs.values()][0].status, 'ready');
});

test('mise à jour : l\'ancienne copie sert jusqu\'au bout, ses tuiles sont reprises', async () => {
  let down = false;
  const { store, calls, download } = setup(() => {
    if (down) throw new TypeError('réseau');
    return new Response('tuile');
  });
  await download({ withPhotos: true });
  const [old] = store.packs.values();
  assert.equal(old.count, 12, 'deux tailles par photo');
  calls.length = 0;
  down = true;
  await assert.rejects(download({ plan: planOf(12, { version: '2' }) }));
  assert.equal(store.packs.get(old.key).status, 'ready', 'toujours utilisable');
  assert.equal((await store.listFiles(old.key)).length, 12);
  down = false;
  calls.length = 0;
  await download({ plan: planOf(12, { version: '2' }) });
  assert.equal(calls.length, 2, 'seules les nouvelles tuiles');
  assert.equal(store.packs.size, 1);
  assert.equal([...store.packs.values()][0].version, '2');
  assert.ok(![...store.files.keys()].some((path) => path.startsWith(old.key)));
});

test('carte de la source d\'une autre date : jamais deux versions mélangées', async () => {
  const { store, calls, download } = setup();
  await download({ limits: { tiles: 4, bytes: 1e9 } });
  calls.length = 0;
  await download({ template: 'https://tuiles.test/2027/{z}/{x}/{y}' });
  assert.equal(calls.length, 10);
  assert.equal(store.packs.size, 1);
});

test('carte : l\'appareil d\'abord, la source pour ce qui manque, rien sans réseau', async () => {
  let online = true;
  const calls = [];
  let errors = 0;
  const source = createVectorSource({
    getSourceUrl: async () => 'https://tuiles.test/planet',
    device: { readTile: async (z, x) => ({ 1: new ArrayBuffer(3), 2: new ArrayBuffer(0) }[x]), isOnline: () => online },
    onError: () => { errors += 1; },
    fetchImpl: async (url) => { calls.push(url); return url.endsWith('/planet') ? Response.json({ tiles: ['https://tuiles.test/{z}/{x}/{y}'] }) : new Response('abcd'); },
  });
  assert.equal((await source.getZxy(14, 1, 0)).data.byteLength, 3);
  assert.equal(await source.getZxy(14, 2, 0), undefined);
  assert.equal(calls.length, 0);
  assert.equal((await source.getZxy(14, 3, 0)).data.byteLength, 4);
  online = false;
  calls.length = 0;
  await assert.rejects(source.getZxy(14, 4, 0));
  assert.equal(calls.length, 0);
  assert.equal(errors, 0);
});

// ---- API ------------------------------------------------------------------------------------------

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';
let server;
let baseUrl;
let alice;
let bob;
let chef;
const ids = {};

async function call(path, token) {
  const response = await fetch(`${baseUrl}/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: response.status, body: await response.json() };
}

async function account(login, role = 'user') {
  const response = await fetch(`${baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, email: `${login}@example.com`, password: 'sentier-des-cretes', acceptCgu: true }),
  });
  const { token, user } = await response.json();
  if (role === 'admin') await User.updateOne({ _id: user.id }, { role });
  return { token, id: user.id };
}

const track = {
  waypoints: [{ lat: 45, lon: 6 }, { lat: 45.1, lon: 6.1 }],
  segments: [{ mode: 'free', status: 'computed', coordinates: [[6, 45, 1000], [6.1, 45, 1100], [6.1, 45.1, 1200]] }],
  stats: { distance: 19000, ascent: 200, stageCount: 1 },
};

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-offline`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await mongoose.connection.dropDatabase();
  await Promise.all([User, AuthToken, EmailToken, Hike, Bivouac, Poi, Photo].map((m) => m.createIndexes()));
  const app = createApp({ isDatabaseConnected: () => true, limits: NO_LIMITS, auth: { tokenTtlDays: 30, appUrl: 'http://traceo.test', adminLogin: 'patron', mailer: createMemoryMailer() } });
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  alice = await account('alice');
  bob = await account('bob');
  chef = await account('chef', 'admin');
  const past = new Date(Date.now() - 1000);
  const at = (lat, lon, name, extra = {}) => ({ creator: alice.id, lat, lon, name, communityAt: past, ...extra });
  const [own, recent] = await Promise.all([
    Bivouac.create(at(45.05, 6.1, 'De la randonnée')),
    Bivouac.create(at(45.02, 6.08, 'Récent', { communityAt: undefined })),
    Bivouac.create(at(45.2, 6.05, 'Trop loin')),
    // Dans l'emprise, mais hors du triangle entouré par la trace.
    Bivouac.create(at(45.09, 6.01, 'Coin')),
  ]);
  const water = await Poi.create(at(45.03, 6.07, 'Source', { type: 'water' }));
  const photo = await Photo.create({ owner: alice.id, parentKind: 'poi', parent: water._id, image: Buffer.from('grande'), thumb: Buffer.from('petite'), width: 10, height: 10 });
  const [open, secret, empty, huge] = await Promise.all([
    Hike.create({ owner: alice.id, title: 'Publique', description: 'x', visibility: 'public', publishedAt: past, ...track, bivouacs: [own._id] }),
    Hike.create({ owner: alice.id, title: 'Privée', ...track, bivouacs: [own._id] }),
    Hike.create({ owner: alice.id, title: 'Vide' }),
    Hike.create({ owner: alice.id, title: 'Immense', ...track, waypoints: [{ lat: 40, lon: 0 }, { lat: 50, lon: 0 }, { lat: 50, lon: 12 }] }),
  ]);
  for (const [name, doc] of Object.entries({ own, recent, water, photo, open, secret, empty, huge })) ids[name] = doc._id.toString();
});

after(async () => {
  if (skip) return;
  await new Promise((resolve) => server.close(resolve));
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('hors ligne : fermé aux visiteurs', () => {
  assert.ok(!isVisitorRoute('GET', '/hikes/x/offline'));
  assert.ok(!isVisitorRoute('GET', '/account/offline-hikes'));
});

test('GET /hikes/:id/offline : tout ce qu\'il faut emporter', { skip }, async () => {
  const { status, body } = await call(`/hikes/${ids.open}/offline`, bob.token);
  assert.equal(status, 200);
  assert.equal(body.hike.title, 'Publique');
  assert.equal(body.hike.segments.length, 1);
  assert.equal(body.tileCount, body.zone.tiles.length);
  assert.deepEqual([body.zone.minZoom, body.zone.maxZoom], [7, 14]);
  assert.deepEqual(body.places.map((p) => p.name).toSorted(), ['De la randonnée', 'Source'], 'ni le récent d\'un autre, ni ceux hors de la zone');
  const water = body.places.find((p) => p.kind === 'water');
  assert.equal(water.creator.login, 'alice');
  assert.equal(water.readOnly, true);
  assert.deepEqual(water.photos, [{ id: ids.photo, width: 10, height: 10, bytes: 12 }]);
  assert.deepEqual([body.photoCount, body.photoBytes], [1, 12]);
  const mine = await call(`/hikes/${ids.open}/offline`, alice.token);
  assert.ok(mine.body.places.some((p) => p.name === 'Récent'), 'mes points récents viennent avec');
});

test('GPX sans réseau : le même fichier que le serveur, étape par étape aussi', { skip }, async () => {
  const day = (lat, lon, extra = {}) => ({ lat, lon, ...extra });
  const { _id } = await Hike.create({
    owner: alice.id, title: 'Été & crêtes', description: 'Deux <jours>', visibility: 'public', publishedAt: new Date(), stats: track.stats,
    waypoints: [day(45, 6), day(45.05, 6.1, { stop: 'bivouac', bivouac: ids.own, stageName: 'Montée', stageNote: 'Dur' }), day(45.06, 6.12), day(45.1, 6.1)],
    segments: [
      { mode: 'routed', status: 'computed', coordinates: [[6, 45, 1000.04], [6.05, 45.02], [6.1, 45.05, 1100]] },
      { mode: 'jump', status: 'computed', coordinates: [[6.1, 45.05], [6.12, 45.06]] },
      { mode: 'free', status: 'computed', coordinates: [[6.12, 45.06], [6.1, 45.1]] },
    ],
    finalStage: { name: '', note: 'Descente' },
    bivouacs: [ids.own],
  });
  await Bivouac.updateOne({ _id: ids.own }, { description: 'Plat', remarks: 'Source', elevation: 812 }, { timestamps: false });
  const { body } = await call(`/hikes/${_id}/offline`, bob.token);
  const untimed = (xml) => xml.replace(/<time>.*<\/time>/, '');
  for (const [query, options] of [['format=tracks&lang=fr', { lang: 'fr' }], ['format=segments&lang=en', { format: 'segments', lang: 'en' }], ['stage=0&lang=fr', { stage: 0, lang: 'fr' }], ['stage=1&lang=en', { stage: 1, lang: 'en' }]]) {
    const response = await fetch(`${baseUrl}/api/hikes/${_id}/gpx?${query}`, { headers: { Authorization: `Bearer ${bob.token}` } });
    const expected = await response.text();
    const file = buildSavedGpx(body, options);
    assert.match(expected, /<cmt>Source<\/cmt>/);
    assert.equal(untimed(file.content), untimed(expected), query);
    assert.ok(response.headers.get('content-disposition').includes(`"${file.name}"`));
  }
  await Hike.deleteOne({ _id });
});

test('GET /hikes/:id/offline?summary=1 : les tailles seulement', { skip }, async () => {
  const { body } = await call(`/hikes/${ids.open}/offline?summary=1`, bob.token);
  assert.deepEqual(Object.keys(body).toSorted(), ['estimatedBytes', 'photoBytes', 'photoCount', 'tileCount', 'version']);
});

test('hors ligne : les miennes et les publiques, pas les privées des autres', { skip }, async () => {
  assert.equal((await call(`/hikes/${ids.secret}/offline`, alice.token)).status, 200);
  assert.equal((await call(`/hikes/${ids.secret}/offline`, bob.token)).status, 404);
  const admin = await call(`/hikes/${ids.secret}/offline`, chef.token);
  assert.deepEqual([admin.status, admin.body.error.code], [403, 'OFFLINE_FORBIDDEN']);
  assert.equal((await call(`/hikes/${ids.open}/offline`)).status, 401);
});

test('hors ligne : sans trace, ou zone trop grande', { skip }, async () => {
  assert.equal((await call(`/hikes/${ids.empty}/offline`, alice.token)).body.error.code, 'HIKE_WITHOUT_TRACK');
  assert.equal((await call(`/hikes/${ids.huge}/offline`, alice.token)).body.error.code, 'OFFLINE_ZONE_TOO_LARGE');
});

test('GET /account/offline-hikes : modifiée, dépubliée, supprimée', { skip }, async () => {
  const state = async (id, token = bob.token) => (await call(`/account/offline-hikes?ids=${id}`, token)).body.hikes[0];
  const { version } = (await call(`/hikes/${ids.open}/offline?summary=1`, bob.token)).body;
  assert.deepEqual(await state(ids.open), { id: ids.open, available: true, version });
  // Un bivouac de la randonnée changé compte aussi.
  await Bivouac.findByIdAndUpdate(ids.own, { remarks: 'Sec en été' });
  const changed = await state(ids.open);
  assert.notEqual(changed.version, version);
  assert.equal(changed.version, (await call(`/hikes/${ids.open}/offline?summary=1`, bob.token)).body.version);
  await Hike.findByIdAndUpdate(ids.open, { visibility: 'private' });
  assert.deepEqual(await state(ids.open), { id: ids.open, available: false, version: null });
  assert.equal((await state(ids.open, alice.token)).available, true);
  assert.equal((await state(new mongoose.Types.ObjectId().toString())).available, false);
  assert.equal((await state('pas-un-id')).available, false);
  assert.equal((await call('/account/offline-hikes?ids=', bob.token)).status, 400);
  assert.equal((await call('/account/offline-hikes?ids=x')).status, 401);
});
