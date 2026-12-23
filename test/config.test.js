import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildConfig, ConfigError, SECRET_VARIABLES } from '../server/config.js';

const VALID_ENV = {
  APP_URL: 'http://localhost:3000/',
  MONGODB_URI: 'mongodb://localhost:27017/traceo',
  ADMIN_LOGIN: 'admin',
  SMTP_HOST: 'localhost',
  MAIL_FROM: 'Traceo <traceo@example.com>',
  ADMIN_PASSWORD: 'motdepasse-solide',
  ORS_API_KEY: 'cle-ors',
  BROUTER_URL: 'http://localhost:17777/',
};

function problemsOf(env) {
  try {
    buildConfig(env);
  } catch (err) {
    assert.ok(err instanceof ConfigError);
    return err.problems;
  }
  assert.fail('une ConfigError était attendue');
}

test('une configuration minimale valide applique les valeurs par défaut', () => {
  const config = buildConfig(VALID_ENV);
  assert.equal(config.port, 3000);
  assert.equal(config.appUrl, 'http://localhost:3000'); // « / » final retiré
  assert.equal(config.tokenTtlDays, 30);
  assert.equal(config.logRetentionDays, 90);
  assert.equal(config.maxPhotos, 3);
  assert.equal(config.smtp.port, 587);
  assert.equal(config.orsApiKey, 'cle-ors');
  assert.equal(config.brouterUrl, 'http://localhost:17777'); // « / » final retiré
  assert.deepEqual(config.trustProxy, ['loopback', 'linklocal', 'uniquelocal']);
});

test('TRUST_PROXY accepte booléen, nombre de proxys ou liste d\'adresses, et refuse le reste', () => {
  assert.equal(buildConfig({ ...VALID_ENV, TRUST_PROXY: 'false' }).trustProxy, false);
  assert.equal(buildConfig({ ...VALID_ENV, TRUST_PROXY: '1' }).trustProxy, 1);
  assert.deepEqual(buildConfig({ ...VALID_ENV, TRUST_PROXY: '10.0.0.0/8, loopback' }).trustProxy, ['10.0.0.0/8', 'loopback']);
  assert.ok(problemsOf({ ...VALID_ENV, TRUST_PROXY: 'n importe quoi' }).some((p) => p.startsWith('TRUST_PROXY')));
});

test('les valeurs fournies sont converties dans le bon type', () => {
  const config = buildConfig({ ...VALID_ENV, PORT: '8080', TOKEN_TTL_DAYS: '7', MAX_PHOTOS: '5' });
  assert.equal(config.port, 8080);
  assert.equal(config.tokenTtlDays, 7);
  assert.equal(config.maxPhotos, 5);
});

test('refuse de démarrer si une variable obligatoire manque, et les liste toutes', () => {
  const problems = problemsOf({});
  for (const name of ['APP_URL', 'MONGODB_URI', 'ADMIN_LOGIN', 'ADMIN_PASSWORD', 'SMTP_HOST', 'MAIL_FROM', 'ORS_API_KEY', 'BROUTER_URL']) {
    assert.ok(problems.some((p) => p.startsWith(name)), `${name} devrait être signalée`);
  }
});

test('une variable vide ou faite d\'espaces compte comme absente', () => {
  const problems = problemsOf({ ...VALID_ENV, MONGODB_URI: '   ' });
  assert.deepEqual(problems, ['MONGODB_URI est obligatoire']);
});

test('refuse les valeurs mal formées', () => {
  const problems = problemsOf({
    ...VALID_ENV,
    PORT: '70000',
    APP_URL: 'pas-une-url',
    MONGODB_URI: 'postgres://x',
    TOKEN_TTL_DAYS: '0',
    LOG_RETENTION_DAYS: 'quatre-vingt-dix',
    BROUTER_URL: 'ftp://brouter',
  });
  assert.equal(problems.length, 6);
});

test('applique les règles de pseudo et de mot de passe à l\'administrateur', () => {
  assert.equal(problemsOf({ ...VALID_ENV, ADMIN_LOGIN: 'ab' }).length, 1);
  assert.equal(problemsOf({ ...VALID_ENV, ADMIN_LOGIN: 'a'.repeat(31) }).length, 1);
  assert.equal(problemsOf({ ...VALID_ENV, ADMIN_LOGIN: 'admin traceo' }).length, 1, 'espace refusé');
  assert.equal(problemsOf({ ...VALID_ENV, ADMIN_PASSWORD: 'court' }).length, 1);
});

test('les messages d\'erreur ne contiennent jamais la valeur des variables', () => {
  const secretUri = 'postgres://utilisateur:SECRET-123@hote/base';
  const secretPassword = 'SECRET';
  const err = (() => {
    try {
      buildConfig({ ...VALID_ENV, MONGODB_URI: secretUri, ADMIN_PASSWORD: secretPassword });
    } catch (e) {
      return e;
    }
  })();
  assert.ok(err instanceof ConfigError);
  assert.ok(!err.message.includes('SECRET'));
});

test('les variables secrètes sont identifiées pour le masquage', () => {
  for (const name of ['MONGODB_URI', 'ADMIN_PASSWORD', 'ORS_API_KEY', 'SMTP_PASSWORD']) {
    assert.ok(SECRET_VARIABLES.includes(name), name);
  }
});

test('GEOCODING_ENDPOINT vaut search par défaut, accepte autocomplete et refuse le reste', () => {
  assert.equal(buildConfig(VALID_ENV).geocodingEndpoint, 'search');
  assert.equal(buildConfig({ ...VALID_ENV, GEOCODING_ENDPOINT: 'autocomplete' }).geocodingEndpoint, 'autocomplete');
  assert.deepEqual(problemsOf({ ...VALID_ENV, GEOCODING_ENDPOINT: 'reverse' }), ['GEOCODING_ENDPOINT doit valoir search ou autocomplete']);
});

test('CONTACT_EMAIL est facultative : à défaut, l\'adresse de MAIL_FROM (lot 13)', () => {
  assert.equal(buildConfig(VALID_ENV).contactEmail, 'traceo@example.com');
  assert.equal(buildConfig({ ...VALID_ENV, MAIL_FROM: 'envoi@example.org' }).contactEmail, 'envoi@example.org');
  assert.equal(buildConfig({ ...VALID_ENV, MAIL_FROM: 'Traceo' }).contactEmail, null);
  assert.equal(buildConfig({ ...VALID_ENV, CONTACT_EMAIL: 'contact@example.com' }).contactEmail, 'contact@example.com');
  assert.deepEqual(problemsOf({ ...VALID_ENV, CONTACT_EMAIL: 'pas-une-adresse' }), ['CONTACT_EMAIL doit être une adresse e-mail (nom@domaine)']);
});

test('VECTOR_TILES_URL vaut OpenFreeMap par défaut et peut être changée (lot C1-2)', () => {
  assert.equal(buildConfig(VALID_ENV).vectorTilesUrl, 'https://tiles.openfreemap.org/planet');
  assert.equal(buildConfig({ ...VALID_ENV, VECTOR_TILES_URL: 'https://tuiles.example.com/monde/' }).vectorTilesUrl, 'https://tuiles.example.com/monde');
  assert.equal(problemsOf({ ...VALID_ENV, VECTOR_TILES_URL: 'tuiles' }).length, 1);
});
