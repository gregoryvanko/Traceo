// Authentification et contrôle d'accès de l'API.
//
// 1. authenticate : lit le jeton « Authorization: Bearer <jeton> », le cherche (haché) en base,
//    repousse son échéance (expiration glissante, TOKEN_TTL_DAYS) et renseigne req.user
//    ({ id, login, role }) : les logs sont ainsi rattachés à l'utilisateur.
//    Un jeton absent, inconnu ou expiré laisse req.user vide.
// 2. accessControl : tout appel est refusé sans utilisateur, sauf la liste blanche des API publiques
//    (CLAUDE.md, « Sécurité et authentification »). Sur la lecture du contenu public (VISITOR_ROUTES),
//    un appel sans jeton reçoit req.user = VISITOR ; chaque route filtre elle-même ce qu'il voit.
// 3. requireAdmin : réservé à l'administrateur, contrôlé côté serveur.

import { tokenDays } from '../auth/rules.js';
import { bearerToken, hashToken } from '../auth/tokens.js';
import { AuthToken } from '../models/auth-token.js';
import { User } from '../models/user.js';
import { ApiError } from './errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Visiteur sans compte : aucun identifiant, donc jamais auteur, créateur ni administrateur. Ne pas
// chercher en base avec son id (null trouverait les documents où le champ manque).
export const VISITOR = Object.freeze({ id: null, login: null, role: 'visitor', visitor: true });

// Lecture du contenu public sans compte (lot B7, B-09) : GET seulement, chemins relatifs à /api.
// « Mes randonnées » (GET /hikes sans bbox) est refusée par sa route ; export GPX, favoris, demandes,
// recherche de lieux et calcul d'itinéraire ne sont pas dans la liste.
export const VISITOR_ROUTES = Object.freeze([
  /^\/hikes\/?$/,
  /^\/(hikes|bivouacs)\/[^/]+\/reviews\/?$/,
  /^\/hikes\/[^/]+\/?$/,
  /^\/(bivouacs|pois)\/?$/,
  /^\/(bivouacs|pois)\/[^/]+\/?$/,
  /^\/(bivouacs|pois)\/[^/]+\/photos\/?$/,
  /^\/(bivouacs|pois)\/[^/]+\/photos\/[^/]+\/(full|thumb)\/?$/,
  /^\/search\/?$/,
  /^\/users\/[^/]+\/?$/,
  /^\/users\/[^/]+\/(hikes|places)\/?$/,
]);

// Autres API publiques (sans jeton). Chemins relatifs à /api. Toute nouvelle API publique s'ajoute ici.
export const PUBLIC_ROUTES = Object.freeze([
  { method: 'GET', path: /^\/health\/?$/ },
  // Lot 13 : versions des CGU et de la politique de confidentialité, contact de l'éditeur.
  { method: 'GET', path: /^\/legal\/?$/ },
  { method: 'POST', path: /^\/auth\/signup\/?$/ },
  { method: 'POST', path: /^\/auth\/login\/?$/ },
  { method: 'POST', path: /^\/auth\/verify-email\/[^/]+\/?$/ },
  { method: 'POST', path: /^\/auth\/forgot-password\/?$/ },
  { method: 'POST', path: /^\/auth\/reset-password\/[^/]+\/?$/ },
]);

export function isPublicRoute(method, path) {
  return PUBLIC_ROUTES.some((r) => r.method === method && r.path.test(path));
}

export function isVisitorRoute(method, path) {
  return method === 'GET' && VISITOR_ROUTES.some((route) => route.test(path));
}

export function authenticate({ tokenTtlDays }) {
  return async (req, res, next) => {
    try {
      const token = bearerToken(req);
      if (!token) return next();

      const now = new Date();
      const record = await AuthToken.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: now } });
      if (!record) return next();

      const user = await User.findById(record.userId);
      const ttl = tokenDays(user?.role, tokenTtlDays) * DAY_MS;
      // Compte supprimé, ou session d'administrateur trop ancienne.
      if (!user || record.lastUsedAt.getTime() + ttl <= now.getTime()) {
        await AuthToken.deleteOne({ _id: record._id });
        return next();
      }
      // Repousse l'échéance à chaque appel authentifié ; un jeton révoqué entre-temps reste refusé.
      const { matchedCount } = await AuthToken.updateOne({ _id: record._id }, { $set: { lastUsedAt: now, expiresAt: new Date(now.getTime() + ttl) } });
      if (!matchedCount) return next();
      req.user = { id: user._id.toString(), login: user.login, role: user.role };
      req.authTokenId = record._id;
      req.userDoc = user;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function accessControl() {
  return (req, res, next) => {
    if (req.user || isPublicRoute(req.method, req.path)) return next();
    // Un jeton refusé reste un 401, même sur le contenu public : le client doit savoir que sa session a
    // expiré, plutôt que de voir disparaître ses propres contenus.
    if (!req.get('authorization') && isVisitorRoute(req.method, req.path)) {
      req.user = VISITOR;
      return next();
    }
    return next(new ApiError(401, 'UNAUTHENTICATED', 'Authentification requise'));
  };
}

export function requireAdmin(req, res, next) {
  if (req.user?.role === 'admin') return next();
  return next(new ApiError(403, 'FORBIDDEN', 'Accès réservé à l\'administrateur'));
}
