// Import et export GPX 1.1 (lot 10, A-60 à A-66, T-08). Module pur (sans base ni réseau), testé par
// node:test ; la route server/routes/gpx.js s'en sert.
//
// Décisions de Gregory (16/12/2026) :
//   - GPX STANDARD SEUL, sans extension propre à Traceo : au réimport, tout devient segments libres ;
//   - export : AUCUN POI (ils ne sont liés à aucune randonnée depuis le lot 8), seulement les
//     bivouacs des étapes, en wpt marqués <type>bivouac</type> ;
//   - import : un wpt « bivouac » proche d'une fin d'étape y devient le bivouac de l'étape ; tous les
//     autres wpt sont ignorés ;
//   - import d'une trace (trk) : retracée par BRouter paire de points par paire, ligne droite là où
//     BRouter s'en écarte trop (18/12/2026, services/gpx-routing.js), points de passage tous les
//     ~500 m (A-61) ; les trkseg d'une même trk sont mis bout à bout ;
//   - import d'une route (rte) : ses points deviennent des points de passage reliés par des segments
//     routés, calculés par BRouter à l'ouverture de la randonnée.

import { haversine, buildProfile } from '../../public/js/track-stats.js';
import { listStages } from '../../public/js/stages.js';
import { simplify } from './hike-outline.js';
import { parseXml, XmlError, childrenNamed, childNamed, childText, escapeXml } from './xml.js';
import { MAX_WAYPOINTS, MAX_TRACK_POINTS } from '../models/track.js';

export const GPX_FORMATS = Object.freeze(['tracks', 'segments', 'files']);
export const DEFAULT_GPX_FORMAT = 'tracks'; // une trk par jour (A-64, défaut validé le 12/12/2026)
export const BIVOUAC_TYPE = 'bivouac';
export const GPX_CREATOR = 'Traceo';
// Mention obligatoire (A-66).
export const OSM_NOTICE = '© contributeurs OpenStreetMap (ODbL)';
export const ODBL_URL = 'https://opendatacommons.org/licenses/odbl/';

export const IMPORT_SIMPLIFY_M = 5; // Q8
// Import routé par BRouter (18/12/2026) : « chacun des points du GPX doit être retracé » (Gregory) ;
// seuls les points à moins de 1 m de la ligne de leurs voisins (doublons, alignés) sont retirés.
export const IMPORT_ROUTE_SIMPLIFY_M = 1;
export const IMPORT_WAYPOINT_SPACING_M = 500; // Q6 (1 km), ramené à 500 m par Gregory le 18/12/2026
export const BIVOUAC_MATCH_M = 50; // distance d'un wpt « bivouac » à une fin d'étape (choix de Claude)
// Types (ou symboles) reconnus comme bivouac à l'import : celui de l'export Traceo et ceux des
// applications et GPS courants (Garmin : symbole « Campground ») (décision de Gregory, 16/12/2026).
export const BIVOUAC_WPT_TYPES = Object.freeze(['bivouac', 'campground', 'camping', 'camp', 'campsite']);
const isBivouacWpt = (w) => [w.type, w.sym].some((v) => BIVOUAC_WPT_TYPES.includes((v ?? '').trim().toLowerCase()));
const DEFAULT_STAGE_NAME = /^(Étape|Stage) \d+$/;

// ---------------------------------------------------------------------------------------------
// Export

const LABELS = {
  fr: { stage: (n) => `Étape ${n}`, bivouac: 'Bivouac', hike: 'Randonnée' },
  en: { stage: (n) => `Stage ${n}`, bivouac: 'Bivouac', hike: 'Hike' },
};
const labelsFor = (lang) => LABELS[lang] ?? LABELS.fr;

const round = (value, digits) => Number(value.toFixed(digits));

// Points [lon, lat, ele?] d'une suite de segments, sans doublon aux jonctions.
function stagePoints(segments) {
  const points = [];
  for (const s of segments) {
    for (const c of s.coordinates ?? []) {
      const last = points[points.length - 1];
      if (last && last[0] === c[0] && last[1] === c[1]) {
        if (last.length < 3 && c.length > 2 && Number.isFinite(c[2])) last[2] = c[2];
        continue;
      }
      points.push([...c]);
    }
  }
  return points;
}

