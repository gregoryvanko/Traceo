import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HELP, HELP_IDS, helpKeys } from '../public/js/help-content.js';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const I18N_DIR = new URL('../public/i18n/', import.meta.url);
const HTML = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

function load(lang) {
  return JSON.parse(readFileSync(new URL(`${lang}.json`, I18N_DIR), 'utf8'));
}

test('les fichiers de langue disponibles sont exactement fr et en', () => {
  assert.deepEqual(readdirSync(I18N_DIR).sort(), ['en.json', 'fr.json']);
});

test('fr et en ont exactement les mêmes clés', () => {
  assert.deepEqual(Object.keys(load('en')).sort(), Object.keys(load('fr')).sort());
});

test('aucun texte traduit n\'est vide', () => {
  for (const lang of ['fr', 'en']) {
    for (const [key, value] of Object.entries(load(lang))) {
      assert.ok(typeof value === 'string' && value.trim() !== '', `${lang}:${key}`);
    }
  }
});

test('chaque clé utilisée dans index.html existe en français', () => {
  const fr = load('fr');
  const keys = [
    ...[...HTML.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]),
    ...[...HTML.matchAll(/data-i18n-attr="([^"]+)"/g)].flatMap((m) => m[1].split(';').map((p) => p.split(':')[1].trim())),
  ];
  // Titre de la section ouverte dans l'administration (admin.js).
  keys.push(...[...HTML.matchAll(/data-admin-tab="([^"]+)"/g)].map((m) => `admin.tab.${m[1]}`));
  assert.ok(keys.length > 0);
  for (const key of keys) assert.ok(key in fr, key);
});

test('les captures de la landing page existent dans chaque langue', () => {
  for (const lang of ['fr', 'en']) {
    const shots = Object.entries(load(lang)).filter(([key]) => /^landing\.shot\..+\.src$/.test(key));
    assert.ok(shots.length > 0);
    for (const [key, src] of shots) {
      assert.match(src, new RegExp(`\\.${lang}\\.webp$`), key);
      assert.ok(existsSync(new URL(`../public${src}`, import.meta.url)), src);
    }
  }
});

test('aides : chaque texte existe, chaque bouton cité est dans index.html, aucun texte orphelin', () => {
  const fr = load('fr');
  const keys = HELP_IDS.flatMap(helpKeys);
  for (const key of keys) assert.ok(key in fr, key);
  const orphans = Object.keys(fr).filter((key) => /^help\.(map|hike|place)\./.test(key) && !keys.includes(key));
  assert.deepEqual(orphans, []);
  for (const { sections } of Object.values(HELP)) {
    for (const row of sections.flatMap((s) => s.rows)) {
      const id = /^#([\w-]+)/.exec(row.icon ?? '')?.[1];
      if (id) assert.ok(HTML.includes(`id="${id}"`), id);
    }
  }
});
