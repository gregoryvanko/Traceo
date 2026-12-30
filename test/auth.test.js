// Tests de l'authentification (lot 2) contre une vraie base MongoDB.
// Ignorés sauf si TEST_MONGODB_URI est défini, par exemple avec le docker-compose de dev :
//   TEST_MONGODB_URI=mongodb://localhost:27017/traceo-test npm test
// La base indiquée est VIDÉE par ces tests : ne jamais pointer vers une base réelle.

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../server/app.js';
import { NO_LIMITS } from './no-limits.js';
import { createLogger } from '../server/logging/logger.js';
import { createMemoryMailer } from '../server/mail/mailer.js';
import { requireAdmin } from '../server/middleware/auth.js';
import { ensureAdmin, AdminLoginConflictError } from '../server/auth/admin.js';
import { hashToken } from '../server/auth/tokens.js';
import { User } from '../server/models/user.js';
import { AuthToken, EmailToken } from '../server/models/auth-token.js';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';

const ADMIN = { login: 'chef', password: 'mot-de-passe-admin' };
const APP_URL = 'http://traceo.test';
const TTL_DAYS = 30;

let server;
let baseUrl;
let mailer;
const logs = [];

async function call(method, path, { body, token, headers = {} } = {}) {
  const response = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
}

const signup = (overrides = {}) =>
  call('POST', '/auth/signup', {
    body: { login: 'marcheur', email: 'marcheur@example.com', password: 'sentier-des-cretes', acceptCgu: true, ...overrides },
  });

// Lien envoyé par e-mail → jeton (après « #purpose= »).
function tokenFromLastEmail(purpose) {
  const last = mailer.sent.at(-1);
  const match = new RegExp(`${APP_URL}/#${purpose}=([A-Za-z0-9_-]+)`).exec(last.text);
  assert.ok(match, `lien ${purpose} absent de l'e-mail`);
  return match[1];
}

// Les e-mails partent sans être attendus : on laisse la boucle d'événements tourner.
const flush = () => new Promise((resolve) => setImmediate(resolve));

before(async () => {
  if (skip) return;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), AuthToken.init(), EmailToken.init()]);
  mailer = createMemoryMailer();
  const logger = createLogger({ store: { insert: async (e) => logs.push(e) }, secretValues: [ADMIN.password] });
  const app = createApp({
    isDatabaseConnected: () => true,
    logger,
    limits: NO_LIMITS, auth: { tokenTtlDays: TTL_DAYS, appUrl: APP_URL, adminLogin: ADMIN.login, mailer },
    // Route d'administration factice : les vraies arrivent au lot 11.
    routes: (api) => api.get('/admin/ping', requireAdmin, (req, res) => res.json({ ok: true })),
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
  await Promise.all([User.deleteMany({}), AuthToken.deleteMany({}), EmailToken.deleteMany({})]);
  await ensureAdmin(ADMIN);
  mailer.sent.length = 0;
  logs.length = 0;
});

test('parcours complet : inscription → e-mail → vérification → déconnexion → connexion', { skip }, async () => {
  const created = await signup({ lang: 'en' });
  assert.equal(created.status, 201);
  assert.ok(created.body.token);
  assert.deepEqual(
    { login: created.body.user.login, role: created.body.user.role, emailVerified: created.body.user.emailVerified },
    { login: 'marcheur', role: 'user', emailVerified: false },
  );
  assert.equal(created.body.user.passwordHash, undefined);

  // Connexion immédiate : le jeton marche tout de suite (décision de Gregory, 13/12/2026).
  const me = await call('GET', '/auth/me', { token: created.body.token });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.login, 'marcheur');

  // E-mail de vérification, dans la langue demandée.
  await flush();
  assert.equal(mailer.sent.length, 1);
  assert.equal(mailer.sent[0].to, 'marcheur@example.com');
  assert.match(mailer.sent[0].subject, /confirm your email/);
  const verifyToken = tokenFromLastEmail('verify-email');
  assert.equal((await call('POST', `/auth/verify-email/${verifyToken}`)).status, 200);
  assert.equal((await call('GET', '/auth/me', { token: created.body.token })).body.user.emailVerified, true);
  // Usage unique.
  assert.equal((await call('POST', `/auth/verify-email/${verifyToken}`)).body.error.code, 'INVALID_LINK');

  // Déconnexion : le jeton est révoqué.
  assert.equal((await call('POST', '/auth/logout', { token: created.body.token })).status, 204);
  assert.equal((await call('GET', '/auth/me', { token: created.body.token })).status, 401);

  // Connexion (pseudo insensible à la casse).
  const login = await call('POST', '/auth/login', { body: { login: 'MARCHEUR', password: 'sentier-des-cretes' } });
  assert.equal(login.status, 200);
  assert.equal((await call('GET', '/auth/me', { token: login.body.token })).status, 200);
});