// Étapes d'une randonnée pour l'export : [{ index, name, note, points, bivouacs: [start, end] }].
// bivouacsById : Map id → bivouac ({ name, description, remarks, elevation }).
export function exportStages(hike, bivouacsById, lang = 'fr') {
  const labels = labelsFor(lang);
  const waypoints = hike.waypoints ?? [];
  const bivouacAt = (i) => {
    const w = waypoints[i];
    if (w?.stop !== 'bivouac' || !w.bivouac) return null;
    const doc = bivouacsById.get(String(w.bivouac));
    return { lat: w.lat, lon: w.lon, name: doc?.name || labels.bivouac, description: doc?.description ?? '', remarks: doc?.remarks ?? '', elevation: doc?.elevation ?? null, id: String(w.bivouac) };
  };
  // Altitudes : celles du profil de Traceo, estimées comprises (lignes droites interpolées), pour
  // que l'appli qui ouvre le fichier montre le même profil et le même D+ (choix 9, Gregory, 16/12/2026).
  const profile = buildProfile(hike.segments ?? []);
  const profilePoints = (stage) => {
    const first = profile.segmentRanges[stage.startWaypoint];
    const last = profile.segmentRanges[stage.endWaypoint - 1];
    if (!first || !last) return stagePoints((hike.segments ?? []).slice(stage.startWaypoint, stage.endWaypoint));
    return profile.points.slice(first.from, last.to + 1).map((p) => (p.elevation === null ? [p.lon, p.lat] : [p.lon, p.lat, p.elevation]));
  };
  return listStages({ waypoints, finalStage: hike.finalStage }).map((stage) => ({
    index: stage.index,
    name: stage.name || labels.stage(stage.index + 1),
    note: stage.note ?? '',
    points: profilePoints(stage),
    start: bivouacAt(stage.startWaypoint),
    end: bivouacAt(stage.endWaypoint),
  }));
}

function trkptXml(p, tag = 'trkpt', indent = '      ') {
  const ele = p.length > 2 && Number.isFinite(p[2]) ? `<ele>${round(p[2], 1)}</ele>` : '';
  return `${indent}<${tag} lat="${round(p[1], 7)}" lon="${round(p[0], 7)}">${ele}</${tag}>`;
}

function wptXml(b) {
  // Remarques en commentaire (cmt), description en desc : les deux reviennent au réimport.
  return [
    `  <wpt lat="${round(b.lat, 7)}" lon="${round(b.lon, 7)}">`,
    Number.isFinite(b.elevation) ? `    <ele>${round(b.elevation, 1)}</ele>` : null,
    `    <name>${escapeXml(b.name)}</name>`,
    b.remarks?.trim() ? `    <cmt>${escapeXml(b.remarks.trim())}</cmt>` : null,
    b.description?.trim() ? `    <desc>${escapeXml(b.description.trim())}</desc>` : null,
    '    <sym>Campground</sym>',
    `    <type>${BIVOUAC_TYPE}</type>`,
    '  </wpt>',
  ].filter(Boolean).join('\n');
}

function documentXml({ name, description, waypoints, body, time }) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<gpx version="1.1" creator="${GPX_CREATOR}" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">`,
    '  <metadata>',
    `    <name>${escapeXml(name)}</name>`,
    description ? `    <desc>${escapeXml(description)}</desc>` : null,
    `    <copyright author="${escapeXml(OSM_NOTICE)}">`,
    `      <license>${ODBL_URL}</license>`,
    '    </copyright>',
    `    <time>${time.toISOString()}</time>`,
    '  </metadata>',
    ...waypoints.map(wptXml),
    body,
    '</gpx>',
    '',
  ].filter((line) => line !== null && line !== '').join('\n');
}

// Bivouacs distincts, dans l'ordre de la trace.
function uniqueBivouacs(list) {
  const seen = new Set();
  return list.filter((b) => b && !seen.has(b.id) && seen.add(b.id));
}

function trkXml(name, note, segmentsPoints) {
  const segs = segmentsPoints.filter((pts) => pts.length).map((pts) => ['    <trkseg>', ...pts.map((p) => trkptXml(p)), '    </trkseg>'].join('\n'));
  return [
    '  <trk>',
    `    <name>${escapeXml(name)}</name>`,
    note ? `    <desc>${escapeXml(note)}</desc>` : null,
    ...segs,
    '  </trk>',
  ].filter((l) => l !== null).join('\n');
}

