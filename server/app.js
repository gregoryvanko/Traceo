// Construction de l'application Express, sans démarrage ni connexion à la base :
// les tests peuvent ainsi l'instancier avec des dépendances simulées.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { healthRouter } from './routes/health.js';
import { apiNotFound, errorHandler } from './middleware/errors.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

export function createApp({ isDatabaseConnected, version = '0.0.0', onError } = {}) {
  const app = express();

  app.disable('x-powered-by');

  // API (JSON uniquement).
  const api = express.Router();
  api.use(express.json({ limit: '1mb' }));
  api.use('/health', healthRouter({ isDatabaseConnected, version }));
  api.use(apiNotFound);
  app.use('/api', api);

  // Front : fichiers statiques servis tels quels (aucune étape de build).
  app.use(express.static(PUBLIC_DIR));

  app.use(errorHandler({ onError }));

  return app;
}
