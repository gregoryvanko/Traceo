// Tests du lot 10 (GPX) sans base : lecture XML, export, import, ZIP.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { parseXml, XmlError } from '../server/services/xml.js';
import { buildGpxFiles, fileSlug, OSM_NOTICE } from '../public/js/gpx-export.js';
import { parseGpx, planImport, appendPlan, appendBudget, importableLines, linesSummary, GpxError } from '../server/services/gpx.js';
import { createZip, crc32 } from '../server/services/zip.js';
import { haversine } from '../public/js/track-stats.js';
import { listStages } from '../public/js/stages.js';

// Ligne droite de n points vers l'est, d'environ step mètres entre deux points.
function line(lon0, lat0, n, step = 20, ele0 = 500) {
  const dLon = step / (111320 * Math.cos((lat0 * Math.PI) / 180));
  return Array.from({ length: n }, (_, i) => [lon0 + i * dLon, lat0 + (i % 2) * 0.0003, ele0 + i]);
}

// Randonnée de 3 étapes : bivouac, fin d'étape simple, arrivée.
function sampleHike() {
  const a = line(5.0, 50.0, 300); // ~6 km
  const b = line(a[a.length - 1][0], 50.0, 200);
  const c = line(b[b.length - 1][0], 50.0, 150);
  const wp = (p, extra = {}) => ({ lat: p[1], lon: p[0], stop: null, bivouac: null, stageName: '', stageNote: '', ...extra });
  return {
    title: 'Tour des « crêtes » & co',
    description: 'Trois jours',
    waypoints: [
      wp(a[0]),
      wp(a[a.length - 1], { stop: 'bivouac', bivouac: 'b1', stageName: 'Jour un', stageNote: 'Montée' }),
      wp(b[b.length - 1], { stop: 'end' }),
      wp(c[c.length - 1]),
    ],
    segments: [
      { mode: 'routed', status: 'computed', coordinates: a },
      { mode: 'free', status: 'computed', coordinates: [a[a.length - 1], ...b.slice(1)] },
      { mode: 'routed', status: 'computed', coordinates: [b[b.length - 1], ...c.slice(1)] },
    ],
    finalStage: { name: '', note: 'Descente' },
  };
}
const bivouacs = new Map([['b1', { name: 'Pré <du> lac', description: 'Plat', remarks: 'Source à 100 m', elevation: 812.4 }]]);

test('XML : éléments, attributs, entités, CDATA, préfixes ; document mal formé refusé', () => {
  const root = parseXml('<?xml version="1.0"?>\n<!-- c --><gpx:gpx a="1 &amp; 2"><x><![CDATA[<b>]]> &lt;y&gt;</x><z/></gpx:gpx>');
  assert.equal(root.name, 'gpx');
  assert.equal(root.attrs.a, '1 & 2');
  assert.equal(root.children[0].text, '<b> <y>');
  assert.equal(root.children[1].name, 'z');
  for (const bad of ['', '<a>', '<a></b>', '<a></a><b/>', 'texte', '<a><b></a></b>']) {
    assert.throws(() => parseXml(bad), XmlError, bad);
  }
});

test('XML : un DOCTYPE avec entités n\'est jamais développé (pas de XXE)', () => {
  const root = parseXml('<!DOCTYPE gpx [<!ENTITY x SYSTEM "file:///etc/passwd">]><gpx><name>&x;</name></gpx>');
  assert.equal(root.children[0].text, '&x;');
});

