// Limite des appels sans compte à la lecture du contenu public (lot B7, choix Q15 validé par Gregory,
// 18/12/2026 ; 200 au lieu de 120 à sa demande, 23/12/2026) : VISITOR_LIMIT appels par minute et par adresse IP, puis 429 TOO_MANY_REQUESTS avec
// l'en-tête Retry-After. Sans elle, un robot pourrait aspirer tout le contenu public et charger la base.
// Les utilisateurs connectés ne sont pas concernés.
// Compteurs en mémoire, propres au processus et remis à zéro à chaque fenêtre d'une minute : rien n'est
// enregistré. L'adresse est celle de req.ip : TRUST_PROXY doit être juste, sinon tous les visiteurs
// partagent l'adresse du proxy, donc la même limite.

import { isIPv6 } from 'node:net';
import { ApiError } from './errors.js';

export const VISITOR_LIMIT = 200;
const WINDOW_MS = 60 * 1000;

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

export function visitorLimit({ limit = VISITOR_LIMIT, now = Date.now } = {}) {
  let counts = new Map();
  let windowEnd = 0;
  return (req, res, next) => {
    if (!req.user?.visitor) return next();
    const time = now();
    if (time >= windowEnd) {
      counts = new Map();
      windowEnd = time + WINDOW_MS;
    }
    const key = clientKey(req.ip);
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    if (count <= limit) return next();
    res.set('Retry-After', String(Math.ceil((windowEnd - time) / 1000)));
    return next(new ApiError(429, 'TOO_MANY_REQUESTS', 'Trop de demandes : réessayez dans une minute'));
  };
}
