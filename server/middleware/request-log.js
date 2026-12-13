// Journalise chaque appel au serveur : URL, méthode, statut, durée, utilisateur, date.
// L'entrée est écrite quand la réponse est terminée (ou la connexion coupée), sans retarder la réponse.

import { randomUUID } from 'node:crypto';

// Statut enregistré quand le client coupe la connexion avant la fin de la réponse
// (convention reprise de nginx, « client closed request »).
export const CLIENT_CLOSED_STATUS = 499;

export function requestLog({ logger }) {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    req.requestId = randomUUID();

    res.once('close', () => {
      const durationMs = Math.round(Number(process.hrtime.bigint() - start) / 1e5) / 10;
      const status = res.writableFinished ? res.statusCode : CLIENT_CLOSED_STATUS;
      logger.request(req, { status, durationMs });
    });

    next();
  };
}
