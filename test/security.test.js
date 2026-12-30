// Protections issues de l'audit de sécurité (30/12/2026). Les tests avec MongoDB sont ignorés sans TEST_MONGODB_URI
// (base propre, suffixe « -security », VIDÉE).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { scryptSync } from 'node:crypto';
import { createApp } from '../server/app.js';
import { NO_LIMITS } from './no-limits.js';
import { ensureAdmin } from '../server/auth/admin.js';
import { hashToken } from '../server/auth/tokens.js';
import { needsRehash } from '../server/auth/passwords.js';
import { createMemoryMailer } from '../server/mail/mailer.js';
import { createCounter, LIMITS } from '../server/middleware/rate-limit.js';
import { assertHikeQuota, assertPlaceQuota } from '../server/services/quotas.js';
import { hikeOutline } from '../server/services/hike-outline.js';
import { parseGpx, planImport } from '../server/services/gpx.js';
import { parseXml, XmlError } from '../server/services/xml.js';
import { AuthToken } from '../server/models/auth-token.js';
import { User } from '../server/models/user.js';
import { Hike } from '../server/models/hike.js';
import { Poi } from '../server/models/poi.js';

const base = process.env.TEST_MONGODB_URI;
const uri = base && base.replace(/([^/?]+)(\?|$)/, '$1-security$2');
const skip = !uri && 'TEST_MONGODB_URI non défini';
const ADMIN = { login: 'chef', password: 'mot-de-passe-admin' };
const PASSWORD = 'mot-de-passe-1';
const appOptions = (more) => ({
  isDatabaseConnected: () => true,
  limits: NO_LIMITS,
  auth: { tokenTtlDays: 30, appUrl: 'https://traceo.test', adminLogin: ADMIN.login, mailer: createMemoryMailer() },
  ...more,
});
const listen = (app) => new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
async function call(server, method, path, { token, body } = {}) {
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, body: await res.json().catch(() => null) };
}
const signup = (server, login) => call(server, 'POST', '/auth/signup', { body: { login, email: `${login}@example.com`, password: PASSWORD, acceptCgu: true } });
const login = (server, name, password) => call(server, 'POST', '/auth/login', { body: { login: name, password } });

