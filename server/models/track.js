// Trace d'une randonnée (lot 5) : validation de ce qu'envoie le client et calcul de la distance.
// Le client (web, future app iOS) construit la trace : il demande chaque segment routé à
// POST /api/route, trace lui-même les segments libres (ligne droite), puis enregistre le tout
// d'un bloc (PUT /api/hikes/:id/track). Le dernier enregistrement gagne (décision 12 du plan).

import { ApiError } from '../middleware/errors.js';
import { SEGMENT_MODES, SEGMENT_STATUSES } from './hike.js';

// Limites de taille (hypothèses du lot 5, à valider) : ~ 2 000 km de sentier à la densité de BRouter.
export const MAX_WAYPOINTS = 1000;
export const MAX_TRACK_POINTS = 200000;
// Corps JSON accepté pour l'enregistrement d'une trace (le reste de l'API est limité à 1 Mo).
export const TRACK_BODY_LIMIT = '10mb';

const invalid = (message) => new ApiError(400, 'INVALID_TRACK', message);

const validLatLon = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

// Renvoie { waypoints, segments } prêts à être enregistrés, ou lève 400 INVALID_TRACK.
export function readTrack(body) {
  const { waypoints, segments } = body ?? {};
  if (!Array.isArray(waypoints) || !Array.isArray(segments)) throw invalid('waypoints et segments doivent être des listes');
  if (waypoints.length > MAX_WAYPOINTS) throw invalid(`${MAX_WAYPOINTS} points de passage au plus`);
  // Un segment relie le point i au point i + 1.
  if (segments.length !== Math.max(0, waypoints.length - 1)) throw invalid('il faut un segment entre deux points de passage consécutifs');

  const wps = waypoints.map((w, i) => {
    if (!validLatLon(w?.lat, w?.lon)) throw invalid(`point de passage ${i} invalide`);
    return { lat: w.lat, lon: w.lon };
  });

  let total = 0;
  const segs = segments.map((s, i) => {
    if (!SEGMENT_MODES.includes(s?.mode)) throw invalid(`mode du segment ${i} invalide`);
    if (!SEGMENT_STATUSES.includes(s?.status)) throw invalid(`état du segment ${i} invalide`);
    if (!Array.isArray(s.coordinates) || s.coordinates.length < 2) throw invalid(`géométrie du segment ${i} invalide`);
    total += s.coordinates.length;
    if (total > MAX_TRACK_POINTS) throw invalid(`${MAX_TRACK_POINTS} points de trace au plus`);
    const coordinates = s.coordinates.map((c) => {
      if (!Array.isArray(c) || c.length < 2 || c.length > 3 || !validLatLon(c[1], c[0])) throw invalid(`géométrie du segment ${i} invalide`);
      if (c.length === 3 && !Number.isFinite(c[2]) && c[2] !== null) throw invalid(`altitude du segment ${i} invalide`);
      return c.length === 3 && c[2] !== null ? [c[0], c[1], c[2]] : [c[0], c[1]];
    });
    return { mode: s.mode, status: s.status, coordinates };
  });

  return { waypoints: wps, segments: segs };
}

// Distance entre deux points [lon, lat] en mètres (formule de haversine, sphère de 6 371 km).
const EARTH_RADIUS = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
export function haversine(a, b) {
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Distance horizontale de la trace, en mètres (arrondie au mètre). D+ et D- : lot 6.
export function trackDistance(segments) {
  let d = 0;
  for (const s of segments) for (let i = 1; i < s.coordinates.length; i += 1) d += haversine(s.coordinates[i - 1], s.coordinates[i]);
  return Math.round(d);
}
