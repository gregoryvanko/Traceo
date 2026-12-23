// Place d'une position GPS sur une trace (lot C1-4, C-13), sans DOM, testé par node:test.
//
// - Au-delà de FAR_METERS de la trace, la position n'y est plus placée (« loin de la trace »).
// - Une trace qui se recoupe ou revient sur ses pas passe plusieurs fois au même endroit : on retient
//   le passage le plus proche de la dernière position connue sur la trace ; au départ, le premier
//   passage (plan C1, Q14, validé par Gregory, 23/12/2026).

export const FAR_METERS = 100;
// Deux passages sont jugés équivalents quand leur écart à la position ne dépasse pas la précision du
// GPS, bornée : un GPS très précis reste décalé du sentier dessiné, un GPS très imprécis ne dit rien.
const MIN_TOLERANCE = 10;
const MAX_TOLERANCE = 30;
// À distance presque égale devant et derrière, le passage de devant l'emporte : au bout d'un
// aller-retour, on repart vers l'arrivée.
const FORWARD_BONUS = 60;

const METERS_PER_DEGREE = 111195;

// points : ceux de buildProfile (track-stats.js) : { lon, lat, distance, elevation, jump }.
// position : { lat, lon, accuracy }. last : distance (m) depuis le départ de la dernière position
// placée, ou null.
// → null (trace vide), { far: true } ou { far: false, distance, elevation, offset } : mètres depuis le
// départ, altitude à cet endroit (ou null), écart à la trace.
export function placeOnTrack(points, position, last = null) {
  if (points.length < 2) return null;
  const scale = Math.cos((position.lat * Math.PI) / 180) * METERS_PER_DEGREE;
  // Plan local centré sur la position, en mètres.
  const x = (p) => {
    const d = p.lon - position.lon;
    return (d > 180 ? d - 360 : d < -180 ? d + 360 : d) * scale;
  };
  const y = (p) => (p.lat - position.lat) * METERS_PER_DEGREE;

  // Point le plus proche sur chaque portion entre deux points de la trace.
  const offsets = new Float64Array(points.length - 1);
  const ratios = new Float64Array(points.length - 1);
  let min = Infinity;
  let ax = x(points[0]);
  let ay = y(points[0]);
  for (let i = 0; i < offsets.length; i += 1) {
    const bx = x(points[i + 1]);
    const by = y(points[i + 1]);
    if (points[i + 1].jump) offsets[i] = Infinity; // saut (transport) : on n'y marche pas
    else {
      const dx = bx - ax;
      const dy = by - ay;
      const length2 = dx * dx + dy * dy;
      const ratio = length2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length2)) : 0;
      ratios[i] = ratio;
      offsets[i] = Math.hypot(ax + ratio * dx, ay + ratio * dy);
      min = Math.min(min, offsets[i]);
    }
    ax = bx;
    ay = by;
  }
  if (!(min <= FAR_METERS)) return { far: true };

  // Passages : endroits où la trace s'approche le plus de la position.
  const tolerance = Math.min(MAX_TOLERANCE, Math.max(MIN_TOLERANCE, position.accuracy || 0));
  const limit = Math.min(FAR_METERS, min + tolerance);
  let best = null;
  for (let i = 0; i < offsets.length; i += 1) {
    if (offsets[i] > limit) continue;
    if (i > 0 && offsets[i - 1] < offsets[i]) continue;
    if (i + 1 < offsets.length && offsets[i + 1] < offsets[i]) continue;
    const a = points[i];
    const b = points[i + 1];
    const distance = a.distance + (b.distance - a.distance) * ratios[i];
    let cost = distance; // au départ : le premier passage
    if (last !== null) cost = distance >= last ? Math.max(0, distance - last - FORWARD_BONUS) : last - distance;
    // À coût égal, le plus près de la trace.
    if (best && (cost > best.cost || (cost === best.cost && offsets[i] >= best.offset))) continue;
    const known = a.elevation !== null && b.elevation !== null;
    best = { cost, offset: offsets[i], distance, elevation: known ? a.elevation + (b.elevation - a.elevation) * ratios[i] : null };
  }
  return { far: false, distance: best.distance, elevation: best.elevation, offset: best.offset };
}
