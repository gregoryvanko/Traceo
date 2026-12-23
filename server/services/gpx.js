// Import GPX 1.1 (lot 10, A-60 à A-63, T-08). Module pur (sans base ni réseau), testé par node:test ;
// server/routes/hikes.js s'en sert. L'export est dans public/js/gpx-export.js, partagé avec le
// navigateur (lot C1-6).
//
// Décisions de Gregory (16/12/2026) :
//   - GPX standard seul : au réimport d'un export Traceo, tout devient segments libres ;
//   - import : un wpt « bivouac » proche d'une fin d'étape y devient le bivouac de l'étape ; tous les
//     autres wpt sont ignorés ;
//   - import d'une trace (trk) : simplifiée à ~5 m, puis coupée en points de passage tous les ~1 km,
//     segments libres gardant la géométrie (A-61) ; les trkseg d'une même trk sont mis bout à bout ;
//   - import d'une route (rte) : ses points deviennent des points de passage reliés par des segments
//     routés, calculés par BRouter à l'ouverture de la randonnée.

import { GPX_CREATOR } from '../../public/js/gpx-export.js';
import { haversine } from '../../public/js/track-stats.js';
import { simplify } from './hike-outline.js';
import { parseXml, XmlError, childrenNamed, childNamed, childText } from './xml.js';
import { MAX_WAYPOINTS, MAX_TRACK_POINTS } from '../models/track.js';

export const IMPORT_SIMPLIFY_M = 5; // Q8
export const IMPORT_WAYPOINT_SPACING_M = 500; // Q6 (1 km), ramené à 500 m par Gregory le 18/12/2026
export const BIVOUAC_MATCH_M = 50; // distance d'un wpt « bivouac » à une fin d'étape (choix de Claude)
// Types (ou symboles) reconnus comme bivouac à l'import : celui de l'export Traceo et ceux des
// applications et GPS courants (Garmin : symbole « Campground ») (décision de Gregory, 16/12/2026).
export const BIVOUAC_WPT_TYPES = Object.freeze(['bivouac', 'campground', 'camping', 'camp', 'campsite']);
const isBivouacWpt = (w) => [w.type, w.sym].some((v) => BIVOUAC_WPT_TYPES.includes((v ?? '').trim().toLowerCase()));
const DEFAULT_STAGE_NAME = /^(Étape|Stage) \d+$/;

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
    // parts : les trkseg séparés, pour retrouver les sauts d'un export Traceo (Gregory, 18/12/2026).
    .map((trk) => {
      const parts = childrenNamed(trk, 'trkseg').map((seg) => pointsOf(childrenNamed(seg, 'trkpt'))).filter((pts) => pts.length);
      return { ...line(trk, parts.flat()), parts };
    })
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

// trkseg d'une trace exportée par Traceo → portions : deux trkseg qui se touchent (même point, comme
// deux jours du format « segments ») sont recollés ; sinon un saut les sépare.
function jumpParts(parts) {
  const out = [];
  for (const pts of parts) {
    const prev = out[out.length - 1];
    const last = prev?.[prev.length - 1];
    if (last && last[0] === pts[0][0] && last[1] === pts[0][1]) prev.push(...pts.slice(1));
    else out.push([...pts]);
  }
  return out.filter((pts) => pts.length >= 2);
}