test('export : une trk par jour (défaut), bivouac en wpt, mention ODbL, texte échappé', () => {
  const [file] = buildGpxFiles(sampleHike(), bivouacs, { lang: 'fr' });
  assert.equal(file.name, 'Tour-des-cretes-co.gpx');
  const gpx = parseGpx(file.content);
  assert.equal(gpx.name, 'Tour des « crêtes » & co');
  assert.equal(gpx.tracks.length, 3);
  assert.deepEqual(gpx.tracks.map((t) => t.name), ['Jour un', 'Étape 2', 'Étape 3']);
  assert.equal(gpx.tracks[0].description, 'Montée');
  assert.equal(gpx.tracks[2].description, 'Descente');
  assert.equal(gpx.waypoints.length, 1);
  const { lon, lat, ...wpt } = gpx.waypoints[0];
  assert.deepEqual(wpt, { name: 'Pré <du> lac', description: 'Plat', remarks: 'Source à 100 m', type: 'bivouac', sym: 'Campground' });
  assert.ok(Math.abs(lat - sampleHike().waypoints[1].lat) < 1e-6 && Math.abs(lon - sampleHike().waypoints[1].lon) < 1e-6);
  assert.match(file.content, new RegExp(`<copyright author="${OSM_NOTICE.replace(/[()]/g, '\\$&')}">`));
  assert.match(file.content, /<ele>812.4<\/ele>/);
  // Pas de point en double à la jonction des segments.
  assert.equal(gpx.tracks[0].points.length, 300);
  assert.equal(gpx.tracks[1].points.length, 200);
});

test('export : altitudes estimées écrites pour les lignes droites (choix 9)', () => {
  const hike = {
    title: 'T', description: '',
    waypoints: [{ lat: 45, lon: 6 }, { lat: 45.01, lon: 6 }, { lat: 45.02, lon: 6 }],
    segments: [
      { mode: 'free', status: 'computed', coordinates: [[6, 45, 100], [6, 45.01]] },
      { mode: 'free', status: 'computed', coordinates: [[6, 45.01], [6, 45.02, 300]] },
    ],
    finalStage: { name: '', note: '' },
  };
  const [file] = buildGpxFiles(hike, new Map());
  const points = parseGpx(file.content).tracks[0].points;
  assert.deepEqual(points.map((p) => Math.round(p[2])), [100, 200, 300]);
});

test('export : une seule trk avec un trkseg par jour, un fichier par jour, une étape seule', () => {
  const [one] = buildGpxFiles(sampleHike(), bivouacs, { format: 'segments' });
  assert.equal((one.content.match(/<trk>/g) ?? []).length, 1);
  assert.equal((one.content.match(/<trkseg>/g) ?? []).length, 3);

  const files = buildGpxFiles(sampleHike(), bivouacs, { format: 'files', lang: 'en' });
  assert.deepEqual(files.map((f) => f.name), ['Tour-des-cretes-co-01.gpx', 'Tour-des-cretes-co-02.gpx', 'Tour-des-cretes-co-03.gpx']);
  // Chaque fichier n'a que les bivouacs de son jour : celui du soir (jour 1), du matin (jour 2).
  assert.deepEqual(files.map((f) => parseGpx(f.content).waypoints.length), [1, 1, 0]);
  assert.equal(parseGpx(files[1].content).tracks[0].name, 'Stage 2');

  const [stage] = buildGpxFiles(sampleHike(), bivouacs, { stage: 2 });
  assert.equal(stage.name, 'Tour-des-cretes-co-03.gpx');
  assert.equal(parseGpx(stage.content).tracks.length, 1);
  assert.equal(buildGpxFiles(sampleHike(), bivouacs, { stage: 3 }), null);
});

test('aller-retour : export (une trk par jour) puis import → randonnée équivalente', () => {
  const hike = sampleHike();
  const [file] = buildGpxFiles(hike, bivouacs);
  const plan = planImport(parseGpx(file.content));
  assert.equal(plan.title, hike.title);
  assert.equal(plan.description, hike.description);
  assert.ok(plan.segments.every((s) => s.mode === 'free' && s.status === 'computed'));
  const stages = listStages(plan);
  assert.equal(stages.length, 3);
  assert.deepEqual(stages.map((s) => s.stop), ['bivouac', 'end', null]);
  // Noms par défaut redevenus vides ; nom et note gardés.
  assert.deepEqual(stages.map((s) => s.name), ['Jour un', '', '']);
  assert.deepEqual(stages.map((s) => s.note), ['Montée', '', 'Descente']);
  assert.equal(plan.bivouacs.length, 1);
  assert.equal(plan.bivouacs[0].name, 'Pré <du> lac');
  assert.equal(plan.bivouacs[0].remarks, 'Source à 100 m');
  // Distance à peu près conservée (simplification à 5 m).
  const dist = (segs) => segs.reduce((sum, s) => sum + s.coordinates.reduce((d, c, i) => (i ? d + haversine(s.coordinates[i - 1], c) : 0), 0), 0);
  assert.ok(Math.abs(dist(plan.segments) - dist(hike.segments)) / dist(hike.segments) < 0.02);
  // Points de passage tous les ~500 m.
  for (const s of plan.segments) assert.ok(dist([s]) < 2000);
  assert.ok(plan.waypoints.length > 10);
});

