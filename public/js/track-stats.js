// Profil altimétrique et statistiques d'une trace (lot 6), sans DOM : partagé par le navigateur
// (profil, chiffres affichés) et le serveur (statistiques enregistrées avec la randonnée), testé
// par node:test.
//
// Source des altitudes (A-35, décision de Gregory, 15/12/2026) : BRouter seul, aucune autre API.
//   - Un point sans altitude (segment en ligne droite, segment en attente de calcul) prend une
//     altitude interpolée linéairement, selon la distance, entre l'altitude connue juste avant et
//     celle juste après.
//   - Des points sans altitude au début prennent l'altitude du premier point connu ; à la fin,
//     celle du dernier point connu.
//   - Une trace sans aucune altitude n'a pas de profil (hasElevation = false) et un D+ / D- nul.
// Les altitudes interpolées ne sont jamais enregistrées : elles sont recalculées à chaque fois.

// Seuil du D+ / D- en mètres (A-31) : une variation n'est comptée qu'une fois qu'elle atteint ce
// seuil depuis le dernier point retenu, pour ne pas additionner les micro-variations du modèle de
// terrain.
export const ELEVATION_THRESHOLD = 5;

// Distance entre deux points [lon, lat] en mètres (formule de haversine, sphère de 6 371 km).
const EARTH_RADIUS = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
export function haversine(a, b) {
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

const hasAltitude = (c) => c.length > 2 && Number.isFinite(c[2]);

// Points du profil, du départ à l'arrivée : [{ lon, lat, distance, elevation, interpolated, jump? }].
// Un saut (segment de mode 'gap', nouvelle étape qui ne part pas de la fin de la précédente) n'ajoute
// aucune distance : le point d'après est à la même distance que celui d'avant, marqué jump, et le
// profil montre une marche d'altitude, exclue du D+ / D- (demande de Gregory, 15/12/2026).
// segmentRanges[k] = { from, to } : indices (inclus) des points du profil du segment k (étapes, lot 7).
// distance : mètres depuis le départ. Le point commun à deux segments consécutifs n'est gardé
// qu'une fois (le premier point d'un segment, s'il est identique au dernier du précédent).
export function buildProfile(segments) {
  const points = [];
  const segmentRanges = [];
  let distance = 0;
  let prev = null;
  let jumped = false;
  for (const s of segments ?? []) {
    if (s.mode === 'gap') {
      const at = Math.max(0, points.length - 1);
      segmentRanges.push({ from: at, to: at });
      if (points.length) jumped = true;
      continue;
    }
    const first = s.coordinates?.[0];
    const joined = !jumped && prev && first && prev[0] === first[0] && prev[1] === first[1];
    const from = joined ? points.length - 1 : points.length;
    for (const c of s.coordinates ?? []) {
      if (!jumped && prev && prev[0] === c[0] && prev[1] === c[1]) {
        // Jonction : garde l'altitude connue si le point précédent n'en avait pas.
        const last = points[points.length - 1];
        if (last.elevation === null && hasAltitude(c)) last.elevation = c[2];
        continue;
      }
      if (prev && !jumped) distance += haversine(prev, c);
      const point = { lon: c[0], lat: c[1], distance, elevation: hasAltitude(c) ? c[2] : null, interpolated: false };
      if (jumped) point.jump = true;
      jumped = false;
      points.push(point);
      prev = c;
    }
    segmentRanges.push({ from: Math.max(0, from), to: Math.max(0, points.length - 1) });
  }
  const hasElevation = fillElevations(points);
  return { points, hasElevation, segmentRanges };
}

// Complète les altitudes manquantes (règles en tête de fichier). Renvoie false si aucune n'est connue.
function fillElevations(points) {
  const known = [];
  points.forEach((p, i) => {
    if (p.elevation !== null) known.push(i);
  });
  if (!known.length) return false;
  const first = known[0];
  const last = known[known.length - 1];
  for (let i = 0; i < first; i += 1) Object.assign(points[i], { elevation: points[first].elevation, interpolated: true });
  for (let i = last + 1; i < points.length; i += 1) Object.assign(points[i], { elevation: points[last].elevation, interpolated: true });
  for (let k = 1; k < known.length; k += 1) {
    const a = points[known[k - 1]];
    const b = points[known[k]];
    const span = b.distance - a.distance;
    for (let i = known[k - 1] + 1; i < known[k]; i += 1) {
      const ratio = span > 0 ? (points[i].distance - a.distance) / span : 0;
      Object.assign(points[i], { elevation: a.elevation + (b.elevation - a.elevation) * ratio, interpolated: true });
    }
  }
  return true;
}

// D+ et D- en mètres (A-31), avec un seuil (voir ELEVATION_THRESHOLD ; 0 = somme brute).
export function climb(elevations, threshold = ELEVATION_THRESHOLD) {
  let ascent = 0;
  let descent = 0;
  let ref = null;
  for (const e of elevations) {
    if (ref === null) {
      ref = e;
      continue;
    }
    const diff = e - ref;
    if (diff >= threshold && diff > 0) {
      ascent += diff;
      ref = e;
    } else if (-diff >= threshold && diff < 0) {
      descent -= diff;
      ref = e;
    }
  }
  return { ascent, descent };
}

// Statistiques d'une portion de profil (A-30, A-31, A-34), arrondies au mètre.
// from, to : indices des points (inclus) ; par défaut toute la trace. Sert aussi aux étapes (lot 7).
export function profileStats(profile, from = 0, to = profile.points.length - 1) {
  const pts = profile.points.slice(from, to + 1);
  const distance = pts.length > 1 ? pts[pts.length - 1].distance - pts[0].distance : 0;
  if (!profile.hasElevation || !pts.length) {
    return { distance: Math.round(distance), ascent: 0, descent: 0, minElevation: null, maxElevation: null };
  }
  const elevations = pts.map((p) => p.elevation);
  // D+ / D- compté morceau par morceau : la marche d'un saut n'est ni une montée ni une descente.
  let ascent = 0;
  let descent = 0;
  let piece = [];
  pts.forEach((p, i) => {
    if (p.jump && i > 0) {
      const c = climb(piece);
      ascent += c.ascent;
      descent += c.descent;
      piece = [];
    }
    piece.push(p.elevation);
  });
  const c = climb(piece);
  ascent += c.ascent;
  descent += c.descent;
  return {
    distance: Math.round(distance),
    ascent: Math.round(ascent),
    descent: Math.round(descent),
    minElevation: Math.round(elevations.reduce((m, e) => Math.min(m, e), Infinity)),
    maxElevation: Math.round(elevations.reduce((m, e) => Math.max(m, e), -Infinity)),
  };
}

// Raccourci : statistiques de toute la trace à partir de ses segments.
export function trackStats(segments) {
  return profileStats(buildProfile(segments));
}
