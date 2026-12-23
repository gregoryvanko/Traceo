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

test('point hors sentier : le segment routé est prolongé en ligne droite jusqu\'au point, aller et retour', () => {
  const A = { lat: 50, lon: 4 };
  const BIV = { lat: 50.01, lon: 4.01 };
  const C = { lat: 50.02, lon: 4 };
  let t = M.emptyTrack();
  t = M.addPoint(t, A, 'routed');
  t = M.addPoint(t, BIV, 'routed');
  t = M.addPoint(t, C, 'routed');
  // BRouter s'arrête au sentier, à ~140 m du point.
  const toPath = [[4, 50], [4.008, 50.009]];
  const fromPath = [[4.008, 50.0105], [4, 50.02]];
  t = M.applyRoute(t, M.segmentKey(t, 0), { coordinates: toPath });
  t = M.applyRoute(t, M.segmentKey(t, 1), { coordinates: fromPath });
  assert.deepEqual(t.segments[0].coordinates, [...toPath, [4.01, 50.01]], 'aller : sentier → point');
  assert.deepEqual(t.segments[1].coordinates, [[4.01, 50.01], ...fromPath], 'retour : point → sentier');
  // Départ hors sentier : aller simple.
  let d = M.addPoint(M.addPoint(M.emptyTrack(), BIV, 'routed'), C, 'routed');
  d = M.applyRoute(d, M.segmentKey(d, 0), { coordinates: fromPath });
  assert.deepEqual(d.segments[0].coordinates, [[4.01, 50.01], ...fromPath]);
  // Randonnée enregistrée avant la règle : reliée à l'ouverture, une seule fois.
  const old = { ...t, segments: t.segments.map((s, i) => ({ ...s, coordinates: i ? fromPath : toPath })) };
  const linked = M.linkPoints(old);
  assert.deepEqual(linked.segments, t.segments);
  assert.equal(M.linkPoints(linked), linked, 'déjà relié : même état');
  // Segments libres (GPX importé) : jamais touchés.
  const free = { ...old, segments: old.segments.map((s) => ({ ...s, mode: 'free' })) };
  assert.equal(M.linkPoints(free), free);
  // Seuil de 10 m, le même pour un point simple et pour un arrêt.
  for (const stop of [null, 'bivouac', 'end']) {
    const reach = (lat) => {
      let v = M.addPoint(M.emptyTrack(), A, 'routed');
      v = M.addPoint(v, { lat, lon: 4.008, stop, bivouac: stop === 'bivouac' ? 'b' : null }, 'routed');
      v = M.applyRoute(v, M.segmentKey(v, 0), { coordinates: toPath });
      return v.segments[0].coordinates.length;
    };
    assert.equal(reach(50.00907), 2, '≈ 8 m : rien');
    assert.equal(reach(50.00912), 3, '≈ 13 m : relié');
  }
});

// Supprimer une étape entière (demande de Gregory, 18/12/2026).
test('removeStage : première, milieu (ligne droite), dernière, étape unique', () => {
  const P = (i) => ({ lat: 45, lon: 6 + i * 0.01 });
  let t = M.emptyTrack();
  for (let i = 0; i < 7; i += 1) t = M.addPoint(t, P(i), 'free');
  // Étapes : 0→2 (bivouac b1), 2→4 (fin), 4→6 (arrivée).
  t = M.setStop(t, 2, 'bivouac', 'b1');
  t = M.setStop(t, 4, 'end');
  t = M.setStageMeta(t, 0, { name: 'J1', note: '' });
  t = M.setStageMeta(t, 1, { name: 'J2', note: 'n2' });
  t = M.setStageMeta(t, 2, { name: 'J3', note: '' });
  assert.equal(listStages(t).length, 3);

  const first = M.removeStage(t, 0);
  assert.equal(first.waypoints.length, 5);
  assert.equal(first.segments.length, 4);
  assert.deepEqual([first.waypoints[0].lon, first.waypoints[0].stop, first.waypoints[0].bivouac, first.waypoints[0].stageName], [6.02, 'bivouac', 'b1', '']);
  assert.deepEqual(M.stageMetas(first).map((m) => m.name), ['J2', 'J3']);

  const middle = M.removeStage(t, 1);
  assert.equal(middle.waypoints.length, 6);
  assert.equal(middle.segments.length, 5);
  assert.deepEqual(middle.segments[2], { mode: 'jump', status: 'computed', coordinates: [[6.02, 45], [6.04, 45]] });
  assert.deepEqual([middle.waypoints[3].lon, middle.waypoints[3].stop], [6.04, null]);
  assert.deepEqual(M.stageMetas(middle).map((m) => m.name), ['J1', 'J3']);
  assert.equal(middle.segments[3], t.segments[4]); // la suite n'est pas touchée

  const last = M.removeStage(t, 2);
  assert.equal(last.waypoints.length, 5);
  assert.equal(last.segments.length, 4);
  assert.deepEqual(M.stageMetas(last).map((m) => m.name), ['J1', 'J2']);
  assert.equal(last.waypoints[4].stop, 'end');

  // Une seule étape, ou index hors limites : rien ne change.
  const single = M.addPoint(M.addPoint(M.emptyTrack(), P(0), 'free'), P(1), 'free');
  assert.equal(M.removeStage(single, 0), single);
  assert.equal(M.removeStage(t, 5), t);
  assert.equal(t.waypoints.length, 7); // l'état de départ n'est pas modifié
});
