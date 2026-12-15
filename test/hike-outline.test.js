// Contour d'une randonnée (traces de la zone visible) : module pur.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackLine, simplify, hikeOutline, lineCrossesBbox } from '../server/services/hike-outline.js';

test('trackLine enchaîne les segments sans doubler les jonctions', () => {
  const segments = [{ coordinates: [[5, 50, 100], [5.1, 50, 120]] }, { coordinates: [[5.1, 50], [5.1, 50.1]] }];
  assert.deepEqual(trackLine(segments), [[5, 50], [5.1, 50], [5.1, 50.1]]);
  assert.deepEqual(trackLine([]), []);
});

test('simplify retire les points alignés et garde les virages', () => {
  const line = Array.from({ length: 101 }, (_, i) => [5 + i * 1e-4, 50]); // ~700 m tout droit
  line.push([5.01, 50.01]);
  const out = simplify(line);
  assert.deepEqual(out, [[5, 50], line[100], [5.01, 50.01]]);
  // Un écart de ~1 m disparaît, un écart de ~50 m reste.
  assert.equal(simplify([[5, 50], [5.001, 50.00001], [5.002, 50]]).length, 2);
  assert.equal(simplify([[5, 50], [5.001, 50.0005], [5.002, 50]]).length, 3);
});

test('hikeOutline donne l\'emprise, null sans trace', () => {
  assert.equal(hikeOutline([]), null);
  const o = hikeOutline([{ coordinates: [[5, 50], [5.2, 49.9], [5.1, 50.3]] }]);
  assert.deepEqual([o.west, o.south, o.east, o.north], [5, 49.9, 5.2, 50.3]);
  assert.equal(o.line.length, 3);
});

test('lineCrossesBbox : un point dedans, une traversée, une trace qui contourne', () => {
  const box = { west: 0, south: 0, east: 1, north: 1 };
  assert.equal(lineCrossesBbox([[0.5, 0.5]], box), true);
  assert.equal(lineCrossesBbox([[-1, 0.5], [2, 0.5]], box), true); // traverse sans point dedans
  assert.equal(lineCrossesBbox([[-1, -1], [2, -1], [2, 2]], box), false); // en L autour
  assert.equal(lineCrossesBbox([[-1, 0], [0, -1]], box), false);
  assert.equal(lineCrossesBbox([], box), false);
});
