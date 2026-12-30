// Journal de l'application : appels, activités des utilisateurs, erreurs serveur.
// Les entrées vont uniquement dans MongoDB (via un « store »), jamais sur la sortie standard.
// Une écriture qui échoue (MongoDB injoignable…) est abandonnée en silence : perte acceptée
// (décision de Gregory, 12/12/2026). La journalisation ne doit jamais faire échouer une requête.

import { maskObject, maskSecretValues, maskUrl } from './mask.js';

const MAX_STACK_LENGTH = 4000;

// Activités connues. Les lots suivants s'en servent (connexion au lot 2, création au lot 4…).
// La liste est indicative : une action inconnue est acceptée telle quelle.
export const ACTIVITIES = Object.freeze({
  SERVER_START: 'server.start',
  LOGIN: 'user.login',
  LOGIN_FAILED: 'user.login_failed',
  LOGOUT: 'user.logout',
  SIGNUP: 'user.signup',
  LOCKED: 'user.locked',
  EMAIL_VERIFICATION_SENT: 'user.email_verification_sent',
  EMAIL_VERIFIED: 'user.email_verified',
  PASSWORD_RESET_REQUESTED: 'user.password_reset_requested',
  PASSWORD_RESET: 'user.password_reset',
  PASSWORD_CHANGED: 'user.password_changed',
  LOGOUT_OTHERS: 'user.logout_others',
  WEAK_ADMIN_PASSWORD: 'admin.weak_password',
  ADMIN_SYNC: 'admin.sync',
  // Lot 11 : suppression d'un compte (par l'admin ou, au lot 12, par l'utilisateur) et réglages BRouter.
  USER_DELETED: 'user.deleted',
  ROUTING_SETTINGS: 'admin.routing_settings',
  APP_SETTINGS: 'admin.app_settings', // paramètres généraux (ADM-16)
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  PUBLISH: 'publish',
  UNPUBLISH: 'unpublish',
  FAVORITE: 'favorite', // favoris (B-41)
  UNFAVORITE: 'unfavorite',
  IMPORT: 'import',
  EXPORT: 'export',
  OFFLINE: 'offline', // randonnée gardée sur l'appareil (lot C1-5)
  // Demandes à l'administrateur sur un bivouac ou un POI communautaire (18/12/2026).
  REQUEST: 'request.create',
  REQUEST_CANCELLED: 'request.cancel',
  REQUEST_ACCEPTED: 'request.accept',
  REQUEST_REFUSED: 'request.refuse',
});

function truncate(text, max) {
  if (typeof text !== 'string' || text.length <= max) return text;
  return `${text.slice(0, max)}… [tronqué]`;
}

function userIdOf(req) {
  // Renseigné par le middleware d'authentification (server/middleware/auth.js).
  return req?.user?.id ?? req?.user?._id ?? null;
}

// Adresse IP et navigateur du client (décision de Gregory, 13/12/2026 ; à mentionner dans la
// politique de confidentialité, docs/confidentialite.md). Derrière un proxy inverse, req.ip est
// l'adresse réelle grâce au réglage « trust proxy » (variable TRUST_PROXY).
const MAX_USER_AGENT_LENGTH = 300;
function clientOf(req) {
  const userAgent = req?.get?.('user-agent') ?? req?.headers?.['user-agent'];
  return {
    ip: req?.ip ?? req?.socket?.remoteAddress ?? null,
    userAgent: userAgent ? truncate(userAgent, MAX_USER_AGENT_LENGTH) : null,
  };
}

// store.insert(entry) : enregistre une entrée (renvoie une promesse).
// secretValues : valeurs des variables secrètes de la configuration, à masquer partout.
export function createLogger({ store, secretValues = [] }) {
  const secrets = secretValues.filter(Boolean);

  function write(entry) {
    let pending;
    try {
      pending = Promise.resolve(store.insert({ date: new Date(), ...entry }));
    } catch {
      return Promise.resolve();
    }
    return pending.catch(() => {});
  }

  return {
    // Appel HTTP terminé. Le corps de la requête n'est jamais conservé (décision de Gregory, 13/12/2026).
    request(req, { status, durationMs }) {
      return write({
        type: 'request',
        userId: userIdOf(req),
        requestId: req.requestId ?? null,
        method: req.method,
        url: maskUrl(req.originalUrl ?? req.url ?? '', secrets),
        status,
        durationMs,
        ...clientOf(req),
      });
    },

    // Activité d'un utilisateur : logger.activity('user.login', { req }) ou { userId }.
    activity(action, { req, userId, details } = {}) {
      return write({
        type: 'activity',
        action,
        userId: userId ?? userIdOf(req),
        requestId: req?.requestId ?? null,
        details: details === undefined ? undefined : maskObject(details, secrets),
        ...(req ? clientOf(req) : {}),
      });
    },

    // Erreur côté serveur, pendant une requête (req fourni) ou hors requête.
    error(err, { req } = {}) {
      const e = err instanceof Error ? err : new Error(String(err));
      return write({
        type: 'error',
        userId: userIdOf(req),
        requestId: req?.requestId ?? null,
        method: req?.method,
        url: req ? maskUrl(req.originalUrl ?? req.url ?? '', secrets) : undefined,
        ...(req ? clientOf(req) : {}),
        errorName: e.name,
        message: maskSecretValues(e.message, secrets),
        stack: truncate(maskSecretValues(e.stack ?? '', secrets), MAX_STACK_LENGTH),
      });
    },
  };
}

// Journal qui n'enregistre rien (tests, ou application créée sans journal).
export const silentLogger = Object.freeze({
  request: async () => {},
  activity: async () => {},
  error: async () => {},
});
