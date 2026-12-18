// Altitudes d'une trace GPX importée sans altitude (demande de Gregory, 18/12/2026) : demandées à
// BRouter, seule source d'altitude du projet, SANS changer la géométrie de la trace (le routage des
// traces importées a été abandonné le même jour : une trace de montre ou de GPS reste telle quelle).
//
// BRouter ne donne pas l'altitude d'un point seul : on lui demande un très court trajet qui part du
// point (comme pour un bivouac, services/routing.js, elevation) et on lit l'altitude du premier point,
// là où BRouter accroche le départ sur le sentier le plus proche. Choix de Claude :
//   - un point tous les ~ELEVATION_SAMPLE_M mètres au moins (20 m, Gregory) (plus le premier et le dernier) ; les
//     autres sont interpolés par track-stats.js (A-35), comme toute ligne sans altitude ;
//   - au plus MAX_ELEVATION_CALLS appels (échantillonnage élargi au-delà), un appel à la fois ;
//   - altitude ignorée si BRouter accroche le point à plus de ELEVATION_MAX_SNAP_M (point hors
//     sentier : l'altitude d'un endroit éloigné serait fausse) ;
//   - BRouter muet : l'import se fait sans altitude, la panne est journalisée.
//
// Module sans base : route(from, to) est le service BRouter avec les paramètres du profil appliqués.

import { haversine } from '../../public/js/track-stats.js';
import { RoutingError } from './routing.js';
import { loadRoutingSettings } from '../models/routing-settings.js';

export const ELEVATION_SAMPLE_M = 20; // Gregory, 18/12/2026 (50 m proposé)
export const MAX_ELEVATION_CALLS = 1000;
export const ELEVATION_MAX_SNAP_M = 30;
// Écart du point d'arrivée du court trajet : environ 20 m vers le nord (même valeur que routing.js).
const OFFSET = 0.0002;

// Points sans altitude à demander : [{ point }] (point = tableau [lon, lat] de la trace, complété sur place).
function samples(segments, spacing) {
  const points = [];
  let prev = null;
  for (const seg of segments) {
    for (const p of seg.coordinates) {
      if (prev && prev[0] === p[0] && prev[1] === p[1]) continue;
      points.push(p);
      prev = p;
    }
  }
  if (points.length < 2 || points.some((p) => Number.isFinite(p[2]))) return { points, picked: [] };
  const picked = [points[0]];
  let run = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    run += haversine(points[i - 1], points[i]);
    if (run >= spacing) {
      picked.push(points[i]);
      run = 0;
    }
  }
  picked.push(points[points.length - 1]);
  return { points, picked };
}

// Complète sur place les coordonnées des segments par l'altitude BRouter. Ne fait rien si la trace a
// déjà au moins une altitude (celles du fichier sont gardées). Renvoie le nombre d'altitudes ajoutées.
// Ne lève jamais : onUnavailable(err) est appelé si BRouter ne répond pas.
export async function addElevations(segments, route, { onUnavailable } = {}) {
  let spacing = ELEVATION_SAMPLE_M;
  let { points, picked } = samples(segments, spacing);
  while (picked.length > MAX_ELEVATION_CALLS) {
    spacing *= 2;
    ({ picked } = samples(segments, spacing));
  }
  const found = new Map(); // "lon,lat" → altitude
  for (const p of picked) {
    try {
      const coords = await route({ lat: p[1], lon: p[0] }, { lat: Math.min(90, p[1] + OFFSET), lon: p[0] });
      const start = coords[0];
      if (Number.isFinite(start?.[2]) && haversine(p, start) <= ELEVATION_MAX_SNAP_M) found.set(`${p[0]},${p[1]}`, start[2]);
    } catch (err) {
      if (err instanceof RoutingError && err.reason === 'not_found') continue;
      onUnavailable?.(err);
      return 0;
    }
  }
  if (!found.size) return 0;
  let count = 0;
  for (const seg of segments) {
    for (const c of seg.coordinates) {
      const ele = found.get(`${c[0]},${c[1]}`);
      if (ele !== undefined && c.length === 2) {
        c.push(ele);
        count += 1;
      }
    }
  }
  return points.length ? count : 0;
}

// Pour la route d'import : elevateImport(segments, req). Sans service BRouter : rien.
export function createImportElevation({ router, logger, loadSettings = loadRoutingSettings }) {
  return async function elevateImport(segments, req) {
    if (!router) return 0;
    const settings = await (loadSettings ?? loadRoutingSettings)();
    return addElevations(segments, (from, to) => router.route(from, to, settings), {
      onUnavailable: (err) => logger?.error(err, { req }),
    });
  };
}
