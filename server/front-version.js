// Version du front gardée sur l'appareil (lot C1-1, plan C1, Q10) : liste des fichiers de
// l'application avec l'empreinte de chacun, et une version qui change dès qu'un seul change.
// Le serveur les ajoute en tête de public/sw.js : le navigateur voit alors un service worker
// différent et télécharge la nouvelle version en entier. Aucune étape de build.

import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

// Fichiers des bibliothèques dont index.html a besoin (vérifié par test/offline.test.js).
export const VENDOR_FILES = Object.freeze({
  leaflet: ['leaflet.css', 'leaflet.js', 'images/layers.png', 'images/layers-2x.png', 'images/marker-icon.png', 'images/marker-icon-2x.png', 'images/marker-shadow.png'],
  'leaflet-editable': ['Leaflet.Editable.js'],
  'chart.js': ['chart.umd.min.js'],
  'protomaps-leaflet': ['protomaps-leaflet.js'],
});

// Hors de la version : le service worker lui-même.
const EXCLUDED = new Set(['sw.js']);
// Captures de la landing page, jamais montrée sans réseau : inutile de les télécharger à chaque version.
const EXCLUDED_DIRS = new Set(['landing']);

async function listPublic(dir, prefix = '') {
  const files = [];
  for (const entry of await readdir(path.join(dir, prefix), { withFileTypes: true })) {
    const name = `${prefix}${entry.name}`;
    // Fichiers cachés : jamais servis par express.static.
    if (entry.name.startsWith('.') || EXCLUDED.has(name)) continue;
    if (entry.isDirectory() && EXCLUDED_DIRS.has(name)) continue;
    if (entry.isDirectory()) files.push(...await listPublic(dir, `${name}/`));
    else files.push(name);
  }
  return files;
}

// → { version, files: [[adresse, 'sha256-…'], …] }
export async function readFrontVersion({ publicDir, vendor }) {
  const sources = (await listPublic(publicDir)).map((name) => [name === 'index.html' ? '/' : `/${name}`, path.join(publicDir, name)]);
  for (const [name, names] of Object.entries(VENDOR_FILES)) {
    for (const file of names) sources.push([`/vendor/${name}/${file}`, path.join(vendor[name], file)]);
  }
  sources.sort(([a], [b]) => (a < b ? -1 : 1));
  const files = await Promise.all(sources.map(async ([url, file]) => [
    url,
    `sha256-${createHash('sha256').update(await readFile(file)).digest('base64')}`,
  ]));
  const worker = await readFile(path.join(publicDir, 'sw.js'), 'utf8');
  const version = createHash('sha256').update(JSON.stringify(files)).update(worker).digest('hex').slice(0, 16);
  return { version, files, worker };
}

// GET /sw.js. Recalculé au plus une fois par seconde : en développement, un fichier modifié change
// la version sans redémarrer le serveur.
export function serviceWorkerHandler({ publicDir, vendor, maxAgeMs = 1000 }) {
  let cached = null;
  let readAt = 0;
  return async (req, res) => {
    if (!cached || Date.now() - readAt >= maxAgeMs) {
      readAt = Date.now();
      cached = readFrontVersion({ publicDir, vendor });
      cached.catch(() => { cached = null; });
    }
    const { version, files, worker } = await cached;
    res.type('text/javascript').set('Cache-Control', 'no-cache');
    res.send(`self.TRACEO_VERSION = ${JSON.stringify(version)};\nself.TRACEO_FILES = ${JSON.stringify(files)};\n${worker}`);
  };
}
