// Gestion centralisée des erreurs de l'API.
// Toutes les réponses d'erreur ont la même forme JSON :
//   { "error": { "code": "CODE_STABLE", "message": "Texte lisible" } }
// Le code est stable (utilisable par le front et la future app iOS) ; le message est indicatif.

// extra : champs ajoutés à l'objet error de la réponse (ex. near de PLACE_TOO_CLOSE).
export class ApiError extends Error {
  constructor(status, code, message, extra = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

// Route d'API inconnue.
export function apiNotFound(req, res, next) {
  next(new ApiError(404, 'NOT_FOUND', 'Ressource introuvable'));
}

// onError(err, req) : journalise les erreurs serveur (branché sur le journal dans app.js).
export function errorHandler({ onError = () => {} } = {}) {
  // Express reconnaît un gestionnaire d'erreurs à ses 4 paramètres.
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, next) => {
    let status = 500;
    let code = 'INTERNAL_ERROR';
    let message = 'Erreur interne du serveur';
    let extra = null;

    if (err instanceof ApiError) {
      ({ status, code, message, extra } = err);
    } else if (err.type === 'entity.parse.failed') {
      status = 400;
      code = 'INVALID_JSON';
      message = 'Corps de requête JSON invalide';
    } else if (err.type === 'entity.too.large') {
      status = 413;
      code = 'PAYLOAD_TOO_LARGE';
      message = 'Corps de requête trop volumineux';
    } else if (err instanceof URIError || (err.expose === true && err.status >= 400 && err.status < 500)) {
      // Adresse mal encodée, corps illisible (encodage, longueur…) : faute du client.
      status = 400;
      code = 'INVALID_REQUEST';
      message = 'Requête illisible';
    }

    // Seules les erreurs inattendues (5xx) sont des erreurs serveur à journaliser.
    if (status >= 500) {
      try {
        onError(err, req);
      } catch {
        // La journalisation ne doit jamais empêcher de répondre.
      }
    }

    if (res.headersSent) {
      return next(err);
    }
    // Jamais de pile d'appels ni de détail interne dans la réponse.
    res.status(status).json({ error: { code, message, ...(extra ?? {}) } });
  };
}