let server;
before(async () => {
  if (skip) return;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), AuthToken.init()]);
  await ensureAdmin(ADMIN);
  server = await listen(createApp(appOptions()));
});
after(async () => {
  if (skip) return;
  await new Promise((resolve) => server.close(resolve));
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('en-têtes de sécurité sur le front et l\'API', async () => {
  const s = await listen(createApp({ isDatabaseConnected: () => true, vectorTilesUrl: 'https://tuiles.example/planet' }));
  try {
    for (const path of ['/', '/api/health', '/api/rien']) {
      const { headers } = await fetch(`http://127.0.0.1:${s.address().port}${path}`);
      const csp = headers.get('content-security-policy');
      assert.match(csp, /script-src 'self';/);
      assert.match(csp, /connect-src 'self' https:\/\/tiles\.openfreemap\.org https:\/\/tuiles\.example;/);
      assert.equal(headers.get('x-frame-options'), 'DENY');
      assert.equal(headers.get('x-content-type-options'), 'nosniff');
      assert.equal(headers.get('referrer-policy'), 'strict-origin-when-cross-origin'); // jamais no-referrer
      assert.equal(headers.get('strict-transport-security'), null); // pas d'APP_URL en HTTPS
    }
  } finally {
    s.close();
  }
});

test('compteur : limite, attente, nouvelle fenêtre', () => {
  let time = 0;
  const hit = createCounter({ limit: 2, windowMs: 10000, now: () => time });
  assert.deepEqual([hit('a'), hit('a'), hit('a'), hit('b')], [0, 0, 10, 0]);
  time = 10001;
  assert.equal(hit('a'), 0);
});

test('fichiers piégés : lecture en temps borné', () => {
  const started = performance.now();
  for (const text of [`<gpx>${'<!--'.repeat(80000)}`, `<gpx a${' '.repeat(100000)}`, `<gpx>${'<a '.repeat(50000)}`]) {
    assert.throws(() => parseXml(text), XmlError);
  }
  const tiny = '<trk><trkseg><trkpt lat="45" lon="6"/><trkpt lat="45.001" lon="6"/></trkseg></trk>';
  const many = parseGpx(`<gpx version="1.1">${tiny.repeat(26000)}</gpx>`);
  assert.throws(() => planImport(many, { tracks: 'all' }), (err) => err.code === 'GPX_TOO_LARGE');
  const zigzag = Array.from({ length: 100000 }, (_, i) => [6 + i * 1e-6, 45 + (i % 2) * 0.01 * (1 - i / 200000), null]);
  assert.ok(hikeOutline([{ coordinates: zigzag }]));
  assert.ok(performance.now() - started < 8000, 'trop long');
});

test('connexions en parallèle : pas plus de 5 essais avant le blocage', { skip }, async () => {
  await signup(server, 'marie');
  const results = await Promise.all(Array.from({ length: 30 }, (_, i) => login(server, 'marie', `faux-mot-${i}`)));
  assert.equal(results.filter((r) => r.status === 401).length, 5);
  const locked = results.filter((r) => r.status === 429);
  assert.equal(locked.length, 25);
  assert.equal(locked[0].body.error.code, 'ACCOUNT_LOCKED');
  assert.ok(Number(locked[0].headers.get('retry-after')) > 0);
  assert.equal((await login(server, 'marie', PASSWORD)).status, 429);
  await User.updateOne({ login: 'marie' }, { $set: { lockedUntil: new Date(Date.now() - 1000) } });
  assert.equal((await login(server, 'marie', PASSWORD)).status, 200);
  const user = await User.findOne({ login: 'marie' });
  assert.equal(user.failedLogins, 0);
  assert.equal(user.lockedUntil, null);
});

test('inscriptions et connexions limitées par adresse, e-mails par destinataire', { skip }, async () => {
  const mailer = createMemoryMailer();
  const few = { limit: 2, windowMs: 60000 };
  const options = (limits) => appOptions({ limits: { ...NO_LIMITS, ...limits }, auth: { ...appOptions().auth, mailer } });
  const limited = await listen(createApp(options({ signup: few })));
  const mails = await listen(createApp(options({ mailPerAddress: few })));
  try {
    assert.deepEqual([(await signup(limited, 'un-a')).status, (await signup(limited, 'un-b')).status], [201, 201]);
    const refused = await signup(limited, 'un-c');
    assert.equal(refused.status, 429);
    assert.equal(refused.body.error.code, 'TOO_MANY_REQUESTS');
    assert.ok(Number(refused.headers.get('retry-after')) > 0);
    const before = mailer.sent.length;
    for (const name of ['deux-a', 'deux-b', 'deux-c']) {
      const res = await call(mails, 'POST', '/auth/signup', { body: { login: name, email: 'meme@example.com', password: PASSWORD, acceptCgu: true } });
      assert.equal(res.status, 201); // le compte est créé quand même
    }
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(mailer.sent.length - before, 2);
  } finally {
    limited.close();
    mails.close();
  }
  assert.ok(LIMITS.route.limit >= 300, 'le calcul d\'une longue trace doit passer');
});

test('changer son mot de passe et déconnecter ses autres appareils', { skip }, async () => {
  const token = (await signup(server, 'paul')).body.token;
  const other = (await login(server, 'paul', PASSWORD)).body.token;
  const change = (body, as = token) => call(server, 'POST', '/auth/change-password', { token: as, body });
  assert.equal((await change({ currentPassword: 'faux-mot-1', newPassword: 'nouveau-mot-1' })).body.error.code, 'WRONG_PASSWORD');
  assert.equal((await change({ currentPassword: PASSWORD, newPassword: 'court' })).body.error.code, 'INVALID_PASSWORD');
  assert.equal((await change({ currentPassword: PASSWORD, newPassword: 'nouveau-mot-1' })).status, 200);
  assert.equal((await call(server, 'GET', '/auth/me', { token })).status, 200);
  assert.equal((await call(server, 'GET', '/auth/me', { token: other })).status, 401);
  assert.equal((await login(server, 'paul', PASSWORD)).status, 401);
  assert.equal((await login(server, 'paul', 'nouveau-mot-1')).status, 200);
  assert.equal((await call(server, 'POST', '/auth/logout-others', { token })).body.revoked, 1);
  assert.equal((await call(server, 'POST', '/auth/logout-others')).status, 401);
  // Une session volée ne permet pas d'essayer des mots de passe sans fin.
  for (let i = 0; i < 5; i += 1) await change({ currentPassword: `faux-mot-${i}`, newPassword: 'nouveau-mot-2' });
  assert.equal((await change({ currentPassword: 'nouveau-mot-1', newPassword: 'nouveau-mot-2' })).status, 429);
  const admin = (await login(server, ADMIN.login, ADMIN.password)).body.token;
  assert.equal((await change({ currentPassword: ADMIN.password, newPassword: 'nouveau-mot-1' }, admin)).body.error.code, 'ADMIN_PASSWORD_IN_ENV');
});

test('administrateur : session d\'un jour sans visite, 30 pour les autres', { skip }, async () => {
  const DAY = 24 * 60 * 60 * 1000;
  const admin = (await login(server, ADMIN.login, ADMIN.password)).body.token;
  const user = (await signup(server, 'luc')).body.token;
  const record = await AuthToken.findOne({ tokenHash: hashToken(admin) });
  assert.ok(record.expiresAt - Date.now() <= DAY);
  // Jetons émis avant cette règle : échéance lointaine, dernière visite il y a deux jours.
  const old = { $set: { lastUsedAt: new Date(Date.now() - 2 * DAY), expiresAt: new Date(Date.now() + 28 * DAY) } };
  await AuthToken.updateMany({ tokenHash: { $in: [hashToken(admin), hashToken(user)] } }, old);
  assert.equal((await call(server, 'GET', '/auth/me', { token: admin })).status, 401);
  assert.equal((await call(server, 'GET', '/auth/me', { token: user })).status, 200);
});

test('ancienne empreinte de mot de passe : acceptée puis refaite', { skip }, async () => {
  await signup(server, 'anne');
  const salt = Buffer.alloc(16, 7);
  const params = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
  const current = (await User.findOne({ login: 'anne' })).passwordHash.split('$');
  const key = scryptSync(PASSWORD, salt, Buffer.from(current[5], 'base64').length, params);
  await User.updateOne({ login: 'anne' }, { $set: { passwordHash: `scrypt$32768$8$1$${salt.toString('base64')}$${key.toString('base64')}` } });
  assert.equal((await login(server, 'anne', PASSWORD)).status, 200);
  assert.equal(needsRehash((await User.findOne({ login: 'anne' })).passwordHash), false);
  assert.equal((await login(server, 'anne', PASSWORD)).status, 200);
});

test('nombre de contenus par compte, titre sans balise sur la carte, adresse mal encodée', { skip }, async () => {
  const { token, user } = (await signup(server, 'zoe')).body;
  const id = user.id ?? (await User.findOne({ login: 'zoe' })).id;
  const bad = await call(server, 'GET', '/hikes/%zz', { token });
  assert.deepEqual([bad.status, bad.body.error.code], [400, 'INVALID_REQUEST']);
  const hike = await call(server, 'POST', '/hikes', { token, body: { title: '<b>Tour</b>' } });
  assert.equal(hike.status, 201);
  assert.equal(hike.body.hike.title, '<b>Tour</b>'); // gardé tel quel, partout ailleurs
  const points = [[6, 45, 100], [6.01, 45.01, 200]];
  const track = await call(server, 'PUT', `/hikes/${hike.body.hike.id}/track`, { token, body: {
    waypoints: points.map(([lon, lat]) => ({ lat, lon })), segments: [{ mode: 'free', status: 'computed', coordinates: points }],
  } });
  assert.equal(track.status, 200, JSON.stringify(track.body));
  const shown = await call(server, 'GET', '/hikes?bbox=5.9,44.9,6.1,45.1', { token });
  assert.equal(shown.body.hikes[0].title, '‹b>Tour‹/b>');

  await Poi.create({ creator: id, type: 'water', name: 'Source', lat: 45, lon: 6 });
  assert.equal(await Hike.countDocuments({ owner: id }), 1);
  const me = { id, role: 'user' };
  await assert.rejects(assertHikeQuota(me, 1), (e) => e.status === 409 && e.code === 'HIKE_LIMIT_REACHED');
  await assertHikeQuota(me, 2);
  await assertHikeQuota({ id, role: 'admin' }, 1);
  await assertPlaceQuota(me, 199);
  await assert.rejects(assertPlaceQuota(me, 200), (e) => e.status === 429 && e.code === 'PLACE_LIMIT_REACHED');
});
