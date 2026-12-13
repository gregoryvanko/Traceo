// Point d'entrée : charge et valide la configuration, se connecte à MongoDB, démarre le serveur.

import { buildConfig, loadEnvFile, ConfigError, SECRET_VARIABLES } from './config.js';
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from './db.js';
import { createApp } from './app.js';
import { createLogger, ACTIVITIES } from './logging/logger.js';
import { Log, ensureLogRetention } from './models/log.js';

// Délai laissé à l'enregistrement d'une erreur fatale avant l'arrêt du processus.
const FATAL_LOG_TIMEOUT_MS = 2000;

// Message fatal. Les logs applicatifs vont uniquement dans MongoDB.
// Deux exceptions validées par Gregory (13/12/2026, voir CLAUDE.md) : quand le serveur ne peut pas
// démarrer, ou s'arrête sur une erreur inattendue, il écrit une seule ligne sur la sortie d'erreur,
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

  // Journal dans MongoDB, avec les valeurs des variables secrètes masquées partout.
  const logger = createLogger({
    store: { insert: (entry) => Log.create(entry) },
    secretValues: SECRET_VARIABLES.map((name) => process.env[name]),
  });

  // Index TTL : MongoDB efface les logs plus vieux que LOG_RETENTION_DAYS.
  try {
    await Promise.all([ensureLogRetention(config.logRetentionDays), Log.init()]);
  } catch {
    fatal('Impossible de créer les index des logs dans MongoDB (vérifier les droits de MONGODB_URI).');
  }

  // Erreurs hors requête : journalisées. Une exception non rattrapée arrête le serveur
  // (son état n'est plus fiable), après une courte attente pour l'enregistrer, puis écrit une
  // ligne sur la sortie d'erreur (deuxième exception de CLAUDE.md, décision de Gregory, 13/12/2026).
  process.on('unhandledRejection', (reason) => {
    logger.error(reason);
  });
  process.on('uncaughtException', async (err) => {
    await Promise.race([
      logger.error(err),
      new Promise((resolve) => setTimeout(resolve, FATAL_LOG_TIMEOUT_MS)),
    ]);
    // Le nom de l'erreur seulement : son message peut contenir une donnée sensible.
    fatal(`Erreur inattendue (${err?.name ?? 'Error'}) : arrêt du serveur, détail dans les logs.`);
  });

  const app = createApp({ isDatabaseConnected, logger, trustProxy: config.trustProxy });
  const server = app.listen(config.port, () => {
    logger.activity(ACTIVITIES.SERVER_START);
  });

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
