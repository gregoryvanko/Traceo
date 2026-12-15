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

const pts = (t) => t.waypoints.map(({ lat, lon }) => ({ lat, lon }));

function build(...points) {
  return points.reduce((t, p) => M.addPoint(t, p, 'routed'), M.emptyTrack());
}

test('ajouter des points : le premier est le départ, puis un segment par point', () => {
  const t = build(A, B);
  assert.deepEqual(pts(t), [A, B]);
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
  assert.deepEqual(pts(out), [A, B, D, C]);
  assert.deepEqual(out.segments.map((s) => s.mode), ['routed', 'free', 'free']);
  assert.equal(out.segments.length, out.waypoints.length - 1);
});

test('supprimer un point : début, fin, milieu (fusion avec le mode du segment entrant)', () => {
  const t = M.setSegmentMode(build(A, B, C, D), 0, 'free');
  assert.deepEqual(pts(M.removePoint(t, 0)), [B, C, D]);
  assert.equal(M.removePoint(t, 0).segments.length, 2);
  assert.deepEqual(pts(M.removePoint(t, 3)), [A, B, C]);
  const mid = M.removePoint(t, 1);
  assert.deepEqual(pts(mid), [A, C, D]);
  assert.deepEqual(mid.segments[0], { mode: 'free', status: 'computed', coordinates: [[5, 50], [5.1, 50.1]] });
  assert.deepEqual(M.removePoint(build(A), 0), M.emptyTrack());
});

test('inverser retourne les points et les géométries, sans recalcul', () => {
  let t = build(A, B, C);
  t = M.applyRoute(t, M.segmentKey(t, 0), { coordinates: ROUTE });
  const r = M.reverse(t);
  assert.deepEqual(pts(r), [C, B, A]);
  assert.deepEqual(r.segments[1], { mode: 'routed', status: 'computed', coordinates: [...ROUTE].reverse() });
  assert.deepEqual(ROUTE[0], [5, 50, 300], 'la géométrie d\'origine n\'est pas modifiée');
  assert.deepEqual(M.reverse(r), t);
});

