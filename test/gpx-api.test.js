// Tests de l'API GPX (lot 10) contre une vraie base MongoDB : export, import, aller-retour (critère 3
// de la phase A). Ignorés sauf si TEST_MONGODB_URI est défini ; base propre suffixée « -gpx ».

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

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';
const ADMIN = { login: 'chef', password: 'mot-de-passe-admin' };

let server;
let baseUrl;
const logs = [];

async function call(method, path, { body, token, raw } = {}) {
  const response = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(raw !== undefined ? { 'Content-Type': 'application/gpx+xml' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : raw,
  });
  const type = response.headers.get('content-type') ?? '';
  const buffer = Buffer.from(await response.arrayBuffer());
  const parsed = type.includes('json') && buffer.length ? JSON.parse(buffer.toString()) : null;
  return { status: response.status, body: parsed, text: buffer.toString(), buffer, headers: response.headers };
}

async function signup(login) {
  const res = await call('POST', '/auth/signup', {
    body: { login, email: `${login}@example.com`, password: 'sentier-des-cretes', acceptCgu: true },
  });
  assert.equal(res.status, 201);
  return res.body.token;
}

function line(lon0, lat0, n, step = 20) {
  const dLon = step / (111320 * Math.cos((lat0 * Math.PI) / 180));
  return Array.from({ length: n }, (_, i) => [lon0 + i * dLon, lat0 + (i % 2) * 0.0003, 400 + i]);
}

