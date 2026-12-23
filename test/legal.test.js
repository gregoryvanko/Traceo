import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../server/app.js';
import { isPublicRoute } from '../server/middleware/auth.js';
import { formatDelay } from '../public/js/delay.js';
import { CGU_VERSION, PRIVACY_VERSION } from '../server/legal.js';

// Lot 13 : PWA installable (manifeste, service worker) et textes juridiques.
let server;
let baseUrl;

before(async () => {
  const app = createApp({ isDatabaseConnected: () => true, contactEmail: 'contact@example.com', loadSettings: async () => ({ placeDelayHours: 24 }) });
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

test('GET /api/legal donne les versions en vigueur et le contact de l\'éditeur', async () => {
  const response = await fetch(`${baseUrl}/api/legal`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    terms: { version: CGU_VERSION },
    privacy: { version: PRIVACY_VERSION },
    placeDelayHours: 24,
    contactEmail: 'contact@example.com',
  });
});

test('GET /api/legal est une API publique (sans jeton)', () => {
  assert.equal(isPublicRoute('GET', '/legal'), true);
  assert.equal(isPublicRoute('POST', '/legal'), false);
});

test('les versions des textes juridiques sont des dates AAAA-MM-JJ', () => {
  for (const version of [CGU_VERSION, PRIVACY_VERSION]) assert.match(version, /^\d{4}-\d{2}-\d{2}$/);
});

test('le manifeste est servi en JSON et décrit une application installable', async () => {
  const response = await fetch(`${baseUrl}/manifest.webmanifest`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/manifest\+json/);
  const manifest = await response.json();
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.name && manifest.short_name);
  for (const size of ['192x192', '512x512']) {
    const icon = manifest.icons.find((i) => i.sizes === size && i.type === 'image/png');
    assert.ok(icon, size);
    const file = await fetch(`${baseUrl}${icon.src}`);
    assert.equal(file.status, 200, icon.src);
  }
});

test('le service worker est servi et n\'intercepte aucune requête', async () => {
  const response = await fetch(`${baseUrl}/sw.js`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /javascript/);
  const source = await response.text();
  assert.doesNotMatch(source, /addEventListener\(\s*['"]fetch['"]/);
});

test('les pages juridiques existent en français et en anglais', async () => {
  for (const doc of ['terms', 'privacy']) {
    for (const lang of ['fr', 'en']) {
      const response = await fetch(`${baseUrl}/legal/${doc}.${lang}.html`);
      assert.equal(response.status, 200, `${doc}.${lang}`);
      const html = await response.text();
      assert.match(html, new RegExp(`<html lang="${lang}">`));
      assert.match(html, new RegExp(`data-doc="${doc}"`));
      assert.match(html, /data-legal="contact"/, `${doc}.${lang} : contact`);
      const numbers = [...html.matchAll(/<h2>(\d+)\. /g)].map((m) => Number(m[1]));
      assert.deepEqual(numbers, numbers.map((_, i) => i + 1), `${doc}.${lang} : sections numérotées dans l'ordre`);
    }
  }
});

test('les deux langues d\'un texte ont les mêmes sections et le même nombre de points', () => {
  const read = (name) => readFileSync(new URL(`../public/legal/${name}.html`, import.meta.url), 'utf8');
  for (const doc of ['terms', 'privacy']) {
    for (const tag of [/<h2>/g, /<li>/g, /<p>/g]) {
      assert.equal(read(`${doc}.fr`).match(tag).length, read(`${doc}.en`).match(tag).length, `${doc} ${tag}`);
    }
  }
});

test('index.html déclare le manifeste et relie les textes juridiques', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /<link rel="manifest" href="\/manifest.webmanifest">/);
  for (const doc of ['terms', 'privacy']) assert.match(html, new RegExp(`data-legal-link="${doc}"`));
});

test('délai en toutes lettres, et repris par les textes juridiques (ADM-16)', () => {
  assert.equal(formatDelay(1, 'fr').replace(/\s/g, ' '), '1 heure');
  assert.equal(formatDelay(24, 'fr').replace(/\s/g, ' '), '24 heures');
  assert.equal(formatDelay(36, 'en'), '36 hours');
  assert.equal(formatDelay(168, 'en'), '7 days');
  for (const name of ['terms.fr', 'terms.en', 'privacy.fr', 'privacy.en']) {
    const html = readFileSync(new URL(`../public/legal/${name}.html`, import.meta.url), 'utf8');
    assert.match(html, /data-legal="delay"/, name);
  }
});
