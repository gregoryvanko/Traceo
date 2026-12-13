// Endpoint de santé : GET /api/health
// Public (sans jeton) pour pouvoir servir de sonde au container Docker.
// Il ne renvoie aucune information sensible : seulement l'état du serveur et de la base.

import { Router } from 'express';

export function healthRouter({ isDatabaseConnected, version }) {
  const router = Router();

  router.get('/', (req, res) => {
    const databaseUp = isDatabaseConnected();
    res.status(databaseUp ? 200 : 503).json({
      status: databaseUp ? 'ok' : 'degraded',
      database: databaseUp ? 'connected' : 'disconnected',
      version,
    });
  });

  return router;
}
