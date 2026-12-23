// Fond de carte vectoriel (lot C1-2) : GET /api/map → { vector: { url } }
// url : description (TileJSON) de la source des tuiles, au schéma OpenMapTiles (VECTOR_TILES_URL). Les
// clients (web, future app iOS) y lisent l'adresse des tuiles, puis les téléchargent directement : aucune
// tuile ne passe par ce serveur (C-22).
// Réservée aux connectés (C-09) : absente de PUBLIC_ROUTES et de VISITOR_ROUTES.

import { Router } from 'express';

export function mapRouter({ vectorTilesUrl }) {
  const router = Router();
  router.get('/', (req, res) => {
    res.json({ vector: { url: vectorTilesUrl } });
  });
  return router;
}