// Nom de fichier sûr : lettres, chiffres, tirets.
export function fileSlug(text, fallback = 'traceo') {
  const slug = String(text ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || fallback;
}

// Fichiers de l'export : [{ name, content }]. Un seul fichier, sauf format 'files' (un par jour,
// à livrer en ZIP). stage : index d'une étape seule (A-64), ou null pour toute la randonnée.
export function buildGpxFiles(hike, bivouacsById, { format = DEFAULT_GPX_FORMAT, stage = null, lang = 'fr', time = new Date() } = {}) {
  const stages = exportStages(hike, bivouacsById, lang);
  const title = hike.title || labelsFor(lang).hike;
  const base = fileSlug(title);
  const doc = (name, description, list, body) => documentXml({ name, description, waypoints: uniqueBivouacs(list), body, time });

  if (stage !== null) {
    const s = stages[stage];
    if (!s) return null;
    return [{ name: `${base}-${String(stage + 1).padStart(2, '0')}.gpx`, content: doc(`${title} : ${s.name}`, s.note, [s.start, s.end], trkXml(s.name, s.note, [s.points])) }];
  }
  const allBivouacs = stages.flatMap((s) => [s.start, s.end]);
  if (format === 'segments') {
    return [{ name: `${base}.gpx`, content: doc(title, hike.description, allBivouacs, trkXml(title, hike.description, stages.map((s) => s.points))) }];
  }
  if (format === 'files') {
    return stages.map((s) => ({
      name: `${base}-${String(s.index + 1).padStart(2, '0')}.gpx`,
      content: doc(`${title} : ${s.name}`, s.note, [s.start, s.end], trkXml(s.name, s.note, [s.points])),
    }));
  }
  return [{ name: `${base}.gpx`, content: doc(title, hike.description, allBivouacs, stages.map((s) => trkXml(s.name, s.note, [s.points])).join('\n')) }];
}

// ---------------------------------------------------------------------------------------------
// Import

export class GpxError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GpxError';
    this.code = code; // GPX_INVALID, GPX_EMPTY
  }
}

const validLatLon = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

function readPoint(element) {
  const lat = Number(element.attrs.lat);
  const lon = Number(element.attrs.lon);
  if (!validLatLon(lat, lon)) return null;
  const eleText = childText(element, 'ele');
  const ele = eleText === '' ? NaN : Number(eleText);
  return Number.isFinite(ele) ? [lon, lat, ele] : [lon, lat];
}

const pointsOf = (elements) => elements.map(readPoint).filter(Boolean);

// Lecture du fichier : { name, description, tracks, routes, waypoints }. tracks et routes :
// [{ name, description, points: [[lon, lat, ele?]] }], ceux de moins de 2 points écartés.
export function parseGpx(text) {
  let root;
  try {
    root = parseXml(text);
  } catch (err) {
    if (err instanceof XmlError) throw new GpxError('GPX_INVALID', `Fichier GPX illisible : ${err.message}`);
    throw err;
  }
  if (root.name !== 'gpx') throw new GpxError('GPX_INVALID', 'Ce fichier n\'est pas un GPX');
  const metadata = childNamed(root, 'metadata');
  const line = (element, points) => ({ name: childText(element, 'name'), description: childText(element, 'desc'), points });
  const tracks = childrenNamed(root, 'trk')
    // Les trkseg d'une même trace sont mis bout à bout (décision de Gregory, 16/12/2026, Q9).
    .map((trk) => line(trk, childrenNamed(trk, 'trkseg').flatMap((seg) => pointsOf(childrenNamed(seg, 'trkpt')))))
    .filter((t) => t.points.length >= 2);
  const routes = childrenNamed(root, 'rte')
    .map((rte) => line(rte, pointsOf(childrenNamed(rte, 'rtept'))))
    .filter((r) => r.points.length >= 2);
  const waypoints = childrenNamed(root, 'wpt').map((wpt) => {
    const p = readPoint(wpt);
    return p && { lon: p[0], lat: p[1], name: childText(wpt, 'name'), description: childText(wpt, 'desc'), remarks: childText(wpt, 'cmt'), type: childText(wpt, 'type'), sym: childText(wpt, 'sym') };
  }).filter(Boolean);
  return {
    // Logiciel qui a créé le fichier (attribut standard creator) : un export Traceo est fusionné
    // d'office au réimport (choix 12, Gregory, 16/12/2026).
    creator: root.attrs.creator ?? '',
    // Ancien GPX 1.0 : name et desc directement sous gpx.
    name: (metadata && childText(metadata, 'name')) || childText(root, 'name'),
    description: (metadata && childText(metadata, 'desc')) || childText(root, 'desc'),
    tracks,
    routes,
    waypoints,
  };
}

