// Construction de l'application Express, sans démarrage ni connexion à la base :
// les tests peuvent ainsi l'instancier avec des dépendances simulées.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { geocodeRouter } from './routes/geocode.js';
import { hikesRouter } from './routes/hikes.js';
import { routeRouter } from './routes/route.js';
import { bivouacsRouter } from './routes/bivouacs.js';
import { poisRouter } from './routes/pois.js';
import { adminRouter } from './routes/admin.js';
import { searchRouter } from './routes/search.js';
import { usersRouter } from './routes/users.js';
import { accountRouter } from './routes/account.js';
import { legalRouter } from './routes/legal.js';
import { mapRouter } from './routes/map.js';
import { createElevation } from './services/elevation.js';
import { createImportElevation } from './services/gpx-elevation.js';
import { accessControl, authenticate, requireAdmin } from './middleware/auth.js';
import { LIMITS, byAddress, byUser, rateLimit } from './middleware/rate-limit.js';
import { securityHeaders } from './middleware/security-headers.js';
import { visitorLimit } from './middleware/visitor-limit.js';
import { apiNotFound, errorHandler } from './middleware/errors.js';
import { requestLog } from './middleware/request-log.js';
import { silentLogger } from './logging/logger.js';
import { serviceWorkerHandler } from './front-version.js';

const TRACK_PATH = /^\/hikes\/[^/]+\/track\/?$/;

const ROOT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

// Bibliothèques du front installées par npm (version figée par package-lock.json) et servies
// telles quelles, sans build ni CDN : /vendor/<nom>/… → node_modules/<paquet>/<dossier>.
const VENDOR = Object.freeze({
  leaflet: path.join(ROOT_DIR, 'node_modules', 'leaflet', 'dist'),
  // Plugin d'édition de la trace (lot 5) : un seul fichier source, sans build.
  'leaflet-editable': path.join(ROOT_DIR, 'node_modules', 'leaflet-editable', 'src'),
  // Profil altimétrique (lot 6) : version UMD, chargée par une balise <script> classique.
  'chart.js': path.join(ROOT_DIR, 'node_modules', 'chart.js', 'dist'),
  // Fond vectoriel (lot C1-2) : version pour navigateur, variable globale protomapsL.
  'protomaps-leaflet': path.join(ROOT_DIR, 'node_modules', 'protomaps-leaflet', 'dist'),
});

