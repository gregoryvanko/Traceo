import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPositionWatch } from '../public/js/position.js';
import { createTrackFollower, donePercent, farLimit } from '../public/js/track-position.js';
import { buildProfile } from '../public/js/track-stats.js';

// Lot C1-4 : place de la position GPS sur la trace (C-13) et suivi de la position (C-10).

const LAT = 50;
const M = 1 / 111195; // un mètre en degrés de latitude
const E = M / Math.cos((LAT * Math.PI) / 180); // et de longitude
const at = (east, north, accuracy = 5) => ({ lon: 5 + east * E, lat: LAT + north * M, accuracy });
const track = (points, mode = 'routed') => ({ mode, coordinates: points.map(([e, n, ele = 100]) => [5 + e * E, LAT + n * M, ele]) });
const profile = (...segments) => buildProfile(segments).points;
const near = (actual, expected, margin = 3) => assert.ok(Math.abs(actual - expected) <= margin, `${actual} au lieu de ${expected}`);

const place = (points, position, last) => createTrackFollower(last).move(points, position);

test('la position est placée entre deux points de la trace, avec son altitude', () => {
  const found = place(profile(track([[0, 0, 100], [1000, 0, 300]])), at(250, 15));
  assert.equal(found.far, false);
  near(found.distance, 250);
  near(found.elevation, 150);
  near(found.offset, 15);
  near(found.total, 1000);
});

test('au-delà de 20 m plus la précision du GPS, loin de la trace : le point le plus proche est donné', () => {
  const points = profile(track([[0, 0], [1000, 0]]));
  assert.equal(farLimit({ accuracy: 16 }), 36);
  assert.equal(place(points, at(500, 29, 10)).far, false);
  assert.equal(place(points, at(500, 31, 16)).far, false);
  const found = place(points, at(500, 31, 10));
  assert.equal(found.far, true);
  near(found.distance, 500);
  near((found.lat - LAT) / M, 0, 0.1);
  assert.equal(place(points, at(300, 5000)).far, true);
});

test('part parcourue : 100 % seulement à l\'arrivée', () => {
  assert.equal(donePercent(0, 57), 0);
  assert.equal(donePercent(8, 57), 14);
  assert.equal(donePercent(999, 1000), 99);
  assert.equal(donePercent(57, 57), 100);
  assert.equal(donePercent(0, 0), 100);
});

test('trace vide ou sans altitude', () => {
  assert.equal(place([], at(0, 0)), null);
  const flat = buildProfile([{ mode: 'free', coordinates: [[5, LAT], [5 + 1000 * E, LAT]] }]).points;
  assert.equal(place(flat, at(100, 0)).elevation, null);
});

test('un saut (transport) ne porte pas la position', () => {
  const points = profile(track([[0, 0], [1000, 0]]), track([[1000, 0], [9000, 0]], 'jump'), track([[9000, 0], [10000, 0]]));
  assert.equal(place(points, at(5000, 0)).far, true);
  near(place(points, at(9500, 0)).distance, 1500);
});

const thereAndBack = () => profile(track([[0, 0], [500, 0], [1000, 0], [500, 0], [0, 0]]));

test('aller-retour, premier point : premier passage, ou le plus proche de la place retenue', () => {
  near(place(thereAndBack(), at(300, 0)).distance, 300);
  near(place(thereAndBack(), at(300, 0), 1650).distance, 1700);
});

test('aller-retour marché en entier, avec un GPS qui tremble : la place avance jusqu\'à l\'arrivée', () => {
  const points = thereAndBack();
  const follower = createTrackFollower();
  for (let walked = 0; walked <= 2000; walked += 5) {
    const east = walked <= 1000 ? walked : 2000 - walked;
    const noise = [9, -7, 4, -10, 6][(walked / 5) % 5];
    near(follower.move(points, at(east + noise, -noise, 12)).distance, walked, 55);
  }
});

test('suivi lancé sur le retour : le sens de marche corrige la place après 30 m', () => {
  const points = thereAndBack();
  const follower = createTrackFollower();
  near(follower.move(points, at(600, 0)).distance, 600);
  near(follower.move(points, at(580, 0)).distance, 580);
  near(follower.move(points, at(565, 0)).distance, 1435);
  near(follower.move(points, at(400, 0)).distance, 1600);
});

test('arrêt sur place : le tremblement du GPS ne change pas de passage', () => {
  const points = thereAndBack();
  const follower = createTrackFollower();
  for (const east of [300, 312, 290, 308, 288, 300]) near(follower.move(points, at(east, 5, 12)).distance, east);
});

test('petit retour en arrière : même passage ; demi-tour de plus de 100 m : passage du retour', () => {
  const points = thereAndBack();
  const follower = createTrackFollower();
  for (const east of [100, 200, 300, 400, 340, 310]) near(follower.move(points, at(east, 0)).distance, east);
  near(follower.move(points, at(290, 0)).distance, 1710);
  near(follower.move(points, at(200, 0)).distance, 1800);
});

test('détour loin de la trace : la place d\'avant sert au retour', () => {
  const points = thereAndBack();
  const follower = createTrackFollower(1500);
  near(follower.move(points, at(480, 0)).distance, 1520);
  assert.equal(follower.move(points, at(450, 60)).far, true);
  near(follower.distance, 1520);
  near(follower.move(points, at(400, 0)).distance, 1600);
});

test('trace suivie à l\'envers, sans autre passage : la distance diminue', () => {
  const points = profile(track([[0, 0], [1000, 0]]));
  const follower = createTrackFollower();
  for (const east of [900, 700, 500]) near(follower.move(points, at(east, 0)).distance, east);
});

test('boucle : au point de départ, le début puis la fin', () => {
  const points = profile(track([[0, 0], [1000, 0], [1000, 1000], [0, 1000], [0, 0]]));
  near(place(points, at(0, 0)).distance, 0);
  near(place(points, at(0, 0), 3950).distance, 4000);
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
