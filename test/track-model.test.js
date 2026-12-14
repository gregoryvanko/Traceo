// Modèle d'édition de la trace (lot 5, public/js/track-model.js) : module du front sans DOM,
// testé ici directement (le reste du front est testé à la main).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../public/js/track-model.js';

const A = { lat: 50, lon: 5 };
const B = { lat: 50.1, lon: 5 };
const C = { lat: 50.1, lon: 5.1 };
const D = { lat: 50.2, lon: 5.1 };
const ROUTE = [[5, 50, 300], [5.01, 50.05, 320], [5, 50.1, 310]];

function build(...points) {
  return points.reduce((t, p) => M.addPoint(t, p, 'routed'), M.emptyTrack());
}

test('ajouter des points : le premier est le départ, puis un segment par point', () => {
  const t = build(A, B);
  assert.deepEqual(t.waypoints, [A, B]);
  assert.deepEqual(t.segments, [{ mode: 'routed', status: 'pending', coordinates: [[5, 50], [5, 50.1]] }]);
  const free = M.addPoint(t, C, 'free');
  assert.deepEqual(free.segments[1], { mode: 'free', status: 'computed', coordinates: [[5, 50.1], [5.1, 50.1]] });
});

test('un résultat de BRouter ne s\'applique qu\'au segment qui a encore les mêmes extrémités', () => {
  let t = build(A, B, C);
  const [first] = M.pendingSegments(t);
  assert.equal(first.index, 0);
  // L'utilisateur déplace B avant la réponse : le résultat ne correspond plus.
  const moved = M.movePoint(t, 1, D);
  assert.equal(M.applyRoute(moved, first.key, { coordinates: ROUTE }), moved);
  t = M.applyRoute(t, first.key, { coordinates: ROUTE });
  assert.deepEqual(t.segments[0], { mode: 'routed', status: 'computed', coordinates: ROUTE });
  assert.equal(M.pendingSegments(t).length, 1);
});

test('aucun chemin (A-21) : le segment passe en mode libre, signalé « not_found »', () => {
  const t = build(A, B);
  const out = M.applyRoute(t, M.segmentKey(t, 0), { notFound: true });
  assert.deepEqual(out.segments[0], { mode: 'free', status: 'not_found', coordinates: [[5, 50], [5, 50.1]] });
  // Revenir en mode routé relance le calcul.
  assert.equal(M.setSegmentMode(out, 0, 'routed').segments[0].status, 'pending');
});

test('déplacer un point recalcule seulement les segments adjacents', () => {
  let t = build(A, B, C, D);
  for (const p of M.pendingSegments(t)) t = M.applyRoute(t, p.key, { coordinates: ROUTE });
  const moved = M.movePoint(t, 1, { lat: 50.05, lon: 5.05 });
  assert.deepEqual(moved.segments.map((s) => s.status), ['pending', 'pending', 'computed']);
  assert.equal(moved.segments[2], t.segments[2]);
});

test('insérer un point coupe le segment en deux, avec le même mode', () => {
  const t = M.setSegmentMode(build(A, B, C), 1, 'free');
  const out = M.insertPoint(t, 1, D);
  assert.deepEqual(out.waypoints, [A, B, D, C]);
  assert.deepEqual(out.segments.map((s) => s.mode), ['routed', 'free', 'free']);
  assert.equal(out.segments.length, out.waypoints.length - 1);
});

test('supprimer un point : début, fin, milieu (fusion avec le mode du segment entrant)', () => {
  const t = M.setSegmentMode(build(A, B, C, D), 0, 'free');
  assert.deepEqual(M.removePoint(t, 0).waypoints, [B, C, D]);
  assert.equal(M.removePoint(t, 0).segments.length, 2);
  assert.deepEqual(M.removePoint(t, 3).waypoints, [A, B, C]);
  const mid = M.removePoint(t, 1);
  assert.deepEqual(mid.waypoints, [A, C, D]);
  assert.deepEqual(mid.segments[0], { mode: 'free', status: 'computed', coordinates: [[5, 50], [5.1, 50.1]] });
  assert.deepEqual(M.removePoint(build(A), 0), M.emptyTrack());
});

