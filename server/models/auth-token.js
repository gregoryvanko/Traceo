// Jetons de connexion (opaques, stockés hachés) et jetons des liens envoyés par e-mail.

import mongoose from 'mongoose';

// Jeton de connexion : expiration glissante (TOKEN_TTL_DAYS depuis la dernière utilisation).
// La déconnexion supprime le document. L'index TTL efface aussi les jetons expirés.
const authTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    expiresAt: { type: Date, required: true },
    lastUsedAt: { type: Date, required: true },
  },
  { collection: 'authtokens', timestamps: { createdAt: true, updatedAt: false } },
);
authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthToken = mongoose.models.AuthToken ?? mongoose.model('AuthToken', authTokenSchema);

// Lien à usage unique envoyé par e-mail : vérification de l'adresse ou réinitialisation.
export const EMAIL_TOKEN_PURPOSES = Object.freeze({
  VERIFY_EMAIL: 'verify-email',
  RESET_PASSWORD: 'reset-password',
});

const emailTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
    purpose: { type: String, required: true, enum: Object.values(EMAIL_TOKEN_PURPOSES) },
    expiresAt: { type: Date, required: true },
  },
  { collection: 'emailtokens', timestamps: { createdAt: true, updatedAt: false } },
);
emailTokenSchema.index({ userId: 1, purpose: 1, createdAt: -1 });
emailTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const EmailToken = mongoose.models.EmailToken ?? mongoose.model('EmailToken', emailTokenSchema);