// Randonnée de 3 jours, 2 bivouacs (critère 1 de la phase A).
async function threeDays(token) {
  const { id } = (await call('POST', '/hikes', { token, body: { title: 'Trois jours', description: 'Boucle' } })).body.hike;
  const a = line(5, 50, 200);
  const b = line(a.at(-1)[0], 50, 200);
  const c = line(b.at(-1)[0], 50, 200);
  const p = (pt) => ({ lat: pt[1], lon: pt[0] });
  const body = {
    waypoints: [
      p(a[0]),
      { ...p(a.at(-1)), stop: 'bivouac', bivouac: 'k1', stageName: 'Montée' },
      { ...p(b.at(-1)), stop: 'bivouac', bivouac: 'k2' },
      p(c.at(-1)),
    ],
    segments: [
      { mode: 'routed', status: 'computed', coordinates: a },
      { mode: 'free', status: 'computed', coordinates: [a.at(-1), ...b.slice(1)] },
      { mode: 'routed', status: 'computed', coordinates: [b.at(-1), ...c.slice(1)] },
    ],
    finalStage: { name: '', note: 'Retour' },
  };
  const res = await call('PUT', `/hikes/${id}/track`, { token, body });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  await Bivouac.updateOne({ _id: res.body.created.k1 }, { name: 'Lac', remarks: 'Eau' });
  return { id, bivouacs: [res.body.created.k1, res.body.created.k2] };
}

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-gpx`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), AuthToken.init(), EmailToken.init(), Hike.init(), Bivouac.init()]);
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
  await Promise.all([User.deleteMany({}), AuthToken.deleteMany({}), EmailToken.deleteMany({}), Hike.deleteMany({}), Bivouac.deleteMany({})]);
  await ensureAdmin(ADMIN);
  logs.length = 0;
});

test('visiteur sans jeton : ni export ni import', { skip }, async () => {
  assert.equal((await call('GET', `/hikes/${new mongoose.Types.ObjectId()}/gpx`)).status, 401);
  assert.equal((await call('POST', '/hikes/import', { raw: '<gpx/>' })).status, 401);
});

test('export : GPX par défaut, formats, étape seule, ZIP, refus', { skip }, async () => {
  const token = await signup('exporteur');
  const { id } = await threeDays(token);

  const res = await call('GET', `/hikes/${id}/gpx`, { token });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /application\/gpx\+xml/);
  assert.match(res.headers.get('content-disposition'), /filename="Trois-jours.gpx"/);
  assert.equal((res.text.match(/<trk>/g) ?? []).length, 3);
  assert.equal((res.text.match(/<wpt /g) ?? []).length, 2);
  assert.match(res.text, /contributeurs OpenStreetMap \(ODbL\)/);
  assert.ok(logs.some((l) => l.action === 'export' && l.details?.format === 'tracks'));

  const zip = await call('GET', `/hikes/${id}/gpx?format=files`, { token });
  assert.equal(zip.headers.get('content-type'), 'application/zip');
  assert.equal(zip.buffer.readUInt32LE(0), 0x04034b50);
  assert.equal(zip.buffer.readUInt16LE(zip.buffer.length - 12), 3);

  const stage = await call('GET', `/hikes/${id}/gpx?stage=1&lang=en`, { token });
  assert.match(stage.text, /<name>Stage 2<\/name>/);

  assert.equal((await call('GET', `/hikes/${id}/gpx?format=x`, { token })).body.error.code, 'INVALID_GPX_FORMAT');
  assert.equal((await call('GET', `/hikes/${id}/gpx?stage=9`, { token })).body.error.code, 'INVALID_STAGE');
  // Randonnée d'un autre : introuvable.
  assert.equal((await call('GET', `/hikes/${id}/gpx`, { token: await signup('curieux') })).status, 404);
  // Randonnée sans trace.
  const empty = (await call('POST', '/hikes', { token, body: { title: 'Vide' } })).body.hike;
  assert.equal((await call('GET', `/hikes/${empty.id}/gpx`, { token })).body.error.code, 'HIKE_WITHOUT_TRACK');
});

test('aller-retour : export puis import → randonnée équivalente, bivouacs réutilisés', { skip }, async () => {
  const token = await signup('voyageur');
  const { id, bivouacs } = await threeDays(token);
  const original = (await call('GET', `/hikes/${id}`, { token })).body.hike;
  const gpx = (await call('GET', `/hikes/${id}/gpx`, { token })).text;

  const res = await call('POST', '/hikes/import?name=fichier.gpx', { token, raw: gpx });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const hike = res.body.hike;
  // Export Traceo : fusionné d'office, sans demander (choix 12).
  assert.notEqual(hike.id, id);
  assert.equal(hike.title, 'Trois jours');
  assert.equal(hike.description, 'Boucle');
  assert.equal(hike.stageCount, 3);
  assert.ok(Math.abs(hike.distance - original.distance) / original.distance < 0.02);
  assert.ok(hike.segments.every((s) => s.mode === 'free'));
  // Les deux bivouacs existants sont réutilisés (à moins de 20 m), pas dupliqués.
  assert.deepEqual(hike.bivouacs.map((b) => b.id).sort(), [...bivouacs].sort());
  assert.equal(await Bivouac.countDocuments(), 2);
  assert.deepEqual(hike.bivouacs.map((b) => b.otherHikes), [1, 1]);
  assert.equal(hike.finalStage.note, 'Retour');
  assert.ok(logs.some((l) => l.action === 'import'));

  // Un autre utilisateur importe le même fichier : les bivouacs existants sont repris, même encore
  // cachés (moins de 24 h), sans doublon (décision de Gregory, 18/12/2026, N7).
  const other = await signup('ami');
  const res2 = await call('POST', '/hikes/import?tracks=all', { token: other, raw: gpx });
  assert.equal(res2.status, 201);
  assert.equal(await Bivouac.countDocuments(), 2);
  assert.deepEqual(res2.body.hike.bivouacs.map((b) => b.id).sort(), [...bivouacs].sort());
  const lac = await Bivouac.findOne({ name: 'Lac' });
  assert.equal(lac.remarks, 'Eau');
});

test('import : plusieurs traces → choix demandé, fusion ou une seule', { skip }, async () => {
  const token = await signup('choisisseur');
  const pts = (lon) => line(lon, 45, 100).map((p) => `<trkpt lat="${p[1]}" lon="${p[0]}"><ele>${p[2]}</ele></trkpt>`).join('');
  const gpx = `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Aller</name><trkseg>${pts(6)}</trkseg></trk><trk><name>Retour</name><trkseg>${pts(6.1)}</trkseg></trk></gpx>`;

  const ask = await call('POST', '/hikes/import', { token, raw: gpx });
  assert.equal(ask.status, 409);
  assert.equal(ask.body.error.code, 'GPX_CHOICE_REQUIRED');
  assert.deepEqual(ask.body.tracks.map((t) => t.name), ['Aller', 'Retour']);
  assert.equal(await Hike.countDocuments(), 0);

  const merged = await call('POST', '/hikes/import?tracks=all&name=deux.gpx', { token, raw: gpx });
  assert.equal(merged.status, 201);
  assert.equal(merged.body.hike.title, 'deux');
  assert.equal(merged.body.hike.stageCount, 2);
  assert.equal(merged.body.hike.waypoints.find((w) => w.stop === 'end').stageName, 'Aller');
  assert.equal(merged.body.hike.finalStage.name, 'Retour');

  const single = await call('POST', '/hikes/import?tracks=1', { token, raw: gpx });
  assert.equal(single.body.hike.title, 'Retour');
  assert.equal(single.body.hike.stageCount, 1);
  assert.equal((await call('POST', '/hikes/import?tracks=5', { token, raw: gpx })).body.error.code, 'INVALID_CHOICE');
});

test('import : fichier vide, invalide, sans trace, titre par défaut', { skip }, async () => {
  const token = await signup('importeur');
  assert.equal((await call('POST', '/hikes/import', { token, raw: '' })).body.error.code, 'GPX_EMPTY');
  assert.equal((await call('POST', '/hikes/import', { token, raw: 'pas du xml <' })).body.error.code, 'GPX_INVALID');
  assert.equal((await call('POST', '/hikes/import', { token, raw: '<kml/>' })).body.error.code, 'GPX_INVALID');
  assert.equal((await call('POST', '/hikes/import', { token, raw: '<gpx><wpt lat="1" lon="1"/></gpx>' })).body.error.code, 'GPX_EMPTY');
  const rte = '<gpx><rte><rtept lat="45" lon="6"/><rtept lat="45.01" lon="6"/></rte></gpx>';
  const res = await call('POST', '/hikes/import?lang=en', { token, raw: rte });
  assert.equal(res.status, 201);
  assert.equal(res.body.hike.title, 'Imported hike');
  assert.deepEqual(res.body.hike.segments.map((s) => [s.mode, s.status]), [['routed', 'pending']]);
});

// Demande de Gregory (18/12/2026) : ajouter un GPX en étape supplémentaire depuis le panneau des
// étapes d'une randonnée qui a déjà une étape.
const trk = (name, points, extra = '') => `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">${extra}<trk><name>${name}</name><trkseg>${points.map((p) => `<trkpt lat="${p[1]}" lon="${p[0]}"><ele>${p[2]}</ele></trkpt>`).join('')}</trkseg></trk></gpx>`;

