// Tests de la recherche (lot B4, B-10 et B-11). La partie API demande une vraie base MongoDB :
// ignorée sans TEST_MONGODB_URI, base propre au fichier (suffixe « -search »), VIDÉE par ces tests.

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
import { textPatterns } from '../server/services/text-search.js';
import { SEARCH_PAGE_SIZE } from '../server/routes/search.js';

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

const search = async (params, token = bob.token) => {
  const res = await call('GET', `/search?${new URLSearchParams(params)}`, { token });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
};
const titles = async (params, token) => (await search(params, token)).hikes.map((h) => h.title);
const names = async (params, token) => (await search({ kind: 'places', ...params }, token)).places.map((p) => p.name);

let clock = 0;
function addHike(title, { description = 'Une description', visibility = 'public', stages = 1, distance = 10000, ascent = 300, line, bivouacs = [], owner = alice.id } = {}) {
  clock += 1000;
  const coordinates = line ?? [[6, 45], [6.1, 45.1]];
  return Hike.create({
    owner, title, description, visibility, bivouacs,
    publishedAt: visibility === 'public' ? new Date(Date.UTC(2026, 0, 1) + clock) : null,
    segments: [{ mode: 'free', status: 'computed', coordinates }],
    stats: { distance, ascent, stageCount: stages },
  });
}
const community = () => new Date(Date.now() - DAY_MS);
const addBivouac = (name, extra = {}) => Bivouac.create({ creator: alice.id, name, lat: 45, lon: 6, communityAt: community(), ...extra });
const addPoi = (name, extra = {}) => Poi.create({ creator: alice.id, type: 'water', name, lat: 45, lon: 6, communityAt: community(), ...extra });

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-search`;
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

const finds = (query, text) => {
  const patterns = textPatterns(query);
  return patterns.length > 0 && patterns.every((p) => new RegExp(p, 'iu').test(text));
};

test('texte saisi : morceaux de mots, accents facultatifs des deux côtés, aucun opérateur', () => {
  for (const [query, text] of [['alcon', 'Balcons'], ['ecrins', 'Tour des ÉCRINS'], ['écrins', 'tour des ecrins'], ['coeur', 'Cœur'], ['cœur', 'COEUR'], ['randonnee', 'Randonne\u0301e'], ['l\'abb', 'L’Abbaye'], ['mont blanc', 'Blancs monts']]) {
    assert.ok(finds(query, text), `${query} / ${text}`);
  }
  for (const [query, text] of [['écrns', 'Écrins'], ['mont corse', 'Mont Blanc'], ['.*', 'Corse']]) {
    assert.ok(!finds(query, text), `${query} / ${text}`);
  }
  assert.deepEqual(textPatterns(' -"… '), []);
});

test('la recherche est ouverte sans compte (lot B7)', { skip }, async () => {
  assert.equal((await call('GET', '/search?q=corse')).status, 200);
});

test('randonnées : titre et description, sans accent ni majuscule, tous les mots', { skip }, async () => {
  await addHike('Tour des Écrins');
  await addHike('Traversée du Vercors', { description: 'Plus sauvage que les Écrins' });
  await addHike('GR20', { description: 'Corse, du nord au sud' });
  assert.deepEqual(await titles({ q: 'ecrins' }), ['Tour des Écrins', 'Traversée du Vercors'], 'le titre compte plus');
  assert.deepEqual(await titles({ q: 'TRAVERSEE ecrins' }), ['Traversée du Vercors']);
  assert.deepEqual(await titles({ q: 'gr20 corse' }), ['GR20']);
  assert.deepEqual(await titles({ q: 'écrns' }), [], 'pas de tolérance aux fautes');
  assert.deepEqual(await titles({ q: '-"' }), []);
  assert.deepEqual(await titles({ q: 'crin' }), ['Tour des Écrins', 'Traversée du Vercors'], 'au milieu d\'un mot');
  await addHike('Belvercorse');
  assert.deepEqual(await titles({ q: 'vercor' }), ['Traversée du Vercors', 'Belvercorse'], 'début de mot d\'abord');
  await Hike.deleteOne({ title: 'Belvercorse' });
  assert.deepEqual(await titles({}), ['GR20', 'Traversée du Vercors', 'Tour des Écrins'], 'sans texte : publiées récemment d\'abord');
});

test('randonnées : jamais une privée, ni pour son auteur ni pour l\'admin ; dépubliée, elle disparaît', { skip }, async () => {
  await addHike('Secret corse', { visibility: 'private' });
  const hike = await addHike('Corse publique');
  const admin = (await call('POST', '/auth/login', { body: ADMIN })).body.token;
  for (const token of [alice.token, bob.token, admin]) assert.deepEqual(await titles({ q: 'corse' }, token), ['Corse publique']);
  const [mine] = (await search({ q: 'corse' }, alice.token)).hikes;
  assert.equal(mine.mine, true);
  const [other] = (await search({ q: 'corse' })).hikes;
  assert.equal(other.mine, false);
  assert.deepEqual(other.author, { id: alice.id, login: 'alice' });
  const res = await call('PATCH', `/hikes/${hike._id}`, { token: alice.token, body: { visibility: 'private' } });
  assert.equal(res.status, 200);
  assert.deepEqual(await titles({ q: 'corse' }), []);
});

test('randonnées : filtres étapes, distance, D+, bivouacs, combinés au texte', { skip }, async () => {
  const biv = await addBivouac('Lac');
  await addHike('Courte', { stages: 1, distance: 8000, ascent: 200 });
  await addHike('Moyenne', { stages: 3, distance: 45000, ascent: 2500, bivouacs: [biv._id] });
  await addHike('Longue', { stages: 10, distance: 180000, ascent: 12000 });
  assert.deepEqual(await titles({ stages: '2,3' }), ['Moyenne']);
  assert.deepEqual(await titles({ stages: '3,' }), ['Longue', 'Moyenne'], 'bornes comprises');
  assert.deepEqual(await titles({ distance: ',45000' }), ['Moyenne', 'Courte']);
  assert.deepEqual(await titles({ ascent: '1000,20000', distance: '100000,' }), ['Longue']);
  assert.deepEqual(await titles({ bivouacs: '1' }), ['Moyenne']);
  assert.deepEqual(await titles({ q: 'longue', bivouacs: '1' }), []);
  assert.equal((await titles({ stages: ',' })).length, 3);
});

test('randonnées : zone, la trace doit vraiment y passer', { skip }, async () => {
  await addHike('Dedans');
  await addHike('Diagonale', { line: [[5, 44], [8, 47]] });
  assert.deepEqual(await titles({ bbox: '5.9,44.9,6.2,45.2' }), ['Diagonale', 'Dedans']);
  assert.deepEqual(await titles({ bbox: '7.5,44.1,7.9,44.5' }), [], 'dans l\'emprise de la diagonale, pas sur sa trace');
  assert.deepEqual(await titles({ q: 'dedans', bbox: '5.9,44.9,6.2,45.2' }), ['Dedans']);
});

test('bivouacs et POI : communautaires seulement, par nom et par zone', { skip }, async () => {
  await addBivouac('Lac Bleu');
  await addPoi('Source du lac');
  await addPoi('Falaise', { type: 'danger', lat: 50, description: 'lac' });
  await addBivouac('Lac caché', { communityAt: new Date(Date.now() + DAY_MS) });
  assert.deepEqual((await names({ q: 'LAC' })).sort(), ['Lac Bleu', 'Source du lac']);
  assert.deepEqual((await names({ q: 'lac' }, alice.token)).sort(), ['Lac Bleu', 'Source du lac'], 'pas le mien de moins de 24 h');
  assert.deepEqual(await names({ q: 'ALAIS' }), ['Falaise'], 'morceau du nom');
  assert.deepEqual(await names({ bbox: '5,49,7,51' }), ['Falaise']);
  const [danger] = (await search({ kind: 'places', q: 'falaise' })).places;
  assert.equal(danger.kind, 'danger');
});

test('bivouacs et POI : une ou plusieurs sortes', { skip }, async () => {
  await addBivouac('Replat');
  await addPoi('Source');
  await addPoi('Belvédère', { type: 'viewpoint' });
  await addPoi('Falaise', { type: 'danger' });
  assert.equal((await names({})).length, 4, 'toutes par défaut');
  assert.deepEqual(await names({ types: 'bivouac' }), ['Replat']);
  assert.deepEqual(await names({ types: 'water' }), ['Source']);
  assert.deepEqual((await names({ types: 'bivouac,danger' })).sort(), ['Falaise', 'Replat']);
  assert.deepEqual(await names({ types: 'viewpoint,danger', q: 'falaise' }), ['Falaise']);
  for (const types of ['', 'lac', 'water,', 'water,lac']) {
    const res = await call('GET', `/search?kind=places&types=${types}`, { token: bob.token });
    assert.deepEqual([res.status, res.body.error?.code], [400, 'INVALID_SEARCH'], types);
  }
});

test('pagination : pas de doublon ni d\'oubli, avec et sans zone, deux collections comprises', { skip }, async () => {
  const total = SEARCH_PAGE_SIZE + 5;
  for (let i = 0; i < total; i += 1) await addHike(`Boucle ${i}`);
  for (let i = 0; i < total; i += 1) await (i % 2 ? addPoi : addBivouac)(`Point ${i}`);
  for (const [kind, params] of [['hikes', {}], ['hikes', { q: 'boucle' }], ['hikes', { bbox: '5,44,7,46' }], ['places', {}], ['places', { q: 'point' }]]) {
    const first = await search({ kind, ...params });
    const second = await search({ kind, ...params, page: 2 });
    assert.equal(first[kind].length, SEARCH_PAGE_SIZE);
    assert.equal(first.more, true);
    assert.equal(second.more, false);
    assert.equal(new Set([...first[kind], ...second[kind]].map((x) => x.id)).size, total, `${kind} ${JSON.stringify(params)}`);
  }
});

test('paramètres invalides : 400 au code stable', { skip }, async () => {
  const cases = ['kind=users', 'page=0', 'page=abc', 'page=999', 'bivouacs=oui', `q=${'a'.repeat(201)}`, 'q=a&q=b'];
  for (const query of cases) {
    const res = await call('GET', `/search?${query}`, { token: bob.token });
    assert.equal(res.status, 400, query);
    assert.equal(res.body.error.code, 'INVALID_SEARCH', query);
  }
  for (const query of ['stages=3', 'stages=4,2', 'distance=a,b']) {
    for (const path of ['/search?', '/hikes?bbox=5,44,7,46&']) {
      const res = await call('GET', `${path}${query}`, { token: bob.token });
      assert.equal(res.status, 400, path + query);
      assert.equal(res.body.error.code, 'INVALID_FILTER', path + query);
    }
  }
  assert.equal((await call('GET', '/search?bbox=1,2', { token: bob.token })).body.error.code, 'INVALID_BBOX');
});

test('zone visible de la carte : mêmes filtres, traces et icônes, les miennes comprises', { skip }, async () => {
  await addHike('Courte', { stages: 1, distance: 8000, ascent: 200 });
  await addHike('Longue', { stages: 4, distance: 70000, ascent: 4000 });
  await addHike('Privée longue', { stages: 5, distance: 90000, ascent: 5000, visibility: 'private', owner: bob.id });
  for (const markers of ['', '&markers=1']) {
    const shown = async (query) => (await call('GET', `/hikes?bbox=5,44,7,46${markers}${query}`, { token: bob.token })).body.hikes.map((h) => h.title);
    assert.deepEqual(await shown(''), ['Privée longue', 'Courte', 'Longue']);
    assert.deepEqual(await shown('&stages=2,'), ['Privée longue', 'Longue']);
    assert.deepEqual(await shown('&distance=,70000&ascent=1000,'), ['Longue']);
  }
});
