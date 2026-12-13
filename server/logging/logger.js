// Journal de l'application : appels, activités des utilisateurs, erreurs serveur.
// Les entrées vont uniquement dans MongoDB (via un « store »), jamais sur la sortie standard.
// Une écriture qui échoue (MongoDB injoignable…) est abandonnée en silence : perte acceptée
// (décision de Gregory, 12/12/2026). La journalisation ne doit jamais faire échouer une requête.

import { maskObject, maskSecretValues, maskUrl } from './mask.js';

// Taille maximale du corps de requête conservé (en caractères, après masquage).
export const MAX_BODY_LENGTH = 2000;
const MAX_STACK_LENGTH = 4000;

// Activités connues. Les lots suivants s'en servent (connexion au lot 2, création au lot 4…).
// La liste est indicative : une action inconnue est acceptée telle quelle.
export const ACTIVITIES = Object.freeze({
  SERVER_START: 'server.start',
  LOGIN: 'user.login',
  LOGIN_FAILED: 'user.login_failed',
  LOGOUT: 'user.logout',
  SIGNUP: 'user.signup',
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  PUBLISH: 'publish',
  IMPORT: 'import',
  EXPORT: 'export',
});

function truncate(text, max) {
  if (typeof text !== 'string' || text.length <= max) return text;
  return `${text.slice(0, max)}… [tronqué]`;
}

function userIdOf(req) {
  // Le middleware d'authentification (lot 2) renseignera req.user.id.
  return req?.user?.id ?? req?.user?._id ?? null;
}

// Corps JSON masqué et tronqué. Les corps non JSON (fichiers, photos) ne sont pas conservés.
function bodyOf(req, secretValues) {
  const body = req?.body;
  if (!body || typeof body !== 'object' || Object.keys(body).length === 0) return undefined;
  if (Buffer.isBuffer(body)) return undefined;
  try {
    return truncate(JSON.stringify(maskObject(body, secretValues)), MAX_BODY_LENGTH);
  } catch {
    return undefined;
  }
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
    // Appel HTTP terminé.
    request(req, { status, durationMs }) {
      return write({
        type: 'request',
        userId: userIdOf(req),
        requestId: req.requestId ?? null,
        method: req.method,
        url: maskUrl(req.originalUrl ?? req.url ?? '', secrets),
        status,
        durationMs,
        body: bodyOf(req, secrets),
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
