// Routage des traces GPX importées (18/12/2026) : règle des 10 %, regroupement en segments, pannes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeLines, acceptableLeg, ROUTE_MIN_MARGIN_M, MAX_ROUTED_LEGS } from '../server/services/gpx-routing.js';
import { RoutingError } from '../server/services/routing.js';
import { parseGpx, planImport, importTrackLines, IMPORT_WAYPOINT_SPACING_M } from '../server/services/gpx.js';
import { haversine } from '../public/js/track-stats.js';

const gpx = (pts) => `<?xml version="1.0"?><gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>T</name><trkseg>${
  pts.map(([lon, lat]) => `<trkpt lat="${lat}" lon="${lon}"/>`).join('')}</trkseg></trk></gpx>`;

// Ligne en zigzag (aucun point retiré par la simplification), un point tous les ~70 m vers l'est.
const zigzag = (n) => Array.from({ length: n }, (_, i) => [6 + i * 0.001, 50 + (i % 2) * 0.0003]);

// BRouter simulé : un détour au milieu de chaque paire (allongement choisi), avec altitude.
const detourRouter = (factor) => async (from, to) => {
  const a = [from.lon, from.lat];
  const b = [to.lon, to.lat];
  const d = haversine(a, b);
  // Hauteur du détour pour que la longueur vaille factor × d.
  const h = (d / 2) * Math.sqrt(Math.max(0, factor * factor - 1));
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + h / 111195];
  return [[...a, 100], [...mid, 110], [...b, 120]];
};

test('règle des 10 % : comparée à la distance droite entre deux points du GPX, avec une marge minimale', () => {
  assert.ok(acceptableLeg(100, 110));
  assert.ok(!acceptableLeg(100, 111));
  // Points très proches : la marge minimale s'applique.
  assert.ok(acceptableLeg(1, 1 + ROUTE_MIN_MARGIN_M));
  assert.ok(!acceptableLeg(1, 1.1 + ROUTE_MIN_MARGIN_M));
  // Un chemin plus court est accepté.
  assert.ok(acceptableLeg(100, 80));
});

test('chemin fidèle : segments routés, avec altitude, poignées tous les ~500 m', async () => {
  const parsed = parseGpx(gpx(zigzag(40)));
  const lines = importTrackLines(parsed);
  const legs = await routeLines(lines, detourRouter(1.05));
  assert.ok(legs[0].every(Boolean));
  const plan = planImport(parsed, { legs });
  assert.ok(plan.segments.every((s) => s.mode === 'routed' && s.status === 'computed'));
  assert.ok(plan.segments.every((s) => s.coordinates.every((c) => c.length === 3)));
  const len = (s) => s.coordinates.reduce((d, c, i) => (i ? d + haversine(s.coordinates[i - 1], c) : 0), 0);
  for (const s of plan.segments.slice(0, -1)) assert.ok(len(s) >= IMPORT_WAYPOINT_SPACING_M && len(s) < IMPORT_WAYPOINT_SPACING_M + 200);
  // Chaque point de passage est un point du fichier.
  const pts = new Set(lines[0].map((p) => `${p[0]},${p[1]}`));
  assert.ok(plan.waypoints.every((w) => pts.has(`${w.lon},${w.lat}`)));
  // Segments bout à bout.
  for (let i = 1; i < plan.segments.length; i += 1) {
    assert.deepEqual(plan.segments[i - 1].coordinates.at(-1).slice(0, 2), plan.segments[i].coordinates[0].slice(0, 2));
  }
});

test('chemin trop long (> 10 %) : ligne droite du fichier', async () => {
  const parsed = parseGpx(gpx(zigzag(10)));
  const legs = await routeLines(importTrackLines(parsed), detourRouter(1.3));
  assert.ok(legs[0].every((l) => l === null));
  const plan = planImport(parsed, { legs });
  assert.ok(plan.segments.every((s) => s.mode === 'free'));
});