test('inscription : règles du pseudo, du mot de passe, des CGU', { skip }, async () => {
  assert.equal((await signup({ login: 'ab' })).body.error.code, 'INVALID_LOGIN');
  assert.equal((await signup({ login: 'a b c' })).body.error.code, 'INVALID_LOGIN');
  assert.equal((await signup({ login: 'x'.repeat(31) })).body.error.code, 'INVALID_LOGIN');
  assert.equal((await signup({ password: '1234567' })).body.error.code, 'INVALID_PASSWORD');
  assert.equal((await signup({ email: 'pas-une-adresse' })).body.error.code, 'INVALID_EMAIL');
  assert.equal((await signup({ acceptCgu: false })).body.error.code, 'CGU_NOT_ACCEPTED');
  assert.equal((await signup({ password: '12345678' })).status, 201, '8 caractères suffisent');

  const user = await User.findOne({ loginLower: 'marcheur' });
  assert.ok(user.cgu.version && user.cgu.acceptedAt, 'version et date des CGU enregistrées');
  assert.match(user.passwordHash, /^scrypt\$/, 'mot de passe haché');
});

test('inscription : pseudo unique sans tenir compte de la casse, pseudo admin réservé', { skip }, async () => {
  assert.equal((await signup()).status, 201);
  const again = await signup({ login: 'Marcheur', email: 'autre@example.com' });
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'LOGIN_TAKEN');
  assert.equal((await signup({ login: 'CHEF' })).body.error.code, 'LOGIN_TAKEN');
});

test('une même adresse e-mail peut servir à plusieurs comptes', { skip }, async () => {
  assert.equal((await signup({ login: 'compte1' })).status, 201);
  assert.equal((await signup({ login: 'compte2' })).status, 201);
});

test('connexion : message neutre, 6e tentative bloquée 15 minutes même avec le bon mot de passe', { skip }, async () => {
  await signup();
  const unknown = await call('POST', '/auth/login', { body: { login: 'inconnu', password: 'peu-importe' } });
  const wrong = await call('POST', '/auth/login', { body: { login: 'marcheur', password: 'mauvais-mdp' } });
  assert.equal(unknown.status, 401);
  assert.deepEqual(unknown.body, wrong.body, 'même réponse pour un pseudo inconnu et un mauvais mot de passe');

  for (let i = 0; i < 4; i += 1) {
    assert.equal((await call('POST', '/auth/login', { body: { login: 'marcheur', password: 'mauvais-mdp' } })).status, 401);
  }
  const blocked = await call('POST', '/auth/login', { body: { login: 'marcheur', password: 'sentier-des-cretes' } });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'ACCOUNT_LOCKED');
  assert.ok(Number(blocked.headers.get('retry-after')) > 14 * 60);

  // 15 minutes plus tard (simulé), la connexion repasse.
  await User.updateOne({ loginLower: 'marcheur' }, { $set: { lockedUntil: new Date(Date.now() - 1000) } });
  assert.equal((await call('POST', '/auth/login', { body: { login: 'marcheur', password: 'sentier-des-cretes' } })).status, 200);
});

