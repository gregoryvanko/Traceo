// Routage des traces GPX importées (demande de Gregory, 18/12/2026) : une trace (trk) importée est
// retracée par BRouter pour suivre les sentiers et recevoir l'altitude, en restant fidèle au fichier.
//
// Règle : chaque paire de points consécutifs de la trace (doublons et points alignés à moins de 1 m
// retirés ; simplifiée à ~5 m au-delà de MAX_ROUTED_LEGS paires) est demandée à BRouter. Le chemin obtenu est gardé si sa longueur ne dépasse pas la
// distance à vol d'oiseau entre les deux points de plus de ROUTE_MAX_EXCESS (10 %) ; sinon, BRouter
// changerait trop la trace et la ligne droite du fichier est gardée. ROUTE_MIN_MARGIN_M : marge
// minimale en mètres, pour les points très proches (un écart de 1 m deviendrait sinon toujours une
// ligne droite, BRouter accrochant chaque point au sentier le plus proche).
//
// Module sans base : route(from, to) est le service BRouter (services/routing.js) avec les paramètres
// du profil déjà appliqués ; remplaçable dans les tests.

import { haversine } from '../../public/js/track-stats.js';
import { RoutingError } from './routing.js';
import { loadRoutingSettings } from '../models/routing-settings.js';

export const ROUTE_MAX_EXCESS = 0.1; // 10 % (Gregory, 18/12/2026)
export const ROUTE_MIN_MARGIN_M = 5; // « 10 % ou 5 m », le plus grand des deux (Gregory, 18/12/2026)
// BRouter accroche chaque point au sentier le plus proche. Un point du GPX à plus de ROUTE_MAX_SNAP_M
// de l'endroit où BRouter l'accroche (point hors sentier, GPS imprécis) : la paire reste en ligne
// droite, sinon la trace serait déplacée et coupée (constaté le 18/12/2026 sur « Hautes Fagnes » :
// points accrochés jusqu'à 115 m plus loin). Choix de Claude, à valider.
export const ROUTE_MAX_SNAP_M = 15;
// Un appel à la fois (décision de Gregory, 18/12/2026) : le BRouter de production a 2 fils
// (BROUTER_MAXTHREADS) et ARRÊTE la requête la plus ancienne quand une de plus attend 2 s ; un import
// laisse ainsi toujours un fil libre aux autres utilisateurs.
export const ROUTE_CONCURRENCY = 1;
// Au-delà (environ 4 s d'import), la trace est simplifiée à 5 m ; si elle dépasse encore, elle n'est
// pas routée et reste en lignes droites (décision de Gregory, 18/12/2026).
export const MAX_ROUTED_LEGS = 1000;

// Nombre de paires de points consécutifs (= d'appels à BRouter).
export const pairCount = (lines) => lines.reduce((n, pts) => n + Math.max(0, pts.length - 1), 0);

const length = (coords) => coords.reduce((sum, p, i) => (i ? sum + haversine(coords[i - 1], p) : 0), 0);

// Le chemin BRouter est-il assez fidèle à la ligne droite entre les deux points ?
export function acceptableLeg(straight, routed) {
  return routed <= straight + Math.max(straight * ROUTE_MAX_EXCESS, ROUTE_MIN_MARGIN_M);
}

// lines : [[lon, lat, ele?], …] par ligne. Renvoie, par ligne, un tableau d'une entrée par paire de
// points consécutifs : les coordonnées BRouter du chemin gardé, ou null (ligne droite).
// Renvoie null si la trace n'est pas routée du tout (trop de paires, BRouter muet) : l'import garde
// alors ses lignes droites (comportement d'avant le 18/12/2026). onUnavailable(err) : pour journaliser.
export async function routeLines(lines, route, { onUnavailable } = {}) {
  const jobs = [];
  lines.forEach((points, li) => {
    for (let i = 1; i < points.length; i += 1) jobs.push({ li, i, from: points[i - 1], to: points[i] });
  });
  if (!jobs.length || jobs.length > MAX_ROUTED_LEGS) return null;

  const out = lines.map((points) => new Array(Math.max(0, points.length - 1)).fill(null));
  let next = 0;
  let down = null;
  async function worker() {
    while (!down && next < jobs.length) {
      const job = jobs[next];
      next += 1;
      const straight = haversine(job.from, job.to);
      try {
        const coords = await route({ lat: job.from[1], lon: job.from[0] }, { lat: job.to[1], lon: job.to[0] });
        const snapped = haversine(job.from, coords[0]) <= ROUTE_MAX_SNAP_M && haversine(job.to, coords[coords.length - 1]) <= ROUTE_MAX_SNAP_M;
        if (snapped && acceptableLeg(straight, length(coords))) out[job.li][job.i - 1] = coords;
      } catch (err) {
        if (err instanceof RoutingError && err.reason === 'not_found') continue; // ligne droite
        down = err;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(ROUTE_CONCURRENCY, jobs.length) }, worker));
  if (down) {
    onUnavailable?.(down);
    return null;
  }
  return out;
}

// Pour la route d'import : routeImport(lines, req) → legs ou null. Sans service BRouter (certains
// tests), null : la trace reste en lignes droites. Une panne de BRouter est journalisée comme erreur
// serveur, sans bloquer l'import.
export function createImportRouting({ router, logger, loadSettings = loadRoutingSettings }) {
  return async function routeImport(lines, req) {
    if (!router || !lines) return null;
    const settings = await (loadSettings ?? loadRoutingSettings)();
    return routeLines(lines, (from, to) => router.route(from, to, settings), {
      onUnavailable: (err) => logger?.error(err, { req }),
    });
  };
}