// Douglas-Peucker par tranches de SIMPLIFY_CHUNK points : une trace en zigzag (pire cas, en n²)
// ne peut pas bloquer le serveur ; les bouts de tranches sont gardés (écart négligeable).
const SIMPLIFY_CHUNK = 1000;
function simplifyLine(points, tolerance) {
  if (points.length <= SIMPLIFY_CHUNK) return simplify(points, tolerance);
  const out = [];
  for (let start = 0; start < points.length - 1; start += SIMPLIFY_CHUNK) {
    const part = simplify(points.slice(start, Math.min(points.length, start + SIMPLIFY_CHUNK + 1)), tolerance);
    out.push(...(out.length ? part.slice(1) : part));
  }
  return out;
}

const lineLength = (points) => points.reduce((sum, p, i) => (i ? sum + haversine(points[i - 1], p) : 0), 0);

// Lignes importables du fichier : les traces (trk) si le fichier en a, sinon les routes (rte)
// (choix de Claude : un fichier qui a les deux est le plus souvent un export qui double la trace).
export function importableLines(parsed) {
  if (parsed.tracks.length) return { kind: 'track', lines: parsed.tracks };
  if (parsed.routes.length) return { kind: 'route', lines: parsed.routes };
  return { kind: null, lines: [] };
}

// Résumé pour le choix « fusionner ou une seule » (A-62).
export function linesSummary(lines) {
  return lines.map((l, index) => ({ index, name: l.name, distance: Math.round(lineLength(l.points)) }));
}

// Coupe une ligne en morceaux d'environ spacing mètres (aux sommets existants, sans en créer).
function cutLine(points, spacing) {
  const pieces = [];
  let current = [points[0]];
  let run = 0;
  for (let i = 1; i < points.length; i += 1) {
    run += haversine(points[i - 1], points[i]);
    current.push(points[i]);
    const remaining = i < points.length - 1;
    if (run >= spacing && remaining) {
      pieces.push(current);
      current = [points[i]];
      run = 0;
    }
  }
  pieces.push(current);
  // Dernier morceau très court : rattaché au précédent.
  if (pieces.length > 1 && lineLength(pieces[pieces.length - 1]) < spacing / 4) {
    const tail = pieces.pop();
    pieces[pieces.length - 1].push(...tail.slice(1));
  }
  return pieces;
}

const toLatLon = (p) => ({ lat: p[1], lon: p[0] });

function selectLines(parsed, choice) {
  const { kind, lines: all } = importableLines(parsed);
  if (!kind) throw new GpxError('GPX_EMPTY', 'Le fichier ne contient ni trace ni route');
  const lines = choice === 'all' ? all : [all[choice]].filter(Boolean);
  if (!lines.length) throw new GpxError('GPX_EMPTY', 'Trace choisie introuvable');
  return { kind, lines };
}

// Traces (trk) à importer, simplifiées (~5 m, Q8), relâchées si elles restent au-delà de la limite de
// points : [[lon, lat, ele?], …] par ligne ; null pour un fichier de routes (rte). Ce sont les points
// que l'import route par BRouter, paire par paire (services/gpx-routing.js).
// tolerance : IMPORT_SIMPLIFY_M par défaut ; l'import routé passe IMPORT_ROUTE_SIMPLIFY_M pour garder
// presque tous les points du fichier.
export function importTrackLines(parsed, { choice = 'all', tolerance: start = IMPORT_SIMPLIFY_M } = {}) {
  const { kind, lines } = selectLines(parsed, choice);
  if (kind !== 'track') return null;
  let tolerance = start;
  let simplified = lines.map((l) => simplifyLine(l.points, tolerance));
  while (simplified.reduce((n, pts) => n + pts.length, 0) > MAX_TRACK_POINTS - lines.length * 2) {
    tolerance *= 2;
    simplified = lines.map((l) => simplifyLine(l.points, tolerance));
  }
  return simplified;
}