test('aller-retour : un fichier par jour, la randonnée de chaque jour se réimporte', () => {
  const files = buildGpxFiles(sampleHike(), bivouacs, { format: 'files' });
  const day1 = planImport(parseGpx(files[0].content));
  assert.equal(day1.waypoints[day1.waypoints.length - 1].stop, 'bivouac');
  const day2 = planImport(parseGpx(files[1].content));
  assert.equal(day2.waypoints[0].stop, 'bivouac'); // départ du bivouac de la veille
});

test('import : plusieurs traces → résumé pour choisir ; une seule gardée', () => {
  const gpx = parseGpx(buildGpxFiles(sampleHike(), bivouacs)[0].content);
  const { lines } = importableLines(gpx);
  const summary = linesSummary(lines);
  assert.equal(summary.length, 3);
  assert.ok(summary[0].distance > 5000);
  const plan = planImport(gpx, { choice: 1 });
  assert.equal(listStages(plan).length, 1);
  assert.equal(plan.title, 'Tour des « crêtes » & co');
});

test('import : trkseg mis bout à bout, wpt ordinaires ignorés, nom de fichier en secours', () => {
  const pts = line(6, 45, 100);
  const seg = (list) => `<trkseg>${list.map((p) => `<trkpt lat="${p[1]}" lon="${p[0]}"/>`).join('')}</trkseg>`;
  const text = `<gpx version="1.1"><wpt lat="45" lon="6"><name>Source</name><type>water</type></wpt><trk>${seg(pts.slice(0, 50))}${seg(pts.slice(50))}</trk></gpx>`;
  const plan = planImport(parseGpx(text), { fallbackTitle: 'ma-trace' });
  assert.equal(plan.title, 'ma-trace');
  assert.equal(listStages(plan).length, 1);
  assert.equal(plan.bivouacs.length, 0);
  assert.ok(plan.waypoints.every((w) => w.stop === null));
  // Sans altitude dans le fichier : coordonnées à 2 valeurs.
  assert.equal(plan.segments[0].coordinates[0].length, 2);
});

test('import : wpt de camping (type ou symbole Garmin) reconnus comme bivouacs', () => {
  const pts = line(6, 45, 100);
  const end = pts.at(-1);
  const trk = `<trk><trkseg>${pts.map((p) => `<trkpt lat="${p[1]}" lon="${p[0]}"/>`).join('')}</trkseg></trk>`;
  for (const mark of ['<type>Camping</type>', '<sym>Campground</sym>', '<type>campsite</type>']) {
    const plan = planImport(parseGpx(`<gpx><wpt lat="${end[1]}" lon="${end[0]}"><name>Nuit</name>${mark}</wpt>${trk}</gpx>`));
    assert.equal(plan.waypoints.at(-1).stop, 'bivouac', mark);
    assert.equal(plan.bivouacs[0].name, 'Nuit');
  }
  const none = planImport(parseGpx(`<gpx><wpt lat="${end[1]}" lon="${end[0]}"><type>Parking</type></wpt>${trk}</gpx>`));
  assert.equal(none.bivouacs.length, 0);
});

test('import : une route devient des segments routés à calculer', () => {
  const text = '<gpx><rte><name>R</name><rtept lat="45" lon="6"/><rtept lat="45.01" lon="6.01"/><rtept lat="45.02" lon="6"/></rte></gpx>';
  const plan = planImport(parseGpx(text));
  assert.equal(plan.kind, 'route');
  assert.equal(plan.waypoints.length, 3);
  assert.ok(plan.segments.every((s) => s.mode === 'routed' && s.status === 'pending'));
  assert.equal(plan.title, 'R');
});