// logger : journal de l'application (voir server/logging/logger.js).
// onError : remplace la journalisation des erreurs serveur (utile aux tests).
// trustProxy : réglage « trust proxy » d'Express (variable TRUST_PROXY), pour que req.ip soit
// l'adresse réelle du client derrière un proxy inverse. false : on ne croit aucun en-tête.
// auth : { tokenTtlDays, appUrl, adminLogin, mailer } pour les comptes (lot 2). Sans auth, seules
// les API publiques de base répondent (tests du socle).
// router : calcul d'itinéraire BRouter (lot 5, server/services/routing.js), réservé aux connectés.
// geocoder : recherche de lieux (lot 3, server/services/geocoding.js), réservée aux connectés.
// elevationSettings : paramètres BRouter pour l'altitude des bivouacs (tests ; défaut : en base).
// loadSettings : lecture des paramètres généraux (ADM-16), injectable pour les tests sans base.
// maxPhotos : nombre maximal de photos d'un bivouac ou d'un POI (MAX_PHOTOS, lot 9).
// limits : limites d'appels (défaut : LIMITS de rate-limit.js ; tests).
// visitorRateLimit : appels par minute et par adresse IP sans compte (tests ; défaut : visitor-limit.js).
// vectorTilesUrl : source du fond vectoriel (VECTOR_TILES_URL, lot C1-2), donnée aux connectés.
// contactEmail : adresse de contact de l'éditeur, affichée par les pages juridiques (CONTACT_EMAIL, lot 13).
export function createApp({ isDatabaseConnected, logger = silentLogger, onError, trustProxy = false, auth, geocoder, router, routes, elevationSettings, maxPhotos = 3, visitorRateLimit, limits = LIMITS, contactEmail = null, vectorTilesUrl, loadSettings } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', Array.isArray(trustProxy) ? [...trustProxy] : trustProxy);

  app.use(securityHeaders({ vectorTilesUrl, appUrl: auth?.appUrl }));

  // API (JSON uniquement).
  const api = express.Router();
  // Pas de référencement du contenu public par les moteurs de recherche (B-27).
  api.use((req, res, next) => {
    res.set('X-Robots-Tag', 'noindex');
    next();
  });
  // Seuls les appels d'API sont journalisés, hors sonde de santé et hors fichiers du front
  // (décision de Gregory, 13/12/2026).
  api.use('/health', healthRouter({ isDatabaseConnected }));
  api.use(requestLog({ logger }));
  // Corps JSON limité à 1 Mo, sauf l'enregistrement d'une trace, lu par sa route après le contrôle
  // d'accès avec une limite plus haute (server/routes/hikes.js).
  api.use(express.json({ limit: '1mb', type: (req) => !TRACK_PATH.test(req.path) && Boolean(req.is('json')) }));
  if (auth) {
    // Identifie l'utilisateur (req.user) puis refuse tout ce qui n'est pas public sans jeton.
    api.use(authenticate({ tokenTtlDays: auth.tokenTtlDays }));
    api.use(accessControl());
    api.use(visitorLimit({ limit: visitorRateLimit }));
    for (const path of ['/auth/signup', '/auth/login']) api.post(path, rateLimit(limits[path.slice(6)], byAddress));
    api.post(['/auth/forgot-password', '/auth/verify-email/:token', '/auth/reset-password/:token'], rateLimit(limits.link, byAddress));
    api.post(['/hikes/import', '/hikes/:id/import'], rateLimit(limits.import, byUser));
    api.post(['/bivouacs/:id/photos', '/pois/:id/photos'], rateLimit(limits.photo, byUser));
    api.use('/auth', authRouter({ ...auth, logger, mailLimit: limits.mailPerAddress }));
    // Randonnées (lot 4), bivouacs (lots 7 et 8) et POI (lot 8) : lecture du public sans compte. L'altitude
    // d'un bivouac ou d'un POI vient de BRouter (A-51), si le service de routage est fourni.
    const elevationOf = createElevation({ router, logger, loadSettings: elevationSettings });
    // Import GPX sans altitude : altitudes demandées à BRouter, géométrie inchangée (18/12/2026).
    const elevateImport = createImportElevation({ router, logger, loadSettings: elevationSettings });
    api.use('/hikes', hikesRouter({ logger, elevationOf, elevateImport, maxPhotos }));
    // Photos des bivouacs et POI (lot 9) : MAX_PHOTOS au plus par contenu.
    api.use('/bivouacs', bivouacsRouter({ logger, elevationOf, maxPhotos }));
    api.use('/pois', poisRouter({ logger, elevationOf, maxPhotos }));
    // Recherche dans le contenu public (lot B4).
    api.use('/search', searchRouter());
    // Profils publics (lot B6, B-40).
    api.use('/users', usersRouter());
    // Données personnelles (lot 12, T-07) : export ZIP et suppression de son compte.
    api.use('/account', accountRouter({ logger }));
    // Administration (lot 11) : réservée à l'administrateur, contrôlé côté serveur.
    api.use('/admin', requireAdmin, adminRouter({ logger, elevationOf }));
  }
  // Pages juridiques (lot 13) : API publique, avec ou sans jeton.
  api.use('/legal', legalRouter({ contactEmail, loadSettings }));
  if (vectorTilesUrl) api.use('/map', mapRouter({ vectorTilesUrl }));
  if (geocoder) api.use('/geocode', rateLimit(limits.geocode, byUser), rateLimit(limits.geocodeDay, byUser), geocodeRouter({ geocoder, logger }));
  if (router) api.use('/route', rateLimit(limits.route, byUser), routeRouter({ router, logger }));
  // routes(api) : routes supplémentaires (tests).
  routes?.(api);
  api.use(apiNotFound);
  app.use('/api', api);

  // Front : fichiers statiques servis tels quels (aucune étape de build).
  // Le service worker reçoit la liste et l'empreinte de ces fichiers (lot C1-1).
  app.get('/sw.js', serviceWorkerHandler({ publicDir: PUBLIC_DIR, vendor: VENDOR }));
  app.use(express.static(PUBLIC_DIR));
  for (const [name, dir] of Object.entries(VENDOR)) app.use(`/vendor/${name}`, express.static(dir));

  app.use(errorHandler({ onError: onError ?? ((err, req) => logger.error(err, { req })) }));

  return app;
}
