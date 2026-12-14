// API de géocodage : GET /api/geocode?q=<texte>&lang=<fr|en>&lat=<…>&lon=<…>
// lat et lon (facultatifs, ensemble) : point près duquel les lieux sont classés en premier
// (le centre de la carte, côté front).
// Réservée aux utilisateurs connectés (A-02 : un visiteur ne peut pas rechercher de lieu) : elle
// n'est pas dans PUBLIC_ROUTES, donc accessControl la refuse sans jeton.
// L'appel est journalisé comme toute requête d'API (texte recherché compris, dans l'URL) ;
// une panne ou un quota ORS atteint est en plus enregistré comme erreur serveur.
//
// Réponse : { places: [{ label, lat, lon, layer, bbox? }] } (au plus MAX_RESULTS lieux).
// Erreurs : 400 INVALID_QUERY (texte absent ou trop long, lat/lon invalides) ; 503 GEOCODING_QUOTA (quota ORS atteint) ;
//           503 GEOCODING_UNAVAILABLE (ORS injoignable, en erreur ou clé refusée) (A-05).

import { Router } from 'express';
import { ApiError } from '../middleware/errors.js';
import { GeocodingError } from '../services/geocoding.js';

export const MAX_QUERY_LENGTH = 200;

export function geocodeRouter({ geocoder, logger }) {
  const router = Router();

  router.get('/', async (req, res, next) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length > MAX_QUERY_LENGTH) {
      return next(new ApiError(400, 'INVALID_QUERY', `Texte de recherche obligatoire (${MAX_QUERY_LENGTH} caractères au plus)`));
    }
    const lang = typeof req.query.lang === 'string' ? req.query.lang : undefined;
    let focus;
    if (req.query.lat !== undefined || req.query.lon !== undefined) {
      const lat = Number(req.query.lat);
      const lon = Number(req.query.lon);
      const valid = typeof req.query.lat === 'string' && typeof req.query.lon === 'string' && req.query.lat.trim() !== '' && req.query.lon.trim() !== ''
        && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
      if (!valid) return next(new ApiError(400, 'INVALID_QUERY', 'lat et lon doivent être fournis ensemble, en degrés valides'));
      focus = { lat, lon };
    }
    try {
      const places = await geocoder.search(q, { lang, focus });
      return res.json({ places });
    } catch (err) {
      if (!(err instanceof GeocodingError)) return next(err);
      logger.error(err, { req });
      return next(err.reason === 'quota'
        ? new ApiError(503, 'GEOCODING_QUOTA', 'Quota de recherche de lieux atteint pour aujourd\'hui')
        : new ApiError(503, 'GEOCODING_UNAVAILABLE', 'Service de recherche de lieux indisponible'));
    }
  });

  return router;
}
