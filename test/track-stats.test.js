// Profil et statistiques de la trace (lot 6, public/js/track-stats.js) : module partagé par le
// navigateur et le serveur, sans DOM.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildProfile, climb, profileStats, trackStats, haversine, ELEVATION_THRESHOLD } from '../public/js/track-stats.js';

const near = (actual, expected, tolerance, label) => assert.ok(Math.abs(actual - expected) <= tolerance, `${label} : ${actual} au lieu de ${expected}`);

test('haversine : 0,01° de latitude ≈ 1 112 m', () => {
  near(haversine([5, 50], [5, 50.01]), 1112, 1, 'distance');
});

test('le point commun à deux segments n\'est compté qu\'une fois', () => {
  const { points } = buildProfile([
    { coordinates: [[5, 50, 100], [5, 50.01, 110]] },
    { coordinates: [[5, 50.01, 110], [5, 50.02, 120]] },
  ]);
  assert.equal(points.length, 3);
  near(points[2].distance, 2224, 2, 'distance');
});

test('ligne droite entre deux segments routés : altitude interpolée selon la distance', () => {
  const { points, hasElevation } = buildProfile([
    { coordinates: [[5, 50, 100], [5, 50.01, 200]] },
    // Segment libre : extrémités sans altitude ; la jonction garde l'altitude de BRouter.
    { coordinates: [[5, 50.01], [5, 50.03]] },
    { coordinates: [[5, 50.03, 400], [5, 50.04, 400]] },
  ]);
  assert.equal(hasElevation, true);
  assert.deepEqual(points.map((p) => Math.round(p.elevation)), [100, 200, 400, 400]);
  assert.equal(points[1].interpolated, false);
});

test('ligne droite au milieu d\'un long segment libre : interpolation linéaire', () => {
  const { points } = buildProfile([
    { coordinates: [[5, 50, 100], [5, 50.01, 100]] },
    { coordinates: [[5, 50.01], [5, 50.02], [5, 50.03]] },
    { coordinates: [[5, 50.03, 300], [5, 50.04, 300]] },
  ]);
  near(points[2].elevation, 200, 0.5, 'altitude au milieu');
  assert.equal(points[2].interpolated, true);
});

test('points sans altitude en tête et en queue : altitude du premier / dernier point connu', () => {
  const { points } = buildProfile([
    { coordinates: [[5, 50], [5, 50.01]] },
    { coordinates: [[5, 50.01, 250], [5, 50.02, 260]] },
    { coordinates: [[5, 50.02], [5, 50.03]] },
  ]);
  assert.deepEqual(points.map((p) => p.elevation), [250, 250, 260, 260]);
  assert.deepEqual(points.map((p) => p.interpolated), [true, false, false, true]);
});

test('trace sans aucune altitude : pas de profil, D+ nul, altitudes inconnues', () => {
  const profile = buildProfile([{ coordinates: [[5, 50], [5, 50.01]] }]);
  assert.equal(profile.hasElevation, false);
  const stats = profileStats(profile);
  assert.deepEqual({ ...stats, distance: 0 }, { distance: 0, ascent: 0, descent: 0, minElevation: null, maxElevation: null });
  near(stats.distance, 1112, 1, 'distance');
});

test('trace vide', () => {
  assert.deepEqual(trackStats([]), { distance: 0, ascent: 0, descent: 0, minElevation: null, maxElevation: null });
});

test('D+ / D- : somme brute avec un seuil de 0', () => {
  assert.deepEqual(climb([100, 102, 101, 105, 100], 0), { ascent: 6, descent: 6 });
});

test(`D+ / D- : les variations sous le seuil (${ELEVATION_THRESHOLD} m) ne comptent pas`, () => {
  // Petites oscillations de 2 m autour d'une montée régulière.
  const noisy = [100, 102, 100, 102, 100, 102, 100];
  assert.deepEqual(climb(noisy), { ascent: 0, descent: 0 });
  // Une vraie montée de 100 m puis descente de 50 m, bruitée.
  const hill = [100, 98, 120, 118, 150, 200, 198, 170, 150];
  assert.deepEqual(climb(hill), { ascent: 100, descent: 50 });
});

test('statistiques d\'une trace connue : distance, D+, D-, altitudes min et max', () => {
  const stats = trackStats([
    { coordinates: [[5, 50, 300], [5, 50.01, 350], [5, 50.02, 420]] },
    { coordinates: [[5, 50.02, 420], [5, 50.03, 380], [5, 50.04, 390]] },
  ]);
  near(stats.distance, 4448, 3, 'distance');
  assert.deepEqual({ ...stats, distance: 0 }, { distance: 0, ascent: 130, descent: 40, minElevation: 300, maxElevation: 420 });
});

test('statistiques d\'une portion (étapes, lot 7)', () => {
  const profile = buildProfile([{ coordinates: [[5, 50, 100], [5, 50.01, 200], [5, 50.02, 150]] }]);
  const second = profileStats(profile, 1, 2);
  assert.deepEqual([second.ascent, second.descent, second.minElevation, second.maxElevation], [0, 50, 150, 200]);
  near(second.distance, 1112, 1, 'distance');
});

// Saut (Gregory, 18/12/2026) : ni distance ni D+ / D-.
test('saut : hors distance et hors dénivelé, il coupe le calcul du D+', () => {
  const segments = [
    { mode: 'free', status: 'computed', coordinates: [[6, 45, 1000], [6.01, 45, 1100]] },
    { mode: 'jump', status: 'computed', coordinates: [[6.01, 45], [6.5, 45.2]] },
    { mode: 'free', status: 'computed', coordinates: [[6.5, 45.2, 400], [6.51, 45.2, 450]] },
  ];
  const leg = haversine([6, 45], [6.01, 45]) + haversine([6.5, 45.2], [6.51, 45.2]);
  const stats = trackStats(segments);
  assert.equal(stats.distance, Math.round(leg));
  assert.equal(stats.ascent, 150); // 100 + 50, la descente de 700 m du saut ne compte pas
  assert.equal(stats.descent, 0);
  const profile = buildProfile(segments);
  assert.deepEqual(profile.points.map((p) => p.jump), [false, false, true, false]);
});
