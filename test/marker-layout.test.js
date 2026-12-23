import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fanOffsets, mergeOverlapping, overlaps } from '../public/js/marker-layout.js';

// Tailles proches de celles de la carte : 28 px seul, 88 px pour un groupe à deux pastilles.
const sizeOf = (points) => (points.length === 1 ? [28, 28] : [88, 28]);
const noOverlap = (items) => items.every((a, i) => items.slice(i + 1).every((b) => !overlaps(a, b)));

test('deux points éloignés restent séparés, deux points proches fusionnent en leur centre', () => {
  assert.equal(mergeOverlapping([{ x: 0, y: 0 }, { x: 60, y: 0 }], sizeOf).length, 2);
  const [group, ...others] = mergeOverlapping([{ x: 0, y: 0 }, { x: 20, y: 10 }], sizeOf);
  assert.equal(others.length, 0);
  assert.deepEqual([group.x, group.y, group.points.length], [10, 5, 2]);
});

test('deux groupes à plus de 40 px qui se chevauchent fusionnent (cas signalé par Gregory)', () => {
  const points = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 70, y: 0 }, { x: 80, y: 0 }];
  const groups = mergeOverlapping(points, sizeOf);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].points.length, 4);
});

test('aucun chevauchement, aucun point perdu, résultat indépendant de l’ordre', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const count of [5, 50, 400]) {
    const points = Array.from({ length: count }, (_, id) => ({ id, x: random() * 1400, y: random() * 900 }));
    const groups = mergeOverlapping(points, sizeOf);
    assert.ok(noOverlap(groups));
    assert.equal(groups.reduce((sum, g) => sum + g.points.length, 0), count);
    const ids = (list) => list.map((g) => g.points.map((p) => p.id).sort((a, b) => a - b).join()).sort();
    assert.deepEqual(ids(mergeOverlapping([...points].reverse(), sizeOf)), ids(groups));
  }
});

test('les icônes d’un éventail ne se chevauchent pas', () => {
  for (const size of [28, 34]) {
    for (const count of [2, 3, 8, 9, 30, 200]) {
      const spots = fanOffsets(count, size);
      assert.equal(spots.length, count);
      // Icônes rondes : distance entre centres.
      spots.forEach(([x, y], i) => spots.slice(i + 1).forEach(([u, v]) => {
        assert.ok(Math.hypot(x - u, y - v) >= size, `${count} icônes de ${size} px`);
      }));
    }
  }
});
