import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';

// Démarre l'application sur un port libre, avec une base simulée.
let databaseUp = true;
const serverErrors = [];
let server;
let baseUrl;

before(async () => {
  const app = createApp({
    isDatabaseConnected: () => databaseUp,
    onError: (err) => serverErrors.push(err),
  });
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

test('GET /api/health répond 200 quand la base est connectée', async () => {
  databaseUp = true;
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);
  assert.deepEqual(await response.json(), { status: 'ok', database: 'connected' });
});

test('GET /api/health répond 503 quand la base est déconnectée', async () => {
  databaseUp = false;
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: 'degraded', database: 'disconnected' });
  databaseUp = true;
});

test('une route d\'API inconnue renvoie une erreur JSON 404', async () => {
  const response = await fetch(`${baseUrl}/api/inexistante`);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: { code: 'NOT_FOUND', message: 'Ressource introuvable' } });
});

test('un corps JSON invalide renvoie une erreur 400 propre', async () => {
  const response = await fetch(`${baseUrl}/api/health`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{ pas du json',
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, 'INVALID_JSON');
  assert.equal(serverErrors.length, 0, 'une erreur client n\'est pas une erreur serveur');
});

test('l\'en-tête X-Powered-By n\'est pas envoyé', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.headers.get('x-powered-by'), null);
});

test('le front est servi tel quel', async () => {
  const page = await fetch(`${baseUrl}/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<html lang="fr">/);

  const script = await fetch(`${baseUrl}/js/i18n.js`);
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type'), /javascript/);
});

test('toutes les icônes citées par index.html sont servies', async () => {
  const html = await (await fetch(`${baseUrl}/`)).text();
  const hrefs = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)" href="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(hrefs.length >= 6);
  // Les emplacements que navigateurs et iOS demandent par défaut, sans lire le HTML.
  for (const href of [...hrefs, '/favicon.ico', '/apple-touch-icon.png']) {
    const response = await fetch(`${baseUrl}${href}`);
    assert.equal(response.status, 200, href);
    assert.match(response.headers.get('content-type'), /^image\//, href);
  }
});