// Plan de la randonnée à créer : { title, description, waypoints, segments, finalStage, bivouacs }.
// choice : 'all' (fusion, une ligne = une étape) ou l'index de la ligne à garder (A-62).
// waypoints[i].bivouacWpt : index dans bivouacs (wpt à rattacher), résolu par la route.
// waypointBudget / pointBudget : place laissée par la trace existante quand le GPX est ajouté en
// étape supplémentaire (appendPlan) ; par défaut, les limites d'une randonnée entière.
export function planImport(parsed, { choice = 'all', fallbackTitle = '', waypointBudget = MAX_WAYPOINTS, pointBudget = MAX_TRACK_POINTS } = {}) {
  const { kind, lines: all } = importableLines(parsed);
  if (!kind) throw new GpxError('GPX_EMPTY', 'Le fichier ne contient ni trace ni route');
  const lines = choice === 'all' ? all : [all[choice]].filter(Boolean);
  if (!lines.length) throw new GpxError('GPX_EMPTY', 'Trace choisie introuvable');

  const waypoints = [];
  const segments = [];
  const stageEnds = []; // index du point qui termine chaque ligne
  const push = (p) => waypoints.push({ ...toLatLon(p), stop: null, stageName: '', stageNote: '' });

  if (kind === 'track') {
    // Portions de chaque ligne, séparées par un saut : les trkseg d'un export Traceo qui ne se
    // touchent pas (un saut y sépare deux trkseg, Gregory, 18/12/2026) ; ailleurs, les trkseg sont
    // mis bout à bout (Q9).
    const traceo = parsed.creator === GPX_CREATOR;
    const portions = lines.map((l) => (traceo && l.parts?.length ? jumpParts(l.parts) : [l.points]));
    const count = portions.reduce((n, ps) => n + ps.length, 0);
    // Simplification (~5 m), relâchée si la trace reste au-delà de la limite de points.
    let tolerance = IMPORT_SIMPLIFY_M;
    const simplifyAll = () => portions.map((ps) => ps.map((pts) => simplifyLine(pts, tolerance)));
    let simplified = simplifyAll();
    const pointsIn = () => simplified.reduce((n, ps) => n + ps.reduce((m, pts) => m + pts.length, 0), 0);
    while (pointsIn() > pointBudget - count * 2) {
      tolerance *= 2;
      simplified = simplifyAll();
    }
    // Espacement des points de passage : ~1 km, élargi pour rester sous la limite de 500.
    const total = simplified.reduce((n, ps) => n + ps.reduce((m, pts) => m + lineLength(pts), 0), 0);
    const budget = waypointBudget - count * 2 - 1;
    const spacing = Math.max(IMPORT_WAYPOINT_SPACING_M, total / Math.max(1, budget) * 1.2);
    simplified.forEach((ps, li) => {
      for (const pts of ps) {
        const start = pts[0];
        if (!waypoints.length) push(start);
        else {
          const prev = waypoints[waypoints.length - 1];
          // Trou entre deux traces, ou saut d'un export Traceo : SAUT, hors distance et D+
          // (Gregory, 18/12/2026, qui remplace la ligne droite comptée).
          if (prev.lat !== start[1] || prev.lon !== start[0]) {
            segments.push({ mode: 'jump', status: 'computed', coordinates: [[prev.lon, prev.lat], [start[0], start[1]]] });
            push(start);
          }
        }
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
    const budget = waypointBudget;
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

// ---- Étape supplémentaire (demande de Gregory, 18/12/2026) --------------------------------------

// Distance sous laquelle le départ du GPX est confondu avec la fin de la trace existante : pas de
// ligne droite de raccord, et un wpt « bivouac » du départ devient le bivouac de la coupure.
export const APPEND_JOIN_M = BIVOUAC_MATCH_M;

// Place laissée par une trace existante pour le GPX ajouté (points de passage, points de trace) ;
// un point de passage de plus pour l'éventuel raccord.
export function appendBudget(existing) {
  const points = (existing.segments ?? []).reduce((n, s) => n + s.coordinates.length, 0);
  return {
    waypointBudget: MAX_WAYPOINTS - (existing.waypoints ?? []).length - 1,
    pointBudget: MAX_TRACK_POINTS - points - 2,
  };
}

// Ajoute le plan d'un GPX (planImport) à la fin d'une trace existante { waypoints, segments,
// finalStage } : la fin de la trace devient une fin d'étape (sauf si c'est déjà un arrêt), le GPX
// forme une ou plusieurs étapes de plus. Départ du GPX à plus de APPEND_JOIN_M : raccord par un
// saut (ligne droite hors distance et D+). Renvoie
// { waypoints, segments, finalStage, bivouacs } ; les bivouacs du GPX restent à résoudre
// (bivouacWpt), comme pour un import. Trace existante vide : le plan tel quel.
export function appendPlan(existing, plan, { stageName = '' } = {}) {
  const old = existing.waypoints ?? [];
  // Une seule étape ajoutée : elle prend le nom de la trace du GPX (sinon « Étape N »).
  // Nom de l'étape : sur le dernier point s'il est un arrêt, sinon dans finalStage (comme partout).
  const added = plan.waypoints.map((w) => ({ ...w }));
  const end = added[added.length - 1];
  let planFinal = plan.finalStage;
  const single = !added.some((w, i) => w.stop && i > 0 && i < added.length - 1);
  if (single && stageName) {
    if (end.stop && !end.stageName) end.stageName = stageName.slice(0, 120);
    else if (!end.stop && !planFinal.name) planFinal = { ...planFinal, name: stageName.slice(0, 120) };
  }
  if (!old.length) return { waypoints: added, segments: plan.segments, finalStage: planFinal, bivouacs: plan.bivouacs };

  const waypoints = old.map((w) => ({ ...w }));
  const segments = [...(existing.segments ?? [])];
  const last = waypoints[waypoints.length - 1];
  const finalStage = existing.finalStage ?? { name: '', note: '' };
  const start = added[0];
  const joined = haversine([last.lon, last.lat], [start.lon, start.lat]) <= APPEND_JOIN_M;

  // Fin de la trace existante = fin d'étape ; elle garde le nom et la note de la dernière étape.
  if (!last.stop) {
    last.stop = 'end';
    last.stageName = finalStage.name ?? '';
    last.stageNote = finalStage.note ?? '';
  }
  // Bivouac du GPX posé au départ : il devient celui de la coupure si les deux points se touchent
  // et que la fin existante n'a pas déjà son bivouac.
  if (start.bivouacWpt !== undefined && joined && last.stop !== 'bivouac') {
    last.stop = 'bivouac';
    last.bivouacWpt = start.bivouacWpt;
  }

  if (joined) {
    // Départ du GPX confondu avec la fin : son premier segment part de la fin existante.
    added.shift();
    const [first, ...rest] = plan.segments;
    const joint = segments.at(-1)?.coordinates.at(-1) ?? [last.lon, last.lat]; // avec son altitude
    if (first) segments.push({ ...first, coordinates: [[...joint], ...first.coordinates.slice(1)] });
    segments.push(...rest);
  } else {
    // Raccord = SAUT (transport…), hors distance et D+ (choix de Claude, à valider, 18/12/2026).
    segments.push({ mode: 'jump', status: 'computed', coordinates: [[last.lon, last.lat], [start.lon, start.lat]] });
    // Le départ du GPX n'est pas un arrêt : son bivouac éventuel est ignoré.
    delete start.bivouacWpt;
    start.stop = null;
    segments.push(...plan.segments);
  }
  waypoints.push(...added);
  return { waypoints, segments, finalStage: planFinal, bivouacs: plan.bivouacs };
}
