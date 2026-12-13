// Endpoint de santé : GET /api/health
// Public (sans jeton) pour pouvoir servir de sonde au container Docker.
// API publique (décision de Gregory, 13/12/2026) : elle ne renvoie que l'état du serveur
// et de la base, sans aucun détail interne (ni version, ni nom d'hôte, ni message d'erreur).

import { Router } from 'express';

export function healthRouter({ isDatabaseConnected }) {
  const router = Router();

  router.get('/', (req, res) => {
    const databaseUp = isDatabaseConnected();
    res.status(databaseUp ? 200 : 503).json({
      status: databaseUp ? 'ok' : 'degraded',
      database: databaseUp ? 'connected' : 'disconnected',
    });
  });

  return router;
}