test('mélange : une poignée à chaque passage routé / ligne droite', async () => {
  const parsed = parseGpx(gpx(zigzag(9)));
  // Paires 3 et 4 (0-based) : aucun chemin ; les autres : fidèles.
  let call = 0;
  const route = async (from, to) => {
    const i = Math.round((from.lon - 6) / 0.001);
    call += 1;
    if (i === 3 || i === 4) throw new RoutingError('not_found', 'no track found');
    return detourRouter(1.02)(from, to);
  };
  const lines = importTrackLines(parsed);
  const legs = await routeLines(lines, route);
  assert.equal(call, 8);
  const plan = planImport(parsed, { legs });
  assert.deepEqual(plan.segments.map((s) => s.mode), ['routed', 'free', 'routed']);
  assert.equal(plan.segments[1].coordinates.length, 3); // points 3, 4, 5 du fichier
  assert.equal(plan.waypoints.length, 4);
});

test('BRouter muet : pas de routage, lignes droites comme avant', async () => {
  const parsed = parseGpx(gpx(zigzag(10)));
  let logged = null;
  const legs = await routeLines(importTrackLines(parsed), async () => { throw new RoutingError('unavailable', 'réseau'); }, { onUnavailable: (e) => { logged = e; } });
  assert.equal(legs, null);
  assert.ok(logged instanceof RoutingError);
  const plan = planImport(parsed, { legs });
  assert.ok(plan.segments.every((s) => s.mode === 'free'));
});

test('trop de paires : pas de routage', async () => {
  const lines = [Array.from({ length: MAX_ROUTED_LEGS + 2 }, (_, i) => [6 + i * 0.001, 50])];
  let calls = 0;
  assert.equal(await routeLines(lines, async () => { calls += 1; return []; }), null);
  assert.equal(calls, 0);
});

test('plus de 500 points de passage : poignées espacées, routage gardé', async () => {
  // 600 paires d'environ 70 m, routées une sur deux : 600 passages routé / ligne droite → trop ;
  // puis toutes routées sur 42 km → poignées espacées.
  const parsed = parseGpx(gpx(zigzag(601)));
  const lines = importTrackLines(parsed, { tolerance: 1 });
  const alternate = [lines[0].slice(1).map((p, i) => (i % 2 ? null : [lines[0][i], p]))];
  assert.ok(planImport(parsed, { legs: alternate, lines }).segments.every((s) => s.mode === 'free'));
  const all = [lines[0].slice(1).map((p, i) => [lines[0][i], p])];
  const plan = planImport(parsed, { legs: all, lines });
  assert.ok(plan.segments.every((s) => s.mode === 'routed'));
  assert.ok(plan.waypoints.length <= 500);
});

test('point hors sentier : accroche trop loin → ligne droite ; trace toujours continue', async () => {
  const parsed = parseGpx(gpx(zigzag(12)));
  const lines = importTrackLines(parsed, { tolerance: 1 });
  // BRouter accroche les points à 3 m au nord, sauf le point 5, accroché à 100 m (hors sentier).
  const shift = (p, m) => [p.lon, p.lat + m / 111195, 500];
  const route = async (from, to) => {
    const off = (p) => (Math.round((p.lon - 6) / 0.001) === 5 ? 100 : 3);
    return [shift(from, off(from)), shift(to, off(to))];
  };
  const legs = await routeLines(lines, route);
  assert.deepEqual(legs[0].map((l) => (l ? 'r' : 'f')).join(''), 'rrrrffrrrrr');
  const plan = planImport(parsed, { legs, lines });
  // Chaque segment commence et finit sur son point de passage : aucun trou.
  plan.segments.forEach((s, i) => {
    const a = plan.waypoints[i];
    const b = plan.waypoints[i + 1];
    assert.ok(haversine([a.lon, a.lat], s.coordinates[0]) < 0.5);
    assert.ok(haversine([b.lon, b.lat], s.coordinates.at(-1)) < 0.5);
  });
});