// Morceaux d'une ligne dont chaque paire de points a été routée (legs[i] : coordonnées BRouter entre
// pts[i] et pts[i + 1], ou null = ligne droite) : une suite de paires de même sorte forme un
// segment (routé ou libre), coupé aussi tous les ~spacing mètres. Le segment routé met bout à bout
// les chemins BRouter ; le segment libre garde les points du fichier.
// Un segment routé commence et finit exactement sur le point du GPX (son point de passage) : BRouter
// accroche les points au sentier, à quelques mètres ; sans ce raccord, la trace serait coupée entre
// un segment routé et la ligne droite voisine (constaté le 18/12/2026).
const SAME_POINT_M = 0.5;
function closePiece(piece, pts) {
  if (!piece?.routed) return;
  const start = pts[piece.from];
  const end = pts[piece.to];
  if (haversine(start, piece.coords[0]) > SAME_POINT_M) piece.coords.unshift([...start]);
  if (haversine(end, piece.coords[piece.coords.length - 1]) > SAME_POINT_M) piece.coords.push([...end]);
}

function routedPieces(pts, legs, spacing) {
  const pieces = [];
  let current = null;
  for (let i = 0; i < legs.length; i += 1) {
    const routed = Boolean(legs[i]);
    const step = routed ? legs[i] : [pts[i], pts[i + 1]];
    if (!current || current.routed !== routed || current.run >= spacing) {
      closePiece(current, pts);
      current = { routed, run: 0, coords: [], end: null, from: i, to: i };
      pieces.push(current);
    }
    current.coords.push(...(current.coords.length ? step.slice(1) : step).map((p) => [...p]));
    current.run += lineLength(step);
    current.end = pts[i + 1];
    current.to = i + 1;
  }
  closePiece(current, pts);
  return pieces;
}

