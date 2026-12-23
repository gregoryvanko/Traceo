import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mapRouter } from '../server/routes/map.js';
import { isPublicRoute, isVisitorRoute } from '../server/middleware/auth.js';
import { createVectorSource } from '../public/js/vector-source.js';
import { nameFields, peakLabel } from '../public/js/vector-style.js';

// Lot C1-2 : fond vectoriel. Adresse de la source donnée par l'API, tuiles lues sans le serveur.
test('GET /api/map donne la source du fond vectoriel', async () => {
  const app = express().use('/map', mapRouter({ vectorTilesUrl: 'https://tuiles.test/planet' }));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/map`);
    assert.deepEqual(await response.json(), { vector: { url: 'https://tuiles.test/planet' } });
  } finally {
    server.close();
  }
});

test('GET /api/map est réservée aux connectés (C-09)', () => {
  assert.equal(isPublicRoute('GET', '/map'), false);
  assert.equal(isVisitorRoute('GET', '/map'), false);
});

const TILES = { tiles: ['https://tuiles.test/2026/{z}/{x}/{y}.pbf'] };

function source(handler) {
  const calls = [];
  let errors = 0;
  let backs = 0;
  const created = createVectorSource({
    getSourceUrl: async () => 'https://tuiles.test/planet',
    onError: () => { errors += 1; },
    onBack: () => { backs += 1; },
    fetchImpl: async (url) => { calls.push(url); return handler(url); },
  });
  return { created, calls, errors: () => errors, backs: () => backs };
}

test('l\'adresse des tuiles est lue une seule fois dans la description de la source', async () => {
  const { created, calls, errors } = source((url) => (url.endsWith('/planet') ? Response.json(TILES) : new Response('abc')));
  const [tile] = await Promise.all([created.getZxy(14, 1, 2), created.getZxy(14, 3, 4)]);
  assert.equal(tile.data.byteLength, 3);
  assert.deepEqual(calls.toSorted(), ['https://tuiles.test/2026/14/1/2.pbf', 'https://tuiles.test/2026/14/3/4.pbf', 'https://tuiles.test/planet']);
  assert.equal(errors(), 0);
});

test('source en panne : dite une seule fois, puis réessayée', async () => {
  let up = false;
  const { created, errors, backs } = source((url) => {
    if (!up) return new Response('', { status: 503 });
    return url.endsWith('/planet') ? Response.json(TILES) : new Response('abc');
  });
  await Promise.all([1, 2].map((x) => assert.rejects(created.getZxy(14, x, 0))));
  assert.equal(errors(), 1);
  assert.equal(created.failed, true);
  up = true;
  assert.ok(await created.getZxy(14, 1, 0));
  assert.ok(await created.getZxy(14, 2, 0));
  assert.equal(created.failed, false);
  assert.equal(backs(), 1);
});

test('tuile absente : vide ; tuile abandonnée ou description illisible : pas de confusion', async () => {
  const missing = source((url) => (url.endsWith('/planet') ? Response.json(TILES) : new Response('', { status: 404 })));
  assert.equal(await missing.created.getZxy(1, 0, 0), undefined);
  assert.equal(missing.errors(), 0);
  const aborted = source((url) => {
    if (url.endsWith('/planet')) return Response.json(TILES);
    throw new DOMException('zoom', 'AbortError');
  });
  await assert.rejects(aborted.created.getZxy(1, 0, 0));
  assert.equal(aborted.errors(), 0);
  const unreadable = source(() => Response.json({ tiles: ['https://tuiles.test/fixe.pbf'] }));
  await assert.rejects(unreadable.created.getZxy(1, 0, 0));
  assert.equal(unreadable.errors(), 1);
});

test('noms dans la langue de l\'interface, sommets avec leur altitude', () => {
  assert.deepEqual(nameFields('en'), ['name:en', 'name:latin', 'name']);
  assert.equal(peakLabel({ name: 'Mont Blanc', ele: 4807.8 }, 'fr'), 'Mont Blanc 4808\u00a0m');
  assert.equal(peakLabel({ name: 'Signal', 'name:fr': 'Signal de Botrange', ele: '694' }, 'fr'), 'Signal de Botrange 694\u00a0m');
  assert.equal(peakLabel({ name: 'Sans altitude' }, 'fr'), 'Sans altitude');
});
