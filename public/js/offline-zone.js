// Zone emportée avec une randonnée hors ligne (lot C1-5, C-02, C-03) : la surface que la trace entoure
// (enveloppe convexe) élargie de 200 m (décision de Gregory, 23/12/2026). Tuiles de la carte qui la
// touchent, et test des bivouacs et POI. Module pur, sans DOM, utilisé par le serveur et testé.

export const MARGIN = 200; // mètres
// Zooms emportés : 14 est le dernier des données ; sous le zoom 7, la carte est vide sans réseau (H-C12).
export const MIN_ZOOM = 7;
export const MAX_ZOOM = 14;

const DEG = Math.PI / 180;
const EARTH = 6_371_000;

const lngOf = (x, z) => (x / 2 ** z) * 360 - 180;
const latOf = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / DEG;

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

// Enveloppe convexe (chaîne monotone d'Andrew), dans le sens inverse des aiguilles d'une montre.
function hullOf(points) {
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

const edges = (polygon) => polygon.map((p, i) => [p, polygon[(i + 1) % polygon.length]]);

// Deux polygones convexes se touchent si aucun de leurs côtés ne les sépare ; sinon, leur distance est
// celle d'un sommet de l'un à un côté de l'autre.
function convexDistance(a, b) {
  const separated = [[a, b], [b, a]].some(([one, other]) => edges(one)
    .some(([p, q]) => other.every((r) => cross(p, q, r) < 0)));
  if (!separated) return 0;
  return Math.min(
    ...a.flatMap((p) => edges(b).map(([q, r]) => segmentDistance(p, q, r))),
    ...b.flatMap((p) => edges(a).map(([q, r]) => segmentDistance(p, q, r))),
  );
}

// points : [[lat, lon]…], au moins un. Renvoie :
//   bbox : { west, south, east, north }, marge comprise ;
//   contains({ lat, lon }) : le point est dans la zone ;
//   tiles(limit) : tuiles [z, x, y] à emporter, du zoom le plus faible au plus fort ; null au-delà de limit.
export function zoneOf(points, margin = MARGIN) {
  const scale = Math.cos(points[0][0] * DEG);
  const plane = (lat, lon) => [lon * DEG * EARTH * scale, lat * DEG * EARTH];
  const hull = hullOf(points.map(([lat, lon]) => plane(lat, lon)));
  const touches = (polygon) => convexDistance(hull, polygon) <= margin;

  let [south, west, north, east] = [90, 180, -90, -180];
  for (const [lat, lon] of points) {
    south = Math.min(south, lat);
    north = Math.max(north, lat);
    west = Math.min(west, lon);
    east = Math.max(east, lon);
  }
  const dLat = margin / EARTH / DEG;
  const dLon = dLat / scale;

  function tileTouches([z, x, y]) {
    const [w, e, n, s] = [lngOf(x, z), lngOf(x + 1, z), latOf(y, z), latOf(y + 1, z)];
    return touches([plane(s, w), plane(s, e), plane(n, e), plane(n, w)]);
  }

  // Une tuile qui touche la zone est toujours dans une tuile plus large qui la touche aussi : on descend
  // de zoom en zoom, sans jamais parcourir toute l'emprise.
  function tiles(limit = Infinity) {
    const kept = [];
    let level = [[0, 0, 0]];
    for (let z = 0; ; z += 1) {
      if (z >= MIN_ZOOM) kept.push(...level);
      if (kept.length > limit) return null;
      if (z === MAX_ZOOM) return kept;
      level = level
        .flatMap(([, x, y]) => [[z + 1, 2 * x, 2 * y], [z + 1, 2 * x + 1, 2 * y], [z + 1, 2 * x, 2 * y + 1], [z + 1, 2 * x + 1, 2 * y + 1]])
        .filter(tileTouches);
    }
  }

  return {
    bbox: { west: west - dLon, south: south - dLat, east: east + dLon, north: north + dLat },
    contains: ({ lat, lon }) => touches([plane(lat, lon)]),
    tiles,
  };
}
