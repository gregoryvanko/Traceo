// Point d'entrée : charge et valide la configuration, se connecte à MongoDB, démarre le serveur.

import { readFileSync } from 'node:fs';
import { buildConfig, loadEnvFile, ConfigError } from './config.js';
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from './db.js';
import { createApp } from './app.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

// Message de démarrage fatal. Les logs applicatifs vont uniquement dans MongoDB (lot 1),
// mais quand le serveur ne peut pas démarrer (configuration invalide, base injoignable),
// il n'y a pas encore de base : on écrit alors une seule ligne sur la sortie d'erreur,
// sans aucune valeur de variable.
function fatal(message) {
  process.stderr.write(`[traceo] ${message}\n`);
  process.exit(1);
}

async function main() {
  loadEnvFile();

  let config;
  try {
    config = buildConfig(process.env);
  } catch (err) {
    if (err instanceof ConfigError) fatal(err.message);
    throw err;
  }

  try {
    await connectDatabase(config.mongodbUri);
  } catch {
    // Le message du pilote peut contenir l'URI (et donc le mot de passe) : on ne le reproduit pas.
    fatal('MongoDB est injoignable (vérifier MONGODB_URI et que la base est démarrée).');
  }

  const app = createApp({ isDatabaseConnected, version });
  const server = app.listen(config.port);

  server.on('error', (err) => {
    fatal(err.code === 'EADDRINUSE' ? `Le port ${config.port} est déjà utilisé.` : 'Le serveur HTTP n\'a pas pu démarrer.');
  });

  // Arrêt propre (Ctrl+C, docker stop).
  const shutdown = () => {
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
