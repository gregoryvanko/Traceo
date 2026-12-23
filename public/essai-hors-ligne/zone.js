// Tuiles à emporter : celles qui touchent l'enveloppe de la trace élargie de 200 m
// (décision de Gregory, 23/12/2026). Module pur, sans DOM.

export const MARGIN = 200;
const DEG = Math.PI / 180;
const EARTH = 6_371_000;

export const tileOf = (lat, lng, z) => [
  Math.floor(((lng + 180) / 360) * 2 ** z),
  Math.floor(((1 - Math.asinh(Math.tan(lat * DEG)) / Math.PI) / 2) * 2 ** z),
];
const lngOf = (x, z) => (x / 2 ** z) * 360 - 180;
const latOf = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / DEG;

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

// Enveloppe convexe (chaîne monotone d'Andrew), dans le sens inverse des aiguilles d'une montre.
export function hullOf(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const chain = [];
    for (const p of list) {
      while (chain.length > 1 && cross(chain.at(-2), chain.at(-1), p) <= 0) chain.pop();
      chain.push(p);
    }
    return chain.slice(0, -1);
  };
  const hull = [...half(sorted), ...half(sorted.reverse())];
  return hull.length ? hull : [points[0]];
}

function segmentDistance(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

// Deux polygones convexes se touchent si aucun de leurs côtés ne les sépare ; sinon, leur distance
// est celle d'un sommet de l'un à un côté de l'autre.
function convexDistance(a, b) {
  const edges = (poly) => poly.map((p, i) => [p, poly[(i + 1) % poly.length]]);
  const separated = [[a, b], [b, a]].some(([one, other]) => edges(one)
    .some(([p, q]) => other.every((r) => cross(p, q, r) < 0)));
  if (!separated) return 0;
  return Math.min(
    ...a.flatMap((p) => edges(b).map(([q, r]) => segmentDistance(p, q, r))),
    ...b.flatMap((p) => edges(a).map(([q, r]) => segmentDistance(p, q, r))),
  );
}

// points : [lat, lng]. Renvoie les tuiles [z, x, y], du zoom minZoom au zoom maxZoom.
export function tilesOf(points, minZoom, maxZoom, margin = MARGIN) {
  const lat0 = points[0][0];
  const scale = Math.cos(lat0 * DEG);
  const plane = (lat, lng) => [lng * DEG * EARTH * scale, lat * DEG * EARTH];
  const hull = hullOf(points.map(([lat, lng]) => plane(lat, lng)));
  const lats = points.map((p) => p[0]);
  const lngs = points.map((p) => p[1]);
  const dLat = margin / EARTH / DEG;
  const dLng = dLat / scale;
  const tiles = [];
  for (let z = minZoom; z <= maxZoom; z += 1) {
    const [x0, y0] = tileOf(Math.max(...lats) + dLat, Math.min(...lngs) - dLng, z);
    const [x1, y1] = tileOf(Math.min(...lats) - dLat, Math.max(...lngs) + dLng, z);
    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) {
        const [w, e, n, s] = [lngOf(x, z), lngOf(x + 1, z), latOf(y, z), latOf(y + 1, z)];
        const square = [plane(s, w), plane(s, e), plane(n, e), plane(n, w)];
        if (convexDistance(hull, square) <= margin) tiles.push([z, x, y]);
      }
    }
  }
  return tiles;
}
