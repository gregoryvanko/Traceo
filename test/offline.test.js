import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { readFrontVersion, VENDOR_FILES } from '../server/front-version.js';
import { createConnection } from '../public/js/connection.js';

// Lot C1-1 : application gardée sur l'appareil (service worker) et état de la connexion.
const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));
let server;
let baseUrl;
let source;
let listed; // [[adresse, empreinte]]

before(async () => {
  const app = createApp({ isDatabaseConnected: () => true });
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  source = await (await fetch(`${baseUrl}/sw.js`)).text();
  listed = JSON.parse(/^self\.TRACEO_FILES = (.*);$/m.exec(source)[1]);
});

after(() => new Promise((resolve) => server.close(resolve)));

test('sw.js : JavaScript, jamais gardé sans vérification, avec sa version', async () => {
  const response = await fetch(`${baseUrl}/sw.js`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /javascript/);
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  assert.match(source, /^self\.TRACEO_VERSION = "[0-9a-f]{16}";$/m);
});

test('chaque fichier annoncé est servi, avec la bonne empreinte', async () => {
  await Promise.all(listed.map(async ([url, integrity]) => {
    const response = await fetch(`${baseUrl}${url}`);
    assert.equal(response.status, 200, url);
    const hash = createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('base64');
    assert.equal(integrity, `sha256-${hash}`, url);
  }));
});

test('tout ce dont l\'application a besoin est gardé ; ni l\'API, ni sw.js, ni la page d\'essai', () => {
  const urls = new Set(listed.map(([url]) => url));
  const html = readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  for (const [, url] of html.matchAll(/<(?:script|link|img)[^>]*\s(?:src|href)="(\/[^"]*)"/g)) assert.ok(urls.has(url), url);
  for (const url of ['/', '/i18n/fr.json', '/i18n/en.json', '/legal/terms.fr.html', '/js/connection.js']) assert.ok(urls.has(url), url);
  // Images demandées par la feuille de style de Leaflet.
  const css = readFileSync(new URL('../node_modules/leaflet/dist/leaflet.css', import.meta.url), 'utf8');
  for (const [, file] of css.matchAll(/url\((images\/[^)]+)\)/g)) assert.ok(urls.has(`/vendor/leaflet/${file}`), file);
  for (const url of urls) assert.doesNotMatch(url, /^\/(api|sw\.js|essai-hors-ligne|index\.html)/);
});

test('la version change dès qu\'un fichier du front ou le service worker change', async () => {
  const publicDir = mkdtempSync(path.join(os.tmpdir(), 'traceo-front-'));
  try {
    cpSync(PUBLIC_DIR, publicDir, { recursive: true });
    const vendor = Object.fromEntries(Object.keys(VENDOR_FILES).map((name) => [
      name, fileURLToPath(new URL(`../node_modules/${name}/${name === 'leaflet-editable' ? 'src' : 'dist'}`, import.meta.url))]));
    const version = async () => (await readFrontVersion({ publicDir, vendor })).version;
    const initial = await version();
    assert.equal(await version(), initial);
    mkdirSync(path.join(publicDir, 'essai-hors-ligne'), { recursive: true });
    writeFileSync(path.join(publicDir, 'essai-hors-ligne', 'essai.js'), '// autre');
    assert.equal(await version(), initial, 'la page d\'essai ne compte pas');
    writeFileSync(path.join(publicDir, 'js', 'delay.js'), '// autre');
    const changed = await version();
    assert.notEqual(changed, initial);
    writeFileSync(path.join(publicDir, 'sw.js'), '// autre');
    assert.notEqual(await version(), changed);
  } finally {
    rmSync(publicDir, { recursive: true, force: true });
  }
});

// Service worker exécuté avec un faux navigateur : ce qu'il intercepte.
test('le service worker ne répond que pour les fichiers de l\'application', () => {
  const handlers = {};
  const self = { addEventListener: (type, fn) => { handlers[type] = fn; }, location: { origin: 'https://traceo.test' } };
  vm.runInNewContext(source, { self, URL, Request, fetch: async () => 'réseau', caches: { match: async (url) => `gardé ${url}` } });
  const ask = (url, method = 'GET') => {
    let answer = null;
    handlers.fetch({ request: { url: new URL(url, 'https://traceo.test').href, method }, respondWith: (p) => { answer = p; } });
    return answer;
  };
  for (const url of ['/api/auth/me', '/api/legal', '/essai-hors-ligne/', '/essai-hors-ligne/essai.js', '/sw.js', '/inconnu', 'https://tile.openstreetmap.org/1/1/1.png']) {
    assert.equal(ask(url), null, url);
  }
  assert.equal(ask('/', 'POST'), null);
  return Promise.all([['/', '/'], ['/?a=1', '/'], ['/index.html', '/'], ['/js/main.js', '/js/main.js']]
    .map(async ([url, kept]) => assert.equal(await ask(url), `gardé ${kept}`)));
});

test('connexion : vérifiée par la sonde, annoncée une seule fois, rétablie seule', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let up = false;
  let browser = true;
  let probes = 0;
  const seen = [];
  const connection = createConnection({ probe: async () => { probes += 1; return up; }, browserOnline: () => browser, intervalMs: 1000 });
  connection.onChange((online) => seen.push(online));
  assert.equal(connection.isOnline(), true);
  await Promise.all([connection.check(), connection.check()]);
  assert.equal(probes, 1, 'demandes simultanées regroupées');
  connection.lost();
  assert.deepEqual(seen, [false]);
  up = true;
  t.mock.timers.tick(1000);
  await connection.check();
  assert.deepEqual(seen, [false, true]);
  probes = 0;
  t.mock.timers.tick(5000);
  assert.equal(probes, 0, 'plus de sonde une fois en ligne');
  browser = false;
  assert.equal(await connection.check(), false);
  assert.equal(probes, 0, 'pas d\'appel quand le navigateur se dit hors ligne');
  connection.answered();
  assert.deepEqual(seen, [false, true, false], 'réponse tardive ignorée');
  browser = true;
  connection.answered();
  assert.deepEqual(seen, [false, true, false, true]);
});
