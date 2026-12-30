// Limites d'appels désactivées : les fichiers de tests créent beaucoup de comptes depuis une seule adresse.
import { LIMITS } from '../server/middleware/rate-limit.js';

export const NO_LIMITS = Object.fromEntries(Object.keys(LIMITS).map((name) => [name, { limit: Infinity, windowMs: 60000 }]));
