// Paramètres généraux de l'application (ADM-16, demande de Gregory, 23/12/2026), réglés par
// l'administrateur et stockés en base pour changer sans redémarrage. Un seul document (_id 'global').
// Les paramètres du calcul d'itinéraire restent dans leur collection (routing-settings.js).

import mongoose from 'mongoose';

export const HOUR_MS = 60 * 60 * 1000;

export const APP_DEFAULTS = Object.freeze({
  // Attente, en heures, entre la création d'un bivouac ou d'un POI et son passage en communautaire (COM-01).
  placeDelayHours: 24,
});

// Bornes, entiers seulement : au moins 1 h pour que le créateur puisse corriger son point, 30 jours au plus.
export const APP_LIMITS = Object.freeze({
  placeDelayHours: Object.freeze({ min: 1, max: 720 }),
});

const SETTINGS_ID = 'global';

const appSettingsSchema = new mongoose.Schema(
  {
    _id: { type: String, default: SETTINGS_ID },
    placeDelayHours: { type: Number, ...APP_LIMITS.placeDelayHours, default: APP_DEFAULTS.placeDelayHours },
  },
  { collection: 'appsettings', timestamps: true },
);

export const AppSettings = mongoose.models.AppSettings ?? mongoose.model('AppSettings', appSettingsSchema);

// Paramètres en vigueur : ceux de la base, sinon les valeurs par défaut.
export async function loadAppSettings() {
  const doc = await AppSettings.findById(SETTINGS_ID).lean();
  const settings = { ...APP_DEFAULTS };
  if (doc) for (const key of Object.keys(APP_DEFAULTS)) if (doc[key] !== undefined) settings[key] = doc[key];
  return settings;
}

export async function saveAppSettings(settings) {
  await AppSettings.findByIdAndUpdate(SETTINGS_ID, { $set: settings }, { upsert: true, runValidators: true });
}