test('boucler ajoute le départ comme arrivée, une seule fois', () => {
  const t = build(A, B, C);
  assert.ok(M.canLoop(t));
  const loop = M.closeLoop(t, 'free');
  assert.deepEqual(pts(loop), [A, B, C, A]);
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

// ---- Étapes (lot 7) ---------------------------------------------------------------------------

import { listStages, stagesWithStats, stageCount } from '../public/js/stages.js';
import { buildProfile, haversine, profileStats } from '../public/js/track-stats.js';

test('arrêts : seuls ceux des points du milieu coupent la randonnée (A-41, A-45)', () => {
  let t = build(A, B, C, D);
  assert.equal(stageCount(t.waypoints), 1);
  t = M.setStop(t, 1, 'bivouac', 'new:1');
  t = M.setStop(t, 2, 'end');
  assert.equal(stageCount(t.waypoints), 3);
  assert.deepEqual(listStages(t).map((s) => [s.startWaypoint, s.endWaypoint, s.stop, s.bivouac]), [[0, 1, 'bivouac', 'new:1'], [1, 2, 'end', null], [2, 3, null, null]]);
  // Départ et arrivée avec arrêt : pas de coupure de plus.
  t = M.setStop(M.setStop(t, 0, 'bivouac', 'x'), 3, 'bivouac', 'y');
  assert.equal(stageCount(t.waypoints), 3);
  // Redevenir simple : les deux étapes fusionnent.
  assert.equal(stageCount(M.setStop(t, 1, null).waypoints), 2);
  assert.equal(M.setStop(t, 1, null).waypoints[1].bivouac, null);
});

test('nom et note : portés par le point de fin, suivent le dernier point converti puis rétabli', () => {
  let t = build(A, B, C);
  t = M.setStageMeta(t, 0, { name: 'Unique', note: 'n' });
  assert.deepEqual(t.finalStage, { name: 'Unique', note: 'n' });
  // Dernier point converti en bivouac : le nom passe sur le point.
  t = M.setStop(t, 2, 'bivouac', 'k');
  assert.deepEqual([t.waypoints[2].stageName, t.finalStage.name], ['Unique', '']);
  // On continue : l'étape 1 garde son nom, la nouvelle est sans nom.
  t = M.addPoint(t, D, 'free');
  assert.deepEqual(M.stageMetas(t).map((m) => m.name), ['Unique', '']);
  // Rétablir en point final (sur une trace de 3 points) : le nom revient dans finalStage.
  let u = M.setStop(build(A, B, C), 2, 'end');
  u = M.setStageMeta(u, 0, { name: 'Fin', note: '' });
  u = M.setStop(u, 2, null);
  assert.deepEqual(u.finalStage, { name: 'Fin', note: '' });
});

test('déplacer garde l\'arrêt ; insérer ajoute un point simple ; inverser garde les noms des étapes', () => {
  let t = M.setStop(build(A, B, C), 1, 'bivouac', 'k');
  t = M.setStageMeta(M.setStageMeta(t, 0, { name: 'J1', note: '' }), 1, { name: 'J2', note: '' });
  const moved = M.movePoint(t, 1, D);
  assert.deepEqual([moved.waypoints[1].stop, moved.waypoints[1].bivouac, moved.waypoints[1].stageName], ['bivouac', 'k', 'J1']);
  assert.equal(M.insertPoint(t, 0, D).waypoints[1].stop, null);
  const r = M.reverse(t);
  assert.deepEqual(M.stageMetas(r).map((m) => m.name), ['J2', 'J1']);
  assert.equal(r.waypoints[1].stop, 'bivouac');
  // Boucler n'ajoute pas l'arrêt du départ.
  assert.equal(M.closeLoop(M.setStop(t, 0, 'bivouac', 'z'), 'free').waypoints[3].stop, null);
});

test('enregistrement : clés des bivouacs résolues, champs envoyés', () => {
  const t = M.setStop(build(A, B), 1, 'bivouac', 'new:1');
  const payload = M.toPayload(t, (k) => (k === 'new:1' ? 'abc' : k));
  assert.deepEqual(payload.waypoints[1], { lat: 50.1, lon: 5, stop: 'bivouac', stageName: '', stageNote: '', bivouac: 'abc' });
  assert.deepEqual(payload.waypoints[0], { lat: 50, lon: 5, stop: null, stageName: '', stageNote: '' });
  assert.deepEqual(payload.finalStage, { name: '', note: '' });
  assert.deepEqual(M.bivouacKeys(t), ['new:1']);
});

test('statistiques par étape : leur somme fait la trace entière (A-42, A-44)', () => {
  let t = build(A, B, C, D);
  const routes = [[[5, 50, 300], [5, 50.1, 400]], [[5, 50.1, 400], [5.1, 50.1, 350]], [[5.1, 50.1, 350], [5.1, 50.2, 500]]];
  t.segments.forEach((_, i) => {
    t = M.applyRoute(t, M.segmentKey(t, i), { coordinates: routes[i] });
  });
  t = M.setStop(t, 2, 'bivouac', 'k');
  const stages = stagesWithStats(t);
  assert.equal(stages.length, 2);
  assert.deepEqual(stages.map((s) => [s.stats.ascent, s.stats.descent]), [[100, 50], [150, 0]]);
  const total = stagesWithStats(M.setStop(t, 2, null))[0].stats.distance;
  assert.ok(Math.abs(stages[0].stats.distance + stages[1].stats.distance - total) <= 1);
  // Déplacer la coupure (le point) change les deux étapes.
  const moved = stagesWithStats(M.setStop(t, 2, null) && M.setStop(M.setStop(t, 2, null), 1, 'end'));
  assert.deepEqual(moved.map((s) => s.stats.ascent), [100, 150]);
});

test('nouvelle étape : le dernier point devient une fin d\'étape, le point ajouté est le départ, après un saut', () => {
  let t = M.setStageMeta(build(A, B), 0, { name: 'J1', note: 'n1' });
  t = M.addPointNewStage(t, C, { name: 'J2', note: 'n2' });
  assert.deepEqual(pts(t), [A, B, C]);
  assert.equal(t.waypoints[1].stop, 'end');
  assert.equal(t.segments[1].mode, 'gap');
  assert.equal(M.pendingSegments(t).length, 1); // seul A-B attend BRouter, pas le saut
  assert.deepEqual(M.stageMetas(t), [{ name: 'J1', note: 'n1' }, { name: 'J2', note: 'n2' }]);
  // Le point suivant prolonge la nouvelle étape sans la renommer.
  t = M.addPoint(t, D, 'free');
  assert.deepEqual(M.stageMetas(t), [{ name: 'J1', note: 'n1' }, { name: 'J2', note: 'n2' }]);
  assert.deepEqual(listStages(t).map((s) => [s.startWaypoint, s.endWaypoint]), [[0, 1], [2, 3]]);
  assert.equal(stageCount(t.waypoints, t.segments), 2);
});

test('saut : aucune distance, marche d\'altitude hors D+ / D-', () => {
  const t = {
    waypoints: [A, B, C, D].map((p) => ({ ...p, stop: null })),
    segments: [
      { mode: 'free', status: 'computed', coordinates: [[5, 50, 100], [5, 50.1, 200]] },
      { mode: 'gap', status: 'computed', coordinates: [[5, 50.1], [5.1, 50.1]] },
      { mode: 'free', status: 'computed', coordinates: [[5.1, 50.1, 1000], [5.1, 50.2, 1100]] },
    ],
  };
  const prof = buildProfile(t.segments);
  const one = haversine([5, 50], [5, 50.1]);
  const two = haversine([5.1, 50.1], [5.1, 50.2]);
  assert.equal(prof.points.length, 4);
  assert.equal(prof.points[2].distance, prof.points[1].distance);
  assert.equal(prof.points[2].jump, true);
  const all = profileStats(prof);
  assert.equal(all.distance, Math.round(one + two));
  assert.equal(all.ascent, 200); // 100 + 100, pas la marche de 800 m
  assert.equal(all.descent, 0);
  const stages = stagesWithStats(t);
  assert.deepEqual(stages.map((s) => s.stats.distance), [Math.round(one), Math.round(two)]);
  assert.deepEqual(stages.map((s) => s.stats.ascent), [100, 100]);
});

test('saut : supprimer un voisin garde la coupure, relier la rejoint, inverser garde le nombre d\'étapes', () => {
  let t = M.addPoint(M.addPointNewStage(build(A, B), C, { name: 'J2', note: '' }), D, 'free');
  assert.equal(M.insertPoint(t, 1, { lat: 50.1, lon: 5.05 }), t);
  const removed = M.removePoint(t, 2);
  assert.equal(removed.segments[1].mode, 'gap');
  assert.equal(stageCount(removed.waypoints, removed.segments), 2);
  const reversed = M.reverse(t);
  assert.equal(stageCount(reversed.waypoints, reversed.segments), 2);
  assert.deepEqual(M.stageMetas(reversed).map((m) => m.name), ['J2', '']);
  // Relier : la fin d'étape reste (coupure), mais il y a un chemin.
  const joined = M.setSegmentMode(t, 1, 'routed');
  assert.equal(joined.segments[1].mode, 'routed');
  assert.equal(stageCount(joined.waypoints, joined.segments), 2);
  // Le point avant le saut redevenu simple : la coupure (et le nom de l'étape) restent.
  t = M.setStageMeta(t, 0, { name: 'J1', note: '' });
  const plain = M.setStop(t, 1, null);
  assert.deepEqual(M.stageMetas(plain).map((m) => m.name), ['J1', 'J2']);
});

test('nouvelle étape : un dernier point déjà bivouac le reste', () => {
  let t = build(A, B);
  t = M.setStop(t, 1, 'bivouac', 'tmp-1');
  t = M.addPointNewStage(t, C, { name: 'J2', note: '' });
  assert.equal(t.waypoints[1].stop, 'bivouac');
  assert.equal(t.waypoints[1].bivouac, 'tmp-1');
  assert.deepEqual(M.stageMetas(t).map((m) => m.name), ['', 'J2']);
});

test('nouvelle étape : le départ peut être un bivouac (il ne coupe pas, l\'étape garde son nom)', () => {
  const t = M.addPointNewStage(build(A, B), { ...C, stop: 'bivouac', bivouac: 'b1' }, { name: 'J2', note: 'x' });
  assert.equal(stageCount(t.waypoints, t.segments), 2);
  assert.deepEqual(M.stageMetas(t)[1], { name: 'J2', note: 'x' });
});