test('étape ajoutée : GPX collé à la fin d\'une randonnée importée', { skip }, async () => {
  const token = await signup('ajouteur');
  const day1 = line(6, 45, 200);
  const first = await call('POST', '/hikes/import', { token, raw: trk('Jour un', day1) });
  assert.equal(first.status, 201);
  const id = first.body.hike.id;
  const before = first.body.hike;

  // Départ du jour 2 à ~10 m de l'arrivée du jour 1, bivouac au départ.
  const start = [day1.at(-1)[0] + 0.0001, day1.at(-1)[1], 500];
  const day2 = line(start[0], start[1], 200);
  const camp = `<wpt lat="${start[1]}" lon="${start[0]}"><name>Prairie</name><type>bivouac</type></wpt>`;
  const res = await call('POST', `/hikes/${id}/import?name=jour2.gpx`, { token, raw: trk('Jour deux', day2, camp) });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const hike = res.body.hike;
  assert.equal(hike.title, before.title); // titre inchangé
  assert.equal(hike.stageCount, 2);
  // Pas de point de départ du GPX en plus : la fin du jour 1 devient le bivouac.
  const cut = hike.waypoints[before.waypoints.length - 1];
  assert.equal(cut.stop, 'bivouac');
  assert.equal(cut.stageName, ''); // la 1re étape garde son nom (vide : « Étape 1 »)
  assert.equal(hike.finalStage.name, 'Jour deux');
  assert.deepEqual(hike.bivouacs.map((b) => b.name), ['Prairie']);
  assert.equal(hike.segments.length, hike.waypoints.length - 1);
  assert.ok(hike.distance > before.distance * 1.8);
  // Les segments du jour 1 n'ont pas bougé.
  assert.deepEqual(hike.segments.slice(0, before.segments.length), before.segments);
  // Le 1er segment ajouté part exactement de la fin du jour 1.
  const join = hike.segments[before.segments.length].coordinates[0];
  assert.deepEqual(join.slice(0, 2), before.segments.at(-1).coordinates.at(-1).slice(0, 2));
  assert.ok(logs.some((l) => l.action === 'import' && l.details?.appended === true));
});

