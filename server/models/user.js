// Comptes : utilisateurs et administrateur unique (rôle « admin », créé depuis le .env au démarrage).

import mongoose from 'mongoose';
import { HELP_IDS } from '../../public/js/help-content.js';

export const ROLES = Object.freeze(['user', 'admin']);

const userSchema = new mongoose.Schema(
  {
    // Pseudo affiché, casse conservée ; l'unicité ignore la casse (loginLower).
    login: { type: String, required: true },
    loginLower: { type: String, required: true, unique: true },
    role: { type: String, enum: ROLES, default: 'user' },

    // Jamais affiché publiquement (T-16). Absent pour l'administrateur.
    // Plusieurs comptes peuvent partager une adresse (décision de Gregory, 13/12/2026).
    email: { type: String, default: null },
    emailVerified: { type: Boolean, default: false },

    // Empreinte scrypt (server/auth/passwords.js), jamais renvoyée par l'API.
    passwordHash: { type: String, required: true },

    // Acceptation des CGU (version et date).
    cgu: {
      version: String,
      acceptedAt: Date,
    },

    // Blocage après 5 échecs (T-15).
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    // Dernier export de ses données (lot 12) : un export par minute au plus.
    lastExportAt: { type: Date, default: null },
    // Aides du premier usage déjà ouvertes (T-17) : chacune ne s'ouvre d'elle-même qu'une fois par compte.
    helpSeen: { type: [{ type: String, enum: HELP_IDS }], default: [] },
  },
  { collection: 'users', timestamps: true },
);

// Forme renvoyée par l'API : jamais l'empreinte du mot de passe ni les compteurs internes.
userSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    login: this.login,
    role: this.role,
    email: this.email,
  };
};

export const User = mongoose.models.User ?? mongoose.model('User', userSchema);
