import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPositionWatch } from '../public/js/position.js';
import { FAR_METERS, placeOnTrack } from '../public/js/track-position.js';
import { buildProfile } from '../public/js/track-stats.js';

// Lot C1-4 : place de la position GPS sur la trace (C-13) et suivi de la position (C-10).

const LAT = 50;
const M = 1 / 111195; // un mètre en degrés de latitude
const E = M / Math.cos((LAT * Math.PI) / 180); // et de longitude
const at = (east, north, accuracy = 5) => ({ lon: 5 + east * E, lat: LAT + north * M, accuracy });
const track = (points, mode = 'routed') => ({ mode, coordinates: points.map(([e, n, ele = 100]) => [5 + e * E, LAT + n * M, ele]) });
const profile = (...segments) => buildProfile(segments).points;
const near = (actual, expected, margin = 3) => assert.ok(Math.abs(actual - expected) <= margin, `${actual} au lieu de ${expected}`);

test('la position est placée entre deux points de la trace, avec son altitude', () => {
  const place = placeOnTrack(profile(track([[0, 0, 100], [1000, 0, 300]])), at(250, 20));
  assert.equal(place.far, false);
  near(place.distance, 250);
  near(place.elevation, 150);
  near(place.offset, 20);
});

test('au-delà de 100 m, la position est loin de la trace', () => {
  const points = profile(track([[0, 0], [1000, 0]]));
  assert.equal(placeOnTrack(points, at(500, FAR_METERS - 2)).far, false);
  assert.deepEqual(placeOnTrack(points, at(500, FAR_METERS + 2)), { far: true });
  assert.deepEqual(placeOnTrack(points, at(-500, 0)), { far: true });
});

test('trace vide ou sans altitude', () => {
  assert.equal(placeOnTrack([], at(0, 0)), null);
  const flat = buildProfile([{ mode: 'free', coordinates: [[5, LAT], [5 + 1000 * E, LAT]] }]).points;
  assert.equal(placeOnTrack(flat, at(100, 0)).elevation, null);
});

test('un saut (transport) ne porte pas la position', () => {
  const points = profile(track([[0, 0], [1000, 0]]), track([[1000, 0], [9000, 0]], 'jump'), track([[9000, 0], [10000, 0]]));
  assert.deepEqual(placeOnTrack(points, at(5000, 0)), { far: true });
  near(placeOnTrack(points, at(9500, 0)).distance, 1500);
});

test('aller-retour : premier passage au départ, puis le plus proche de la dernière place', () => {
  const points = profile(track([[0, 0], [500, 0], [1000, 0], [500, 0], [0, 0]]));
  near(placeOnTrack(points, at(300, 0)).distance, 300);
  near(placeOnTrack(points, at(300, 0), 250).distance, 300);
  near(placeOnTrack(points, at(300, 0), 1650).distance, 1700);
});

test('aller-retour marché en entier : la place avance jusqu\'à l\'arrivée', () => {
  const points = profile(track([[0, 0], [1000, 0], [0, 0]]));
  let last = null;
  for (let walked = 0; walked <= 2000; walked += 15) {
    const east = walked <= 1000 ? walked : 2000 - walked;
    last = placeOnTrack(points, at(east, walked % 2 ? 6 : -6, 12), last).distance;
    near(last, walked, 40);
  }
});

test('boucle : au point de départ, le début puis la fin', () => {
  const points = profile(track([[0, 0], [1000, 0], [1000, 1000], [0, 1000], [0, 0]]));
  near(placeOnTrack(points, at(0, 0)).distance, 0);
  near(placeOnTrack(points, at(0, 0), 3950).distance, 4000);
});

// ---- Suivi de la position ----

function setup({ state = 'granted' } = {}) {
  const calls = { watch: 0, clear: 0, errors: [], changes: 0 };
  let onFix;
  let onFail;
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const watch = createPositionWatch({
    geolocation: {
      watchPosition(ok, fail) { calls.watch += 1; onFix = ok; onFail = fail; return calls.watch; },
      clearWatch() { calls.clear += 1; },
    },
    permissions: { query: async () => ({ state }) },
    doc,
    onChange: () => { calls.changes += 1; },
    onError: (code) => calls.errors.push(code),
  });
  return {
    watch,
    calls,
    fix: (latitude, longitude) => onFix({ coords: { latitude, longitude, accuracy: 8 } }),
    fail: (code) => onFail({ code }),
    show(visible) { doc.visibilityState = visible ? 'visible' : 'hidden'; doc.dispatchEvent(new Event('visibilitychange')); },
  };
}

test('à l\'ouverture, la position ne se demande pas : elle démarre si elle est déjà autorisée', async () => {
  const granted = setup();
  await granted.watch.startIfGranted();
  assert.equal(granted.calls.watch, 1);
  const prompt = setup({ state: 'prompt' });
  await prompt.watch.startIfGranted();
  assert.equal(prompt.calls.watch, 0);
  const left = setup();
  await left.watch.startIfGranted(() => false); // application quittée entre-temps
  assert.equal(left.calls.watch, 0);
});

test('écran éteint : le suivi s\'arrête et reprend seul, l\'ancienne position étant marquée', () => {
  const { watch, calls, fix, show } = setup();
  watch.start();
  fix(50, 5);
  assert.deepEqual(watch.current, { lat: 50, lon: 5, accuracy: 8, stale: false });
  show(false);
  assert.equal(calls.clear, 1);
  assert.equal(watch.current.stale, true);
  show(true);
  assert.equal(calls.watch, 2);
  fix(50.1, 5);
  assert.equal(watch.current.stale, false);
});

test('signal perdu : la dernière position reste ; position refusée : le suivi s\'arrête', () => {
  const { watch, calls, fix, fail } = setup();
  watch.start();
  fix(50, 5);
  fail(3);
  assert.equal(watch.current.stale, true);
  assert.equal(watch.active, true);
  fail(1);
  assert.equal(watch.current, null);
  assert.equal(watch.active, false);
  assert.deepEqual(calls.errors, [3, 1]);
});