test('étape ajoutée : départ éloigné → ligne droite, fin existante = fin d\'étape ; refus', { skip }, async () => {
  const token = await signup('raccordeur');
  const day1 = line(6, 45, 100);
  const id = (await call('POST', '/hikes/import', { token, raw: trk('A', day1) })).body.hike.id;
  const before = (await call('GET', `/hikes/${id}`, { token })).body.hike;
  const day2 = line(6.05, 45.02, 100);
  const camp = `<wpt lat="${day2[0][1]}" lon="${day2[0][0]}"><type>bivouac</type></wpt>`;
  const res = await call('POST', `/hikes/${id}/import`, { token, raw: trk('B', day2, camp) });
  assert.equal(res.status, 200);
  const hike = res.body.hike;
  const n = before.waypoints.length;
  assert.equal(hike.waypoints[n - 1].stop, 'end');
  assert.equal(hike.waypoints[n].stop, null); // départ du GPX : point simple, bivouac ignoré
  assert.deepEqual(hike.segments[n - 1].coordinates.length, 2); // raccord en ligne droite
  assert.equal(hike.segments[n - 1].mode, 'jump');
  assert.ok(Math.abs(hike.distance - 2 * before.distance) < 50); // le saut ne compte pas
  assert.equal(hike.bivouacs.length, 0);
  assert.equal(hike.stageCount, 2);

  // Plusieurs traces : même choix que l'import.
  const two = `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>X</name><trkseg>${line(6.2, 45, 50).map((p) => `<trkpt lat="${p[1]}" lon="${p[0]}"/>`).join('')}</trkseg></trk><trk><name>Y</name><trkseg>${line(6.3, 45, 50).map((p) => `<trkpt lat="${p[1]}" lon="${p[0]}"/>`).join('')}</trkseg></trk></gpx>`;
  assert.equal((await call('POST', `/hikes/${id}/import`, { token, raw: two })).status, 409);
  const merged = await call('POST', `/hikes/${id}/import?tracks=all`, { token, raw: two });
  assert.equal(merged.body.hike.stageCount, 4);

  // Randonnée d'un autre : introuvable ; fichier vide refusé.
  const other = await signup('intrus');
  assert.equal((await call('POST', `/hikes/${id}/import`, { token: other, raw: trk('Z', day2) })).status, 404);
  assert.equal((await call('POST', `/hikes/${id}/import`, { token, raw: '' })).body.error.code, 'GPX_EMPTY');
  assert.equal((await call('POST', `/hikes/${id}/import`, { raw: trk('Z', day2) })).status, 401);
});
