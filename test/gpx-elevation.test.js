// Altitudes BRouter d'une trace GPX importée sans altitude (18/12/2026) : géométrie inchangée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addElevations, ELEVATION_MAX_SNAP_M } from '../server/services/gpx-elevation.js';
import { RoutingError } from '../server/services/routing.js';

// Ligne vers l'est, un point tous les ~14 m (0.0002° de longitude à 50° N).
const line = (n) => Array.from({ length: n }, (_, i) => [6 + i * 0.0002, 50]);
const segs = (pts) => [{ mode: 'free', status: 'computed', coordinates: pts.map((p) => [...p]) }];
// BRouter simulé : accroche le point sur place, altitude = 100 + index du point.
const flat = async (from) => [[from.lon, from.lat, 100 + Math.round((from.lon - 6) / 0.0002)], [from.lon, from.lat + 0.0002, 0]];

test('trace sans altitude : altitudes BRouter tous les ~20 m, géométrie inchangée', async () => {
  const s = segs(line(30));
  const before = s[0].coordinates.map((c) => [c[0], c[1]]);
  const calls = [];
  const n = await addElevations(s, async (from, to) => { calls.push(from); return flat(from, to); });
  assert.equal(n, calls.length);
  assert.ok(calls.length >= 14 && calls.length <= 16, `${calls.length} appels`);
  assert.deepEqual(s[0].coordinates.map((c) => [c[0], c[1]]), before);
  assert.equal(s[0].coordinates[0][2], 100);
  assert.equal(s[0].coordinates.at(-1)[2], 129);
});

test('altitudes du fichier gardées : aucun appel', async () => {
  const s = segs(line(5).map((p) => [...p, 400]));
  let calls = 0;
  assert.equal(await addElevations(s, async () => { calls += 1; return []; }), 0);
  assert.equal(calls, 0);
});

test('point hors sentier (accroche lointaine) ignoré ; BRouter muet : rien, journalisé', async () => {
  const far = async (from) => [[from.lon, from.lat + (ELEVATION_MAX_SNAP_M + 10) / 111195, 500], [from.lon, from.lat + 0.001, 500]];
  const s = segs(line(10));
  assert.equal(await addElevations(s, far), 0);
  let logged = null;
  const s2 = segs(line(10));
  assert.equal(await addElevations(s2, async () => { throw new RoutingError('unavailable', 'réseau'); }, { onUnavailable: (e) => { logged = e; } }), 0);
  assert.ok(logged);
  assert.ok(s2[0].coordinates.every((c) => c.length === 2));
});

test('points partagés entre deux segments : altitude posée des deux côtés', async () => {
  const pts = line(10);
  const s = [{ coordinates: pts.slice(0, 5).map((p) => [...p]) }, { coordinates: pts.slice(4).map((p) => [...p]) }];
  await addElevations(s, flat);
  assert.equal(s[0].coordinates[0][2], 100);
  assert.equal(s[1].coordinates.at(-1)[2], 109);
});
