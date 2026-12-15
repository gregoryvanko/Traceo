// Trace d'une randonnée (lot 5) : validation de ce qu'envoie le client et calcul de la distance.
// Le client (web, future app iOS) construit la trace : il demande chaque segment routé à
// POST /api/route, trace lui-même les segments libres (ligne droite), puis enregistre le tout
// d'un bloc (PUT /api/hikes/:id/track). Le dernier enregistrement gagne (décision 12 du plan).

import { ApiError } from '../middleware/errors.js';
import { SEGMENT_MODES, SEGMENT_STATUSES, STOP_TYPES, STAGE_NAME_MAX_LENGTH, STAGE_NOTE_MAX_LENGTH } from './hike.js';

// Limites de taille (décision de Gregory, 14/12/2026) : ~ 1 000 km de sentier à la densité de BRouter.
export const MAX_WAYPOINTS = 500;
export const MAX_TRACK_POINTS = 100000;
// Corps JSON accepté pour l'enregistrement d'une trace (le reste de l'API est limité à 1 Mo).
export const TRACK_BODY_LIMIT = '5mb';

const invalid = (message) => new ApiError(400, 'INVALID_TRACK', message);

const validLatLon = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

// Texte facultatif : '' si absent, sinon une chaîne d'au plus max caractères.
function readText(value, max, what) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.length > max) throw invalid(`${what} : ${max} caractères au plus`);
  return value.trim();
}

// Clé d'un bivouac (lot 7) : l'identifiant d'un bivouac existant, ou une clé temporaire choisie par le
// client pour un bivouac à créer (point converti en bivouac) ; le serveur renvoie alors l'identifiant
// créé pour cette clé (created).
const KEY_PATTERN = /^[A-Za-z0-9_:-]{1,64}$/;

// Renvoie { waypoints, segments, finalStage } prêts à être enregistrés, ou lève 400 INVALID_TRACK.
// Un point bivouac garde sa clé dans bivouacKey (et copyFrom, bivouac à copier) : la route la remplace
// par l'identifiant du bivouac.
export function readTrack(body) {
  const { waypoints, segments, finalStage } = body ?? {};
  if (!Array.isArray(waypoints) || !Array.isArray(segments)) throw invalid('waypoints et segments doivent être des listes');
  if (waypoints.length > MAX_WAYPOINTS) throw invalid(`${MAX_WAYPOINTS} points de passage au plus`);
  // Un segment relie le point i au point i + 1.
  if (segments.length !== Math.max(0, waypoints.length - 1)) throw invalid('il faut un segment entre deux points de passage consécutifs');

  const wps = waypoints.map((w, i) => {
    if (!validLatLon(w?.lat, w?.lon)) throw invalid(`point de passage ${i} invalide`);
    const stop = w.stop ?? null;
    if (stop !== null && !STOP_TYPES.includes(stop)) throw invalid(`arrêt du point de passage ${i} invalide`);
    const point = {
      lat: w.lat,
      lon: w.lon,
      stop,
      stageName: readText(w.stageName, STAGE_NAME_MAX_LENGTH, `nom de l'étape ${i}`),
      stageNote: readText(w.stageNote, STAGE_NOTE_MAX_LENGTH, `note de l'étape ${i}`),
    };
    if (stop === 'bivouac') {
      if (typeof w.bivouac !== 'string' || !KEY_PATTERN.test(w.bivouac)) throw invalid(`bivouac du point de passage ${i} invalide`);
      point.bivouacKey = w.bivouac;
      if (w.copyFrom !== undefined && w.copyFrom !== null) {
        if (typeof w.copyFrom !== 'string' || !KEY_PATTERN.test(w.copyFrom)) throw invalid(`bivouac à copier du point ${i} invalide`);
        point.copyFrom = w.copyFrom;
      }
    }
    return point;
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

  const final = {
    name: readText(finalStage?.name, STAGE_NAME_MAX_LENGTH, 'nom de la dernière étape'),
    note: readText(finalStage?.note, STAGE_NOTE_MAX_LENGTH, 'note de la dernière étape'),
  };

  return { waypoints: wps, segments: segs, finalStage: final };
}

// Statistiques (distance, D+, D-, altitudes min et max) : calcul partagé avec le navigateur,
// public/js/track-stats.js (lot 6).
export { haversine, trackStats } from '../../public/js/track-stats.js';