// Plan de la randonnée à créer : { title, description, waypoints, segments, finalStage, bivouacs }.
// choice : 'all' (fusion, une ligne = une étape) ou l'index de la ligne à garder (A-62).
// legs : résultat de routeLines (services/gpx-routing.js) sur lines (importTrackLines), ou null :
// sans routage, la trace est faite de segments libres (lignes droites) coupés tous les ~500 m.
// waypoints[i].bivouacWpt : index dans bivouacs (wpt à rattacher), résolu par la route.
export function planImport(parsed, { choice = 'all', fallbackTitle = '', legs = null, lines: routedLines = null } = {}) {
  const { kind, lines } = selectLines(parsed, choice);

  const waypoints = [];
  const segments = [];
  const stageEnds = []; // index du point qui termine chaque ligne
  const push = (p) => waypoints.push({ ...toLatLon(p), stop: null, stageName: '', stageNote: '' });

  if (kind === 'track') {
    const simplified = (legs && routedLines) || importTrackLines(parsed, { choice });
    // Espacement des points de passage : ~1 km, élargi pour rester sous la limite de 500.
    const total = simplified.reduce((n, pts) => n + lineLength(pts), 0);
    const budget = MAX_WAYPOINTS - lines.length * 2 - 1;
    const spacing = Math.max(IMPORT_WAYPOINT_SPACING_M, total / Math.max(1, budget) * 1.2);
    // Avec le routage, un point de passage s'ajoute à chaque passage routé / ligne droite : au-delà
    // de la limite de 500, les poignées sont espacées davantage ; si les seuls passages la dépassent
    // encore, la trace reste en lignes droites.
    const piecesFor = (gap) => simplified.map((pts, li) => (legs ? routedPieces(pts, legs[li], gap) : null));
    const tooMany = (list) => list.reduce((n, p) => n + (p ? p.length : 0), 0) + lines.length * 2 + 1 > MAX_WAYPOINTS;
    let routedSpacing = spacing;
    let pieces = piecesFor(routedSpacing);
    while (legs && tooMany(pieces) && routedSpacing < total) {
      routedSpacing *= 1.5;
      pieces = piecesFor(routedSpacing);
    }
    if (legs && tooMany(pieces)) pieces = simplified.map(() => null);
    simplified.forEach((pts, li) => {
      const start = pts[0];
      if (!waypoints.length) push(start);
      else {
        const prev = waypoints[waypoints.length - 1];
        // Trou entre deux traces : ligne droite (segment libre).
        if (prev.lat !== start[1] || prev.lon !== start[0]) {
          segments.push({ mode: 'free', status: 'computed', coordinates: [[prev.lon, prev.lat], [start[0], start[1]]] });
          push(start);
        }
      }
      if (pieces[li]) {
        for (const piece of pieces[li]) {
          segments.push({ mode: piece.routed ? 'routed' : 'free', status: 'computed', coordinates: piece.coords });
          push(piece.end);
        }
      } else {
        for (const piece of cutLine(pts, spacing)) {
          segments.push({ mode: 'free', status: 'computed', coordinates: piece.map((p) => [...p]) });
          push(piece[piece.length - 1]);
        }
      }
      stageEnds.push({ index: waypoints.length - 1, line: lines[li] });
    });
  } else {
    // Route : points de passage reliés par des segments routés, à calculer par BRouter (Q7).
    // Le segment porte une ligne droite provisoire (état « à calculer »).
    const budget = MAX_WAYPOINTS;
    lines.forEach((l) => {
      for (const p of l.points) {
        const prev = waypoints[waypoints.length - 1];
        if (prev && prev.lat === p[1] && prev.lon === p[0]) continue;
        if (waypoints.length >= budget) throw new GpxError('GPX_TOO_LARGE', `${MAX_WAYPOINTS} points de passage au plus`);
        if (prev) segments.push({ mode: 'routed', status: 'pending', coordinates: [[prev.lon, prev.lat], [p[0], p[1]]] });
        push(p);
      }
      stageEnds.push({ index: waypoints.length - 1, line: l });
    });
  }
  if (waypoints.length < 2) throw new GpxError('GPX_EMPTY', 'Le fichier ne contient ni trace ni route');

  // Étapes : une ligne = une étape (fusion, A-62) ; nom et note de la ligne.
  const several = stageEnds.length > 1;
  stageEnds.forEach(({ index, line }, i) => {
    const w = waypoints[index];
    const last = i === stageEnds.length - 1;
    if (several) {
      // Un nom par défaut (« Étape 2 », « Stage 2 ») redevient un nom vide, traduit à l'affichage.
      w.stageName = DEFAULT_STAGE_NAME.test(line.name) ? '' : line.name.slice(0, 120);
      w.stageNote = line.description.slice(0, 5000);
      if (!last) w.stop = 'end';
    }
  });
  const finalStage = { name: '', note: '' };
  if (several) {
    const lastWp = waypoints[waypoints.length - 1];
    finalStage.name = lastWp.stageName;
    finalStage.note = lastWp.stageNote;
    lastWp.stageName = '';
    lastWp.stageNote = '';
  }

  // Bivouacs (Q4) : un wpt « bivouac » (type ou symbole de BIVOUAC_WPT_TYPES) à moins de BIVOUAC_MATCH_M d'une fin d'étape (ou du départ)
  // devient le bivouac de ce point ; les autres wpt sont ignorés.
  const bivouacs = [];
  const candidates = parsed.waypoints.filter(isBivouacWpt);
  const stopPoints = [0, ...stageEnds.map((s) => s.index)];
  for (const index of [...new Set(stopPoints)]) {
    const w = waypoints[index];
    let best = null;
    let bestDist = BIVOUAC_MATCH_M;
    for (const c of candidates) {
      const d = haversine([w.lon, w.lat], [c.lon, c.lat]);
      if (d <= bestDist) {
        best = c;
        bestDist = d;
      }
    }
    if (!best) continue;
    const last = index === waypoints.length - 1;
    if (last && w.stop === null) {
      // Le dernier point devient un arrêt : son étape garde son nom et sa note.
      w.stageName = finalStage.name;
      w.stageNote = finalStage.note;
      finalStage.name = '';
      finalStage.note = '';
    }
    w.stop = 'bivouac';
    w.bivouacWpt = bivouacs.length;
    bivouacs.push({ lat: best.lat, lon: best.lon, name: best.name.slice(0, 120), description: best.description.slice(0, 5000), remarks: best.remarks.slice(0, 5000) });
  }

  const chosen = choice === 'all' ? null : lines[0];
  const title = (parsed.name || chosen?.name || (lines.length === 1 ? lines[0].name : '') || fallbackTitle).trim().slice(0, 120);
  return {
    kind,
    title,
    description: (parsed.description || (lines.length === 1 ? lines[0].description : '')).slice(0, 5000),
    waypoints,
    segments,
    finalStage,
    bivouacs,
  };
}
