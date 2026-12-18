// Lecture des champs communs aux bivouacs et aux POI (lots 7 et 8) : zone visible, position, textes.
// Chaque fonction renvoie la valeur prête à enregistrer ou lève une ApiError 400 au code stable.

import { ApiError } from '../middleware/errors.js';

// Au-delà, la réponse de la zone visible est tronquée (truncated: true) : zone trop large, il faut
// zoomer. La liste du panneau montre la même zone visible (décision de Gregory, 18/12/2026).
export const BBOX_LIMIT = 500;

// Déplacer ou supprimer un point communautaire passe par une demande à l'administrateur (décision de
// Gregory, 18/12/2026) : le client affiche alors « Demander… » (canMove / canDelete de la fiche).
export const placeLocked = () => new ApiError(403, 'PLACE_LOCKED', 'Changement à demander à l\'administrateur');

export function readBbox(value) {
  const parts = typeof value === 'string' ? value.split(',').map(Number) : [];
  const [west, south, east, north] = parts;
  const ok = parts.length === 4 && parts.every(Number.isFinite)
    && south >= -90 && north <= 90 && south <= north && west >= -180 && east <= 180 && west <= east;
  if (!ok) throw new ApiError(400, 'INVALID_BBOX', 'bbox attendu : ouest,sud,est,nord');
  return { west, south, east, north };
}

export function bboxFilter({ west, south, east, north }) {
  return { lat: { $gte: south, $lte: north }, lon: { $gte: west, $lte: east } };
}

export function readPosition(body) {
  const { lat, lon } = body ?? {};
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new ApiError(400, 'INVALID_POSITION', 'lat et lon doivent être des nombres valides');
  }
  return { lat, lon };
}

// Altitude corrigée à la main (décision de Gregory, 15/12/2026) : mètres entiers, null = inconnue.
// Un déplacement la recalcule ensuite par BRouter (décision de Gregory, 15/12/2026).
export const ELEVATION_MIN = -500;
export const ELEVATION_MAX = 9000;
export function readElevation(value) {
  if (value === null) return null;
  if (!Number.isFinite(value) || value < ELEVATION_MIN || value > ELEVATION_MAX) {
    throw new ApiError(400, 'INVALID_ELEVATION', `altitude : nombre entre ${ELEVATION_MIN} et ${ELEVATION_MAX} m, ou null`);
  }
  return Math.round(value);
}

// Texte facultatif : '' si absent ou null.
export function readText(value, max, code, what) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.length > max) throw new ApiError(400, code, `${what} : ${max} caractères au plus`);
  return value.trim();
}