test('import : trace très dense simplifiée, limites de points respectées', () => {
  // 120 000 points à 1 m (120 km) : au-delà des 100 000 points de trace avant simplification.
  const dense = line(5, 44, 120000, 1);
  const plan = planImport({ name: 'Montre', description: '', tracks: [{ name: '', description: '', points: dense }], routes: [], waypoints: [] });
  const points = plan.segments.reduce((n, s) => n + s.coordinates.length, 0);
  assert.ok(points < 100000);
  assert.ok(plan.waypoints.length <= 500);
});

test('import : fichier invalide, pas un GPX, sans trace', () => {
  assert.throws(() => parseGpx('<gpx><trk>'), (e) => e instanceof GpxError && e.code === 'GPX_INVALID');
  assert.throws(() => parseGpx('<kml></kml>'), (e) => e instanceof GpxError && e.code === 'GPX_INVALID');
  assert.throws(() => planImport(parseGpx('<gpx><wpt lat="1" lon="2"/></gpx>')), (e) => e.code === 'GPX_EMPTY');
  assert.throws(() => planImport(parseGpx('<gpx><trk><trkseg><trkpt lat="1" lon="2"/></trkseg></trk></gpx>')), (e) => e.code === 'GPX_EMPTY');
  assert.throws(() => planImport(parseGpx('<gpx><trk><trkseg><trkpt lat="91" lon="2"/><trkpt lat="x" lon="2"/></trkseg></trk></gpx>')), (e) => e.code === 'GPX_EMPTY');
});

test('nom de fichier sûr', () => {
  assert.equal(fileSlug('Été à l\'Alpe d\'Huez !'), 'Ete-a-l-Alpe-d-Huez');
  assert.equal(fileSlug('***'), 'traceo');
});

test('ZIP : archive lisible (en-têtes, CRC, contenu décompressé)', () => {
  const zip = createZip([{ name: 'a.gpx', content: 'bonjour' }, { name: 'é.gpx', content: 'x'.repeat(1000) }]);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 10), 2);
  // Premier fichier.
  const nameLen = zip.readUInt16LE(26);
  const size = zip.readUInt32LE(18);
  const data = inflateRawSync(zip.subarray(30 + nameLen, 30 + nameLen + size));
  assert.equal(data.toString(), 'bonjour');
  assert.equal(zip.readUInt32LE(14), crc32(Buffer.from('bonjour')));
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});

// Étape supplémentaire (demande de Gregory, 18/12/2026).
test('appendPlan : fin existante → fin d\'étape, raccord, nom de l\'étape, bivouac du départ', () => {
  const existing = {
    waypoints: [{ lat: 45, lon: 6, stop: null, stageName: '', stageNote: '' }, { lat: 45, lon: 6.01, stop: null, stageName: '', stageNote: '' }],
    segments: [{ mode: 'free', status: 'computed', coordinates: [[6, 45, 400], [6.005, 45, 450], [6.01, 45, 500]] }],
    finalStage: { name: 'Montée', note: 'Belle vue' },
  };
  const gpx = (lon) => `<gpx><wpt lat="45" lon="${lon}"><name>Pré</name><type>bivouac</type></wpt><trk><name>Descente</name><trkseg><trkpt lat="45" lon="${lon}"/><trkpt lat="45" lon="${lon + 0.005}"/><trkpt lat="45" lon="${lon + 0.01}"/></trkseg></trk></gpx>`;

  // Départ confondu avec la fin (≤ 50 m) : pas de raccord, le bivouac du départ va à la coupure.
  const near = planImport(parseGpx(gpx(6.0102)));
  const joined = appendPlan(existing, near, { stageName: near.title });
  assert.equal(joined.waypoints.length, 2 + near.waypoints.length - 1);
  assert.equal(joined.segments.length, joined.waypoints.length - 1);
  assert.deepEqual(joined.segments[1].coordinates[0], [6.01, 45, 500]);
  assert.equal(joined.waypoints[1].stop, 'bivouac');
  assert.equal(joined.waypoints[1].bivouacWpt, 0);
  assert.equal(joined.waypoints[1].stageName, 'Montée');
  assert.equal(joined.waypoints[1].stageNote, 'Belle vue');
  assert.deepEqual(joined.finalStage, { name: 'Descente', note: '' });
  assert.equal(listStages(joined).length, 2);
  assert.equal(existing.waypoints[1].stop, null); // la trace reçue n'est pas modifiée

  // Départ éloigné : ligne droite, point simple, bivouac du départ ignoré.
  const far = planImport(parseGpx(gpx(6.05)));
  const linked = appendPlan(existing, far, { stageName: far.title });
  assert.equal(linked.waypoints[1].stop, 'end');
  assert.equal(linked.segments[1].coordinates.length, 2);
  assert.equal(linked.segments[1].mode, 'jump');
  assert.equal(linked.waypoints[2].stop, null);
  assert.equal(linked.waypoints[2].bivouacWpt, undefined);

  // Trace vide : le plan tel quel.
  assert.equal(appendPlan({ waypoints: [], segments: [] }, far).waypoints.length, far.waypoints.length);
  // Budgets : la place restante.
  assert.deepEqual(appendBudget(existing), { waypointBudget: 497, pointBudget: 99995 });
});

