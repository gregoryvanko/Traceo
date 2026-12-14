// API de routage (A-12, A-21, T-09) : POST /api/route { from: { lat, lon }, to: { lat, lon } }
// Calcule un segment routé entre deux points de passage avec BRouter et les paramètres en vigueur
// (ADM-13, lus en base à chaque appel). Réservée aux utilisateurs connectés (pas dans PUBLIC_ROUTES).
// Les points sont envoyés dans le corps (POST) plutôt que dans l'URL : le corps n'est jamais
// journalisé, l'URL l'est.
//
// Réponse : { coordinates: [[lon, lat, altitude?], …] }
// Erreurs : 400 INVALID_POINTS ; 422 ROUTE_NOT_FOUND (aucun chemin, A-21 : le front passe le segment
//           en mode libre) ; 503 ROUTING_UNAVAILABLE (BRouter ne répond pas, T-09 : le front trace une
//           ligne droite à recalculer plus tard), journalisée comme erreur serveur.

import { Router } from 'express';
import { ApiError } from '../middleware/errors.js';
import { RoutingError } from '../services/routing.js';
import { loadRoutingSettings } from '../models/routing-settings.js';

export function readPoint(value) {
  const lat = value?.lat;
  const lon = value?.lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

// loadSettings : remplaçable dans les tests (sans base).
export function routeRouter({ router: brouter, logger, loadSettings = loadRoutingSettings }) {
  const router = Router();

  router.post('/', async (req, res, next) => {
    const from = readPoint(req.body?.from);
    const to = readPoint(req.body?.to);
    if (!from || !to) return next(new ApiError(400, 'INVALID_POINTS', 'from et to doivent être des points { lat, lon } valides'));
    try {
      const coordinates = await brouter.route(from, to, await loadSettings());
      return res.json({ coordinates });
    } catch (err) {
      if (!(err instanceof RoutingError)) return next(err);
      if (err.reason === 'not_found') {
        return next(new ApiError(422, 'ROUTE_NOT_FOUND', 'Aucun chemin trouvé entre ces deux points'));
      }
      logger.error(err, { req });
      return next(new ApiError(503, 'ROUTING_UNAVAILABLE', 'Service de calcul d\'itinéraire indisponible'));
    }
  });

  return router;
}
