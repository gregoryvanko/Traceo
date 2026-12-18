// Import GPX routé par BRouter (18/12/2026), contre une vraie base MongoDB et un BRouter simulé.
// Ignoré sauf si TEST_MONGODB_URI est défini ; base propre suffixée « -gpxroute ».

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../server/app.js';
import { createLogger } from '../server/logging/logger.js';
import { createMemoryMailer } from '../server/mail/mailer.js';
import { ensureAdmin } from '../server/auth/admin.js';
import { User } from '../server/models/user.js';
import { AuthToken, EmailToken } from '../server/models/auth-token.js';
import { Hike } from '../server/models/hike.js';
import { RoutingError } from '../server/services/routing.js';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';
const ADMIN = { login: 'chef', password: 'mot-de-passe-admin' };

let server;
let baseUrl;
const logs = [];
let mode = 'ok'; // ok | down
let calls = 0;

// BRouter simulé : le chemin suit la ligne droite, avec un point d'altitude au milieu.
const router = {
  async route(from, to) {
    calls += 1;
    if (mode === 'down') throw new RoutingError('unavailable', 'réseau');
    return [[from.lon, from.lat, 300], [(from.lon + to.lon) / 2, (from.lat + to.lat) / 2, 310], [to.lon, to.lat, 320]];
  },
  async elevation() { return 300; },
};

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
  return { status: response.status, body: await response.json().catch(() => null) };
}

const gpx = (n) => `<?xml version="1.0"?><gpx version="1.1" creator="GVK" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Zest</name><trkseg>${
  Array.from({ length: n }, (_, i) => `<trkpt lat="${50 + (i % 2) * 0.0003}" lon="${6 + i * 0.001}"/>`).join('')}</trkseg></trk></gpx>`;

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-gpxroute`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), AuthToken.init(), EmailToken.init(), Hike.init()]);
  const logger = createLogger({ store: { insert: async (e) => logs.push(e) } });
  const app = createApp({
    isDatabaseConnected: () => true,
    logger,
    router,
    elevationSettings: async () => ({}),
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
  await Promise.all([User.deleteMany({}), AuthToken.deleteMany({}), EmailToken.deleteMany({}), Hike.deleteMany({})]);
  await ensureAdmin(ADMIN);
  logs.length = 0;
  calls = 0;
  mode = 'ok';
});

async function signup() {
  const res = await call('POST', '/auth/signup', { body: { login: 'importeur', email: 'i@example.com', password: 'sentier-des-cretes', acceptCgu: true } });
  return res.body.token;
}

test('import : trace routée par BRouter, avec altitude et statistiques', { skip }, async () => {
  const token = await signup();
  const res = await call('POST', '/hikes/import?name=zest.gpx', { token, raw: gpx(30) });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const { hike } = res.body;
  assert.equal(calls, 29);
  assert.ok(hike.segments.every((s) => s.mode === 'routed' && s.status === 'computed'));
  assert.ok(hike.segments.length >= 3); // ~2 km, une poignée tous les ~500 m
  assert.equal(hike.minElevation, 300);
  assert.ok(logs.some((l) => l.action === 'import' && l.details?.routed === hike.segments.length && l.details?.free === 0));
});

test('import : BRouter muet → lignes droites, import accepté, panne journalisée', { skip }, async () => {
  const token = await signup();
  mode = 'down';
  const res = await call('POST', '/hikes/import', { token, raw: gpx(30) });
  assert.equal(res.status, 201);
  assert.ok(res.body.hike.segments.every((s) => s.mode === 'free'));
  assert.ok(logs.some((l) => l.type === 'error'));
});
