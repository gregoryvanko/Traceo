// Limite des appels sans compte à la lecture du contenu public (lot B7, choix Q15 validé par Gregory,
// 18/12/2026 ; 200 au lieu de 120 à sa demande, 23/12/2026) : VISITOR_LIMIT appels par minute et par adresse IP, puis 429 TOO_MANY_REQUESTS avec
// l'en-tête Retry-After. Sans elle, un robot pourrait aspirer tout le contenu public et charger la base.
// Les utilisateurs connectés ne sont pas concernés.
// Compteurs en mémoire, propres au processus et remis à zéro à chaque fenêtre d'une minute : rien n'est
// enregistré. L'adresse est celle de req.ip : TRUST_PROXY doit être juste, sinon tous les visiteurs
// partagent l'adresse du proxy, donc la même limite.

import { clientKey, createCounter, tooMany } from './rate-limit.js';

export { clientKey };
export const VISITOR_LIMIT = 200;

export function visitorLimit({ limit = VISITOR_LIMIT, now = Date.now } = {}) {
  const hit = createCounter({ limit, windowMs: 60 * 1000, now });
  return (req, res, next) => {
    if (!req.user?.visitor) return next();
    const wait = hit(clientKey(req.ip));
    return next(wait ? tooMany(res, wait) : undefined);
  };
}
