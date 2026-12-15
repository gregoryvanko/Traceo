// Altitude d'un bivouac ou d'un POI (A-51), demandée à BRouter, seule source d'altitude du projet
// (décision de Gregory, 15/12/2026 : BRouter pour tout bivouac, isolé compris). Elle vient du point
// de sentier le plus proche, pas du point lui-même.
//
// Ne lève jamais : sans réponse utile, l'altitude reste inconnue (null) et le bivouac est enregistré
// quand même. Une panne de BRouter est journalisée comme erreur serveur ; « aucun chemin » (point
// hors des données, loin de tout sentier) ne l'est pas, comme pour POST /api/route.

import { RoutingError } from './routing.js';
import { loadRoutingSettings } from '../models/routing-settings.js';

// router : service BRouter (services/routing.js), absent dans certains tests → toujours null.
// loadSettings : paramètres du profil (ADM-13), remplaçable dans les tests.
export function createElevation({ router, logger, loadSettings = loadRoutingSettings }) {
  return async function elevationOf(point, req) {
    if (!router) return null;
    try {
      return await router.elevation(point, await loadSettings());
    } catch (err) {
      if (!(err instanceof RoutingError) || err.reason !== 'not_found') logger?.error(err, { req });
      return null;
    }
  };
}
