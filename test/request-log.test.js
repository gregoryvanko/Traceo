// Journalisation des appels de bout en bout, avec un journal en mémoire (sans MongoDB).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { createLogger } from '../server/logging/logger.js';
import { MASK } from '../server/logging/mask.js';

const entries = [];
let failHealth = false;
let server;
let baseUrl;

// Attend que l'entrée de l'appel soit écrite (elle l'est à la fin de la réponse).
async function waitFor(predicate) {
  for (let i = 0; i < 50; i += 1) {
    const found = entries.find(predicate);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail('entrée de log attendue non trouvée');
}

before(async () => {
  const logger = createLogger({
    store: { insert: async (e) => { entries.push(e); } },
    secretValues: ['AdminPass-tres-secret'],
  });
  const app = createApp({
    isDatabaseConnected: () => {
      if (failHealth) throw new Error('panne simulée avec AdminPass-tres-secret');
      return true;
    },
    logger,
  });
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

test('un appel d\'API produit un log', async () => {
  await fetch(`${baseUrl}/api/randonnees?page=1`);
  const entry = await waitFor((e) => e.type === 'request' && e.url === '/api/randonnees?page=1');
  assert.equal(entry.method, 'GET');
  assert.equal(entry.status, 404);
  assert.equal(typeof entry.durationMs, 'number');
  assert.equal(entry.userId, null);
  assert.ok(entry.requestId);
  assert.match(entry.ip, /127\.0\.0\.1/);
  assert.equal(typeof entry.userAgent, 'string');
});

test('un corps de requête contenant password n\'est pas enregistré', async () => {
  await fetch(`${baseUrl}/api/connexion?token=jeton-en-clair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer jeton-en-clair' },
    body: JSON.stringify({ login: 'alice', password: 'mot-de-passe-en-clair' }),
  });
  const entry = await waitFor((e) => e.type === 'request' && e.url.startsWith('/api/connexion'));
  assert.equal(entry.status, 404);
  assert.equal(entry.url, `/api/connexion?token=${MASK}`);
  assert.equal('body' in entry, false);
  assert.doesNotMatch(JSON.stringify(entries), /mot-de-passe-en-clair|jeton-en-clair/);
});

test('une erreur serveur est journalisée sans secret, même sur la sonde de santé', async () => {
  failHealth = true;
  const response = await fetch(`${baseUrl}/api/health`);
  failHealth = false;
  assert.equal(response.status, 500);
  const error = await waitFor((e) => e.type === 'error');
  assert.equal(error.method, 'GET');
  assert.equal(error.url, '/api/health');
  assert.equal(error.message, `panne simulée avec ${MASK}`);
  assert.doesNotMatch(JSON.stringify(entries), /AdminPass-tres-secret/);
});

test('ni la sonde de santé ni les fichiers du front ne sont journalisés', async () => {
  await fetch(`${baseUrl}/api/health`);
  await fetch(`${baseUrl}/js/i18n.js`);
  await fetch(`${baseUrl}/api/apres-sonde`);
  // Les entrées sont écrites dans l'ordre des réponses : quand celle-ci est là, les autres le seraient.
  await waitFor((e) => e.type === 'request' && e.url === '/api/apres-sonde');
  const urls = entries.filter((e) => e.type === 'request').map((e) => e.url);
  assert.equal(urls.some((u) => u.startsWith('/api/health') || u.startsWith('/js/')), false);
});

test('derrière un proxy de confiance, l\'IP réelle du client est journalisée', async () => {
  const logs = [];
  const logger = createLogger({ store: { insert: async (e) => { logs.push(e); } } });
  const app = createApp({ isDatabaseConnected: () => true, logger, trustProxy: ['loopback'] });
  const s = await new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  try {
    await fetch(`http://127.0.0.1:${s.address().port}/api/derriere-proxy`, { headers: { 'X-Forwarded-For': '203.0.113.7' } });
    for (let i = 0; i < 50 && logs.length === 0; i += 1) await new Promise((r) => setTimeout(r, 10));
    assert.equal(logs[0].ip, '203.0.113.7');
  } finally {
    await new Promise((resolve) => s.close(resolve));
  }
});

test('sans proxy de confiance, l\'en-tête X-Forwarded-For est ignoré', async () => {
  entries.length = 0;
  await fetch(`${baseUrl}/api/sans-proxy`, { headers: { 'X-Forwarded-For': '203.0.113.7' } });
  const entry = await waitFor((e) => e.type === 'request' && e.url === '/api/sans-proxy');
  assert.match(entry.ip, /127\.0\.0\.1/);
});