test('jeton : prolongé à chaque appel, refusé une fois expiré', { skip }, async () => {
  const { body } = await signup();
  const record = { tokenHash: hashToken(body.token) };

  // Échéance rapprochée artificiellement, puis un appel la repousse à TOKEN_TTL_DAYS.
  await AuthToken.updateOne(record, { $set: { expiresAt: new Date(Date.now() + 60_000) } });
  assert.equal((await call('GET', '/auth/me', { token: body.token })).status, 200);
  const extended = await AuthToken.findOne(record);
  assert.ok(extended.expiresAt > new Date(Date.now() + (TTL_DAYS - 1) * 24 * 3600 * 1000));

  await AuthToken.updateOne(record, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  const expired = await call('GET', '/auth/me', { token: body.token });
  assert.equal(expired.status, 401);
  assert.equal(expired.body.error.code, 'UNAUTHENTICATED');
});

test('jeton stocké haché, jamais en clair', { skip }, async () => {
  const { body } = await signup();
  const stored = await AuthToken.findOne({});
  assert.notEqual(stored.tokenHash, body.token);
  assert.equal(stored.tokenHash, hashToken(body.token));
});

test('accès : tout est refusé sans jeton sauf les API publiques', { skip }, async () => {
  assert.equal((await call('GET', '/auth/me')).status, 401);
  assert.equal((await call('POST', '/auth/logout')).status, 401);
  assert.equal((await call('GET', '/une-route-quelconque')).status, 401);
  assert.equal((await call('GET', '/admin/ping')).status, 401);
  assert.equal((await call('GET', '/auth/me', { token: 'x'.repeat(43) })).status, 401);
  assert.equal((await call('GET', '/health')).status, 200);
});

test('route d\'administration : refusée à un utilisateur, permise à l\'admin', { skip }, async () => {
  const user = await signup();
  const refused = await call('GET', '/admin/ping', { token: user.body.token });
  assert.equal(refused.status, 403);
  assert.equal(refused.body.error.code, 'FORBIDDEN');

  const admin = await call('POST', '/auth/login', { body: ADMIN });
  assert.equal(admin.status, 200);
  assert.equal(admin.body.user.role, 'admin');
  assert.equal((await call('GET', '/admin/ping', { token: admin.body.token })).status, 200);
});

test('mot de passe oublié : par pseudo, adresse vérifiée seulement, lien 1 h à usage unique', { skip }, async () => {
  const created = await signup({ lang: 'fr' });
  await flush();
  const verifyToken = tokenFromLastEmail('verify-email');
  mailer.sent.length = 0;

  // Adresse pas encore vérifiée : même réponse, mais aucun e-mail.
  const notVerified = await call('POST', '/auth/forgot-password', { body: { login: 'marcheur' } });
  assert.equal(notVerified.status, 202);
  const unknown = await call('POST', '/auth/forgot-password', { body: { login: 'inconnu' } });
  assert.deepEqual(unknown.body, notVerified.body, 'réponse identique pour un pseudo inconnu');
  await flush();
  assert.equal(mailer.sent.length, 0);

  await call('POST', `/auth/verify-email/${verifyToken}`);
  assert.equal((await call('POST', '/auth/forgot-password', { body: { login: 'marcheur' } })).status, 202);
  await flush();
  assert.equal(mailer.sent.length, 1);
  assert.match(mailer.sent[0].subject, /réinitialisation/);
  const resetToken = tokenFromLastEmail('reset-password');
  const link = await EmailToken.findOne({ tokenHash: hashToken(resetToken) });
  const validityMinutes = (link.expiresAt - link.createdAt) / 60000;
  assert.ok(Math.abs(validityMinutes - 60) < 1, 'lien valable 1 heure');

  assert.equal((await call('POST', `/auth/reset-password/${resetToken}`, { body: { password: 'court' } })).body.error.code, 'INVALID_PASSWORD');
  assert.equal((await call('POST', `/auth/reset-password/${resetToken}`, { body: { password: 'nouveau-mdp-123' } })).status, 200);
  assert.equal((await call('POST', `/auth/reset-password/${resetToken}`, { body: { password: 'encore-un-autre' } })).body.error.code, 'INVALID_LINK');

  // Les connexions existantes sont révoquées ; le nouveau mot de passe marche.
  assert.equal((await call('GET', '/auth/me', { token: created.body.token })).status, 401);
  assert.equal((await call('POST', '/auth/login', { body: { login: 'marcheur', password: 'sentier-des-cretes' } })).status, 401);
  assert.equal((await call('POST', '/auth/login', { body: { login: 'marcheur', password: 'nouveau-mdp-123' } })).status, 200);
});

test('lien de réinitialisation expiré refusé', { skip }, async () => {
  await signup();
  await flush();
  await call('POST', `/auth/verify-email/${tokenFromLastEmail('verify-email')}`);
  await call('POST', '/auth/forgot-password', { body: { login: 'marcheur' } });
  await flush();
  const resetToken = tokenFromLastEmail('reset-password');
  await EmailToken.updateOne({ tokenHash: hashToken(resetToken) }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await call('POST', `/auth/reset-password/${resetToken}`, { body: { password: 'nouveau-mdp-123' } })).body.error.code, 'INVALID_LINK');
});