test('export : un saut sépare deux trkseg', () => {
  const hike = {
    title: 'Saut',
    waypoints: [{ lat: 45, lon: 6 }, { lat: 45, lon: 6.01 }, { lat: 45.2, lon: 6.5 }, { lat: 45.2, lon: 6.51 }],
    segments: [
      { mode: 'free', status: 'computed', coordinates: [[6, 45, 1000], [6.01, 45, 1100]] },
      { mode: 'jump', status: 'computed', coordinates: [[6.01, 45], [6.5, 45.2]] },
      { mode: 'free', status: 'computed', coordinates: [[6.5, 45.2, 400], [6.51, 45.2, 450]] },
    ],
  };
  const [file] = buildGpxFiles(hike, new Map());
  assert.equal(file.content.match(/<trkseg>/g).length, 2);
  assert.equal(file.content.match(/<trkpt /g).length, 4);
});

test('import : trou entre deux traces = saut ; un saut exporté par Traceo reste un saut', () => {
  const pts = (lon, lat) => Array.from({ length: 30 }, (_, i) => `<trkpt lat="${lat}" lon="${(lon + i * 0.001).toFixed(4)}"><ele>${500 + i}</ele></trkpt>`).join('');
  const two = parseGpx(`<gpx><trk><name>A</name><trkseg>${pts(6, 45)}</trkseg></trk><trk><name>B</name><trkseg>${pts(6.2, 45.1)}</trkseg></trk></gpx>`);
  const plan = planImport(two);
  assert.equal(plan.segments.filter((s) => s.mode === 'jump').length, 1);

  // Aller-retour : export d'une randonnée avec un saut, puis réimport.
  const hike = {
    title: 'Saut',
    waypoints: [{ lat: 45, lon: 6 }, { lat: 45, lon: 6.01 }, { lat: 45.2, lon: 6.5 }, { lat: 45.2, lon: 6.51 }],
    segments: [
      { mode: 'free', status: 'computed', coordinates: [[6, 45, 1000], [6.005, 45.001, 1050], [6.01, 45, 1100]] },
      { mode: 'jump', status: 'computed', coordinates: [[6.01, 45], [6.5, 45.2]] },
      { mode: 'free', status: 'computed', coordinates: [[6.5, 45.2, 400], [6.505, 45.201, 420], [6.51, 45.2, 450]] },
    ],
  };
  for (const format of ['tracks', 'segments']) {
    const [file] = buildGpxFiles(hike, new Map(), { format });
    const back = planImport(parseGpx(file.content));
    assert.deepEqual(back.segments.map((s) => s.mode), ['free', 'jump', 'free'], format);
  }
  // Un autre logiciel : trkseg mis bout à bout (Q9), pas de saut.
  const other = parseGpx(`<gpx creator="Montre"><trk><trkseg>${pts(6, 45)}</trkseg><trkseg>${pts(6.2, 45.1)}</trkseg></trk></gpx>`);
  assert.equal(planImport(other).segments.filter((s) => s.mode === 'jump').length, 0);
});
