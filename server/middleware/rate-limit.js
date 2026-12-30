// Limites d'appels (audit de sécurité, 30/12/2026) : par adresse IP pour les API d'authentification, par
// compte pour ce qui coûte cher (recherche de lieux, itinéraires, imports, photos). Au-delà :
// 429 TOO_MANY_REQUESTS avec Retry-After. Compteurs en mémoire, propres au processus : rien n'est enregistré.
// Les limites par adresse restent larges : derrière un proxy mal déclaré (TRUST_PROXY), plusieurs personnes
// partagent la même.

import { isIPv6 } from 'node:net';
import { ApiError } from './errors.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

export const LIMITS = Object.freeze({
  signup: { limit: 20, windowMs: HOUR },
  login: { limit: 60, windowMs: 15 * MINUTE },
  link: { limit: 20, windowMs: HOUR }, // mot de passe oublié, liens reçus par e-mail
  mailPerAddress: { limit: 10, windowMs: 24 * HOUR }, // e-mails d'un même type vers une même adresse
  geocode: { limit: 30, windowMs: MINUTE },
  geocodeDay: { limit: 200, windowMs: 24 * HOUR }, // le quota d'OpenRouteService est commun à tous
  route: { limit: 600, windowMs: MINUTE, parallel: 6 },
  import: { limit: 20, windowMs: 10 * MINUTE, parallel: 2 },
  photo: { limit: 60, windowMs: 10 * MINUTE, parallel: 3 },
});

// Une connexion IPv6 dispose de tout un réseau /64 : c'est lui qui est compté, pas l'adresse.
export function clientKey(ip = '') {
  const plain = ip.replace(/^::ffff:(?=\d+\.)/i, '');
  if (!isIPv6(plain)) return plain;
  const [head, tail] = plain.split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':');
}

// hit(key) → 0 si l'appel passe, sinon l'attente en secondes. Tous les compteurs repartent à zéro ensemble.
export function createCounter({ limit, windowMs, now = Date.now }) {
  let counts = new Map();
  let windowEnd = 0;
  return function hit(key) {
    const time = now();
    if (time >= windowEnd) {
      counts = new Map();
      windowEnd = time + windowMs;
    }
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    return count <= limit ? 0 : Math.ceil((windowEnd - time) / 1000);
  };
}

export function tooMany(res, seconds) {
  res.set('Retry-After', String(seconds));
  return new ApiError(429, 'TOO_MANY_REQUESTS', 'Trop de demandes : réessayez plus tard');
}

export const byAddress = (req) => clientKey(req.ip);
export const byUser = (req) => req.user?.id ?? null;

// key(req) : ce qui est compté ; null : pas de limite. parallel : appels en cours en même temps.
export function rateLimit({ limit, windowMs, parallel = Infinity, now }, key) {
  const hit = createCounter({ limit, windowMs, now });
  const running = new Map();
  return (req, res, next) => {
    const id = key(req);
    if (id === null) return next();
    const wait = hit(id);
    if (wait) return next(tooMany(res, wait));
    if (parallel === Infinity) return next();
    const count = running.get(id) ?? 0;
    if (count >= parallel) return next(tooMany(res, 1));
    running.set(id, count + 1);
    res.once('close', () => {
      const left = running.get(id) - 1;
      if (left > 0) running.set(id, left);
      else running.delete(id);
    });
    return next();
  };
}
