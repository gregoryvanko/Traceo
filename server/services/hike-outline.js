// Contour d'une randonnée : emprise (ouest, sud, est, nord) et trace simplifiée, gardés avec la
// randonnée pour afficher sur la carte les traces de la zone visible sans charger toute la
// géométrie (demande de Gregory, 15/12/2026 : à partir du zoom 12, les traces des randonnées dont
// une partie passe dans la zone visible). Module pur, testé par node:test.
//
// Coordonnées en [lon, lat] (ordre GeoJSON, comme les segments). L'antiméridien n'est pas géré :
// une randonnée qui le traverserait aurait une emprise faisant le tour du monde (sans gravité).

// Tolérance de la simplification, en mètres : au zoom 12, un pixel vaut 25 à 40 m en Europe ;
// 10 m garde la forme jusqu'au zoom 15 environ (validé par Gregory, 15/12/2026, avec 200 traces au plus).
export const OUTLINE_TOLERANCE_M = 10;

const EARTH_RADIUS = 6371000;
const RAD = Math.PI / 180;

// Points de la trace dans l'ordre, sans doublon aux jonctions des segments.
export function trackLine(segments) {
  const line = [];
  for (const segment of segments ?? []) {
    for (const c of segment.coordinates ?? []) {
      const point = [c[0], c[1]];
      const last = line[line.length - 1];
      if (!last || last[0] !== point[0] || last[1] !== point[1]) line.push(point);
    }
  }
  return line;
}

// Douglas-Peucker itératif, sur une projection équirectangulaire locale (en mètres).
export function simplify(line, tolerance = OUTLINE_TOLERANCE_M) {
  if (line.length <= 2) return line.slice();
  const cos = Math.cos(line[0][1] * RAD);
  const xy = line.map(([lon, lat]) => [lon * RAD * cos * EARTH_RADIUS, lat * RAD * EARTH_RADIUS]);
  const keep = new Uint8Array(line.length);
  keep[0] = 1;
  keep[line.length - 1] = 1;
  const stack = [[0, line.length - 1]];
  const tol2 = tolerance * tolerance;
  while (stack.length) {
    const [from, to] = stack.pop();
    const [ax, ay] = xy[from];
    const [bx, by] = xy[to];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1;
    let worstDist = tol2;
    for (let i = from + 1; i < to; i += 1) {
      const [px, py] = xy[i];
      let d2;
      if (len2 === 0) {
        d2 = (px - ax) ** 2 + (py - ay) ** 2;
      } else {
        const u = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
        d2 = (px - ax - u * dx) ** 2 + (py - ay - u * dy) ** 2;
      }
      if (d2 > worstDist) {
        worstDist = d2;
        worst = i;
      }
    }
    if (worst > 0) {
      keep[worst] = 1;
      stack.push([from, worst], [worst, to]);
    }
  }
  return line.filter((_, i) => keep[i]);
}

// Trace longue simplifiée par tranches : une trace en zigzag (pire cas, en n²) ne peut pas bloquer le
// serveur ; les bouts de tranches sont gardés (écart négligeable).
const SIMPLIFY_CHUNK = 1000;
export function simplifyLine(points, tolerance = OUTLINE_TOLERANCE_M) {
  if (points.length <= SIMPLIFY_CHUNK) return simplify(points, tolerance);
  const out = [];
  for (let start = 0; start < points.length - 1; start += SIMPLIFY_CHUNK) {
    const part = simplify(points.slice(start, Math.min(points.length, start + SIMPLIFY_CHUNK + 1)), tolerance);
    out.push(...(out.length ? part.slice(1) : part));
  }
  return out;
}

// Contour à enregistrer : null pour une randonnée sans trace.
export function hikeOutline(segments) {
  const line = trackLine(segments);
  if (line.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const [lon, lat] of line) {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  const round = (v) => Math.round(v * 1e6) / 1e6;
  return { west, south, east, north, line: simplifyLine(line).map(([lon, lat]) => [round(lon), round(lat)]) };
}

const inside = ([lon, lat], b) => lon >= b.west && lon <= b.east && lat >= b.south && lat <= b.north;

// Le segment [p, q] coupe-t-il le rectangle ? (Liang-Barsky)
function segmentCrosses(p, q, b) {
  let t0 = 0;
  let t1 = 1;
  const dx = q[0] - p[0];
  const dy = q[1] - p[1];
  const edges = [[-dx, p[0] - b.west], [dx, b.east - p[0]], [-dy, p[1] - b.south], [dy, b.north - p[1]]];
  for (const [pk, qk] of edges) {
    if (pk === 0) {
      if (qk < 0) return false;
    } else {
      const r = qk / pk;
      if (pk < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return true;
}

// Une partie de la trace passe-t-elle dans la zone visible ?
export function lineCrossesBbox(line, bbox) {
  if (!line?.length) return false;
  if (line.length === 1) return inside(line[0], bbox);
  for (let i = 1; i < line.length; i += 1) {
    if (segmentCrosses(line[i - 1], line[i], bbox)) return true;
  }
  return false;
}
