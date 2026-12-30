// Point d'entrée : charge et valide la configuration, se connecte à MongoDB, démarre le serveur.

import { buildConfig, loadEnvFile, ConfigError, SECRET_VARIABLES } from './config.js';
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from './db.js';
import { createApp } from './app.js';
import { createLogger, ACTIVITIES } from './logging/logger.js';
import { Log, ensureLogRetention } from './models/log.js';
import { User } from './models/user.js';
import { AuthToken, EmailToken } from './models/auth-token.js';
import { loadAppSettings, setDefaultLogRetention } from './models/app-settings.js';
import { Hike } from './models/hike.js';
import { Bivouac } from './models/bivouac.js';
import { Poi } from './models/poi.js';
import { Photo } from './models/photo.js';
import { Review } from './models/review.js';
import { ensureAdmin, AdminLoginConflictError } from './auth/admin.js';
import { ADMIN_PASSWORD_ADVISED_LENGTH } from './auth/rules.js';
import { createMailer } from './mail/mailer.js';
import { createGeocoder } from './services/geocoding.js';
import { createRouter } from './services/routing.js';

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

  // Index TTL : MongoDB efface les logs plus vieux que la durée réglée par l'administrateur (ADM-07), ou à défaut
  // LOG_RETENTION_DAYS.
  setDefaultLogRetention(config.logRetentionDays);
  try {
    const { logRetentionDays } = await loadAppSettings();
    await Promise.all([ensureLogRetention(logRetentionDays), Log.init()]);
  } catch {
    fatal('Impossible de créer les index des logs dans MongoDB (vérifier les droits de MONGODB_URI).');
  }

  // Comptes : index (unicité des pseudos et e-mails, expiration des jetons), puis administrateur.
  try {
    await Promise.all([User.init(), AuthToken.init(), EmailToken.init(), Hike.init(), Bivouac.init(), Poi.init(), Photo.init(), Review.init()]);
  } catch {
    fatal('Impossible de créer les index des comptes et des randonnées dans MongoDB (vérifier les droits de MONGODB_URI).');
  }
  // Contour des randonnées enregistrées avant son ajout (traces de la zone visible).
  try {
    const count = await Hike.backfillOutlines();
    if (count > 0) logger.activity(ACTIVITIES.UPDATE, { details: { object: 'hike', part: 'outline', count } });
  } catch (err) {
    logger.error(err);
  }
  try {
    const result = await ensureAdmin(config.admin);
    if (result !== 'unchanged') logger.activity(ACTIVITIES.ADMIN_SYNC, { details: { result } });
    // Le démarrage n'est pas refusé : une mise à jour ne doit pas arrêter le site.
    if (config.admin.password.length < ADMIN_PASSWORD_ADVISED_LENGTH) {
      logger.activity(ACTIVITIES.WEAK_ADMIN_PASSWORD, { details: { advisedLength: ADMIN_PASSWORD_ADVISED_LENGTH } });
    }
  } catch (err) {
    if (err instanceof AdminLoginConflictError) fatal(`${err.message} Choisir un autre ADMIN_LOGIN.`);
    fatal('Impossible de créer le compte administrateur dans MongoDB.');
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

  const app = createApp({
    isDatabaseConnected,
    logger,
    trustProxy: config.trustProxy,
    auth: {
      tokenTtlDays: config.tokenTtlDays,
      appUrl: config.appUrl,
      adminLogin: config.admin.login,
      mailer: createMailer(config.smtp),
    },
    geocoder: createGeocoder({ apiKey: config.orsApiKey, endpoint: config.geocodingEndpoint }),
    router: createRouter({ url: config.brouterUrl }),
    maxPhotos: config.maxPhotos,
    vectorTilesUrl: config.vectorTilesUrl,
    contactEmail: config.contactEmail,
  });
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
