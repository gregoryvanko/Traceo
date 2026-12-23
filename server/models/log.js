// Modèle des logs, stockés uniquement dans MongoDB (CLAUDE.md, « Journalisation »).
// Trois types : appel (request), activité d'un utilisateur (activity), erreur serveur (error).

import mongoose from 'mongoose';

export const LOG_TYPES = Object.freeze(['request', 'activity', 'error']);

const logSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true, default: Date.now },
    type: { type: String, required: true, enum: LOG_TYPES },
    // Utilisateur connu au moment de l'événement (null pour un visiteur ou le système).
    // Sert au filtre de l'admin (ADM-06) et à la suppression de ses logs (ADM-11).
    userId: { type: mongoose.Schema.Types.ObjectId, default: null },
    // Identifiant de la requête : relie l'appel et l'erreur éventuelle qu'il a provoquée.
    requestId: { type: String, default: null },

    // Appels (et contexte des erreurs survenues pendant une requête).
    method: String,
    url: String,
    status: Number,
    durationMs: Number,
    // Client : adresse IP et navigateur (donnée personnelle, voir la politique de confidentialité).
    ip: String,
    userAgent: String,

    // Activités.
    action: String,
    details: mongoose.Schema.Types.Mixed,

    // Erreurs.
    errorName: String,
    message: String,
    stack: String,
  },
  {
    collection: 'logs',
    versionKey: false,
    // Si MongoDB est injoignable, l'écriture échoue tout de suite au lieu d'attendre :
    // la perte de ces logs est acceptée (décision de Gregory, 12/12/2026).
    bufferCommands: false,
    // L'index TTL est géré à part (ensureLogRetention), car sa durée est réglable (ADM-07).
    autoIndex: true,
  },
);

// Index pour les filtres de l'admin (type, utilisateur, période) et la suppression par utilisateur.
logSchema.index({ type: 1, date: -1 });
logSchema.index({ userId: 1, date: -1 });

export const Log = mongoose.models.Log ?? mongoose.model('Log', logSchema);

export const TTL_INDEX_NAME = 'date_ttl';

// Crée l'index TTL sur « date », ou met à jour sa durée si elle a changé (au démarrage, ou réglée par l'administrateur).
// MongoDB supprime alors lui-même les logs plus vieux que la durée (tâche de fond, toutes les ~60 s).
export async function ensureLogRetention(days, connection = mongoose.connection) {
  const expireAfterSeconds = days * 24 * 60 * 60;
  const collection = connection.db.collection('logs');

  let indexes = [];
  try {
    indexes = await collection.indexes();
  } catch (err) {
    // La collection n'existe pas encore.
    if (err.codeName !== 'NamespaceNotFound') throw err;
  }

  const existing = indexes.find((i) => i.name === TTL_INDEX_NAME);
  if (!existing) {
    await collection.createIndex({ date: 1 }, { name: TTL_INDEX_NAME, expireAfterSeconds });
  } else if (existing.expireAfterSeconds !== expireAfterSeconds) {
    await connection.db.command({
      collMod: 'logs',
      index: { name: TTL_INDEX_NAME, expireAfterSeconds },
    });
  }
  return expireAfterSeconds;
}

// Supprime tous les logs d'un utilisateur (ADM-11 : utilisé par la suppression de compte, lots 11 et 12).
export async function deleteLogsOfUser(userId) {
  const result = await Log.deleteMany({ userId });
  return result.deletedCount;
}