test('inverser retourne les points et les géométries, sans recalcul', () => {
  let t = build(A, B, C);
  t = M.applyRoute(t, M.segmentKey(t, 0), { coordinates: ROUTE });
  const r = M.reverse(t);
  assert.deepEqual(r.waypoints, [C, B, A]);
  assert.deepEqual(r.segments[1], { mode: 'routed', status: 'computed', coordinates: [...ROUTE].reverse() });
  assert.deepEqual(ROUTE[0], [5, 50, 300], 'la géométrie d\'origine n\'est pas modifiée');
  assert.deepEqual(M.reverse(r), t);
});

test('boucler ajoute le départ comme arrivée, une seule fois', () => {
  const t = build(A, B, C);
  assert.ok(M.canLoop(t));
  const loop = M.closeLoop(t, 'free');
  assert.deepEqual(loop.waypoints, [A, B, C, A]);
  assert.equal(loop.segments[2].mode, 'free');
  assert.equal(M.canLoop(loop), false);
  assert.equal(M.closeLoop(loop, 'free'), loop);
  assert.equal(M.canLoop(build(A)), false);
});

test('historique : annuler, rétablir, une nouvelle action efface le futur, replace ne crée pas d\'étape', () => {
  const initial = M.emptyTrack();
  const h = M.createHistory(initial);
  const s1 = build(A);
  const s2 = build(A, B);
  h.push(s1);
  h.push(s2);
  assert.equal(h.undo(), s1);
  assert.ok(h.canRedo());
  assert.equal(h.redo(), s2);
  h.undo();
  const s3 = build(A, C);
  h.push(s3);
  assert.equal(h.canRedo(), false);
  const computed = M.applyRoute(s3, M.segmentKey(s3, 0), { coordinates: ROUTE });
  h.replace(computed);
  assert.equal(h.current, computed);
  assert.equal(h.undo(), s1);
  assert.equal(h.undo(), initial);
  assert.equal(h.canUndo(), false);
});

test('historique limité au nombre d\'états demandé', () => {
  const h = M.createHistory(M.emptyTrack(), 3);
  let t = M.emptyTrack();
  for (let i = 0; i < 10; i += 1) {
    t = M.addPoint(t, { lat: 50 + i / 100, lon: 5 }, 'free');
    h.push(t);
  }
  let undos = 0;
  while (h.canUndo()) {
    h.undo();
    undos += 1;
  }
  assert.equal(undos, 3);
});

test('menu d\'un point : changer le mode des segments qui le touchent', () => {
  let t = build(A, B, C, D);
  for (const p of M.pendingSegments(t)) t = M.applyRoute(t, p.key, { coordinates: ROUTE });
  t = M.setSegmentMode(M.setSegmentMode(t, 0, 'free'), 1, 'free');
  assert.deepEqual(M.segmentsAroundToChange(t, 1, 'routed'), [0, 1]);
  assert.deepEqual(M.segmentsAroundToChange(t, 0, 'routed'), [0]);
  assert.deepEqual(M.segmentsAroundToChange(t, 3, 'routed'), []);
  assert.deepEqual(M.segmentsAroundToChange(t, 2, 'free'), [2]);
  const out = M.setModeAroundPoint(t, 1, 'routed');
  assert.deepEqual(out.segments.map((s) => [s.mode, s.status]), [['routed', 'pending'], ['routed', 'pending'], ['routed', 'computed']]);
  assert.equal(out.segments[2], t.segments[2]);
  assert.equal(M.setModeAroundPoint(t, 3, 'routed'), t);
  const flat = M.setModeAroundPoint(t, 3, 'free');
  assert.deepEqual(flat.segments.map((s) => [s.mode, s.status]), [['free', 'computed'], ['free', 'computed'], ['free', 'computed']]);
  assert.equal(flat.segments[0], t.segments[0]);
});