test('renvoi du lien de vérification : connecté, limité à un par minute', { skip }, async () => {
  const { body } = await signup();
  await flush();
  const again = await call('POST', '/auth/resend-verification', { token: body.token, body: {} });
  assert.equal(again.body.error.code, 'EMAIL_RECENTLY_SENT');
  await EmailToken.collection.updateMany({}, { $set: { createdAt: new Date(Date.now() - 120_000) } });
  assert.equal((await call('POST', '/auth/resend-verification', { token: body.token, body: {} })).status, 202);
  await flush();
  assert.equal(mailer.sent.length, 2);
});

test('les logs ne contiennent ni mot de passe ni jeton, et sont rattachés à l\'utilisateur', { skip }, async () => {
  const created = await signup();
  await flush();
  const verifyToken = tokenFromLastEmail('verify-email');
  await call('POST', `/auth/verify-email/${verifyToken}`);
  await call('POST', '/auth/login', { body: { login: 'marcheur', password: 'mauvais-mdp' } });
  await call('GET', '/auth/me', { token: created.body.token });
  await call('POST', '/auth/login', { body: ADMIN });
  await flush();

  const dump = JSON.stringify(logs);
  for (const secret of ['sentier-des-cretes', 'mauvais-mdp', ADMIN.password, created.body.token, verifyToken]) {
    assert.ok(!dump.includes(secret), 'secret trouvé dans les logs');
  }
  assert.ok(logs.some((l) => l.url === '/api/auth/verify-email/***'), 'jeton masqué dans l\'URL');

  const userId = created.body.user.id;
  const meCall = logs.find((l) => l.type === 'request' && l.url === '/api/auth/me');
  assert.equal(String(meCall.userId), userId);
  const signupActivity = logs.find((l) => l.action === 'user.signup');
  assert.equal(String(signupActivity.userId), userId);
});

test('administrateur synchronisé avec le .env au démarrage', { skip }, async () => {
  assert.equal(await ensureAdmin(ADMIN), 'unchanged');

  // Nouveau mot de passe : connexions de l'admin révoquées.
  const session = await call('POST', '/auth/login', { body: ADMIN });
  assert.equal(await ensureAdmin({ ...ADMIN, password: 'autre-mot-de-passe' }), 'updated');
  assert.equal((await call('GET', '/auth/me', { token: session.body.token })).status, 401);

  // Nouveau pseudo : le même compte est renommé (un seul admin).
  assert.equal(await ensureAdmin({ login: 'patron', password: 'autre-mot-de-passe' }), 'updated');
  assert.equal(await User.countDocuments({ role: 'admin' }), 1);
  assert.equal((await User.findOne({ role: 'admin' })).login, 'patron');

  // Pseudo déjà pris par un utilisateur : refus (le serveur ne démarre pas).
  await signup();
  await assert.rejects(ensureAdmin({ login: 'marcheur', password: 'x'.repeat(8) }), AdminLoginConflictError);
});
