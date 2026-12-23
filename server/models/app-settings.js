// Paramètres généraux de l'application (ADM-16, demande de Gregory, 23/12/2026), réglés par
// l'administrateur et stockés en base pour changer sans redémarrage. Un seul document (_id 'global').
// Les paramètres du calcul d'itinéraire restent dans leur collection (routing-settings.js).

import mongoose from 'mongoose';

export const HOUR_MS = 60 * 60 * 1000;

const APP_DEFAULTS = {
  // Attente, en heures, entre la création d'un bivouac ou d'un POI et son passage en communautaire (COM-01).
  placeDelayHours: 24,
  // Durée de conservation des logs, en jours (ADM-07) : LOG_RETENTION_DAYS tant que l'administrateur n'a
  // rien changé (setDefaultLogRetention, au démarrage).
  logRetentionDays: 90,
};

export const appDefaults = () => ({ ...APP_DEFAULTS });

export function setDefaultLogRetention(days) {
  APP_DEFAULTS.logRetentionDays = days;
}

// Bornes, entiers seulement : au moins 1 h pour que le créateur puisse corriger son point, 30 jours au plus.
// Logs : un an au plus, car ils contiennent des données personnelles (adresse IP).
export const APP_LIMITS = Object.freeze({
  placeDelayHours: Object.freeze({ min: 1, max: 720 }),
  logRetentionDays: Object.freeze({ min: 1, max: 365 }),
});

const SETTINGS_ID = 'global';

const appSettingsSchema = new mongoose.Schema(
  {
    _id: { type: String, default: SETTINGS_ID },
    placeDelayHours: { type: Number, ...APP_LIMITS.placeDelayHours, default: APP_DEFAULTS.placeDelayHours },
    // Sans valeur par défaut ici : absent de la base, il suit LOG_RETENTION_DAYS.
    logRetentionDays: { type: Number, ...APP_LIMITS.logRetentionDays },
  },
  { collection: 'appsettings', timestamps: true },
);

export const AppSettings = mongoose.models.AppSettings ?? mongoose.model('AppSettings', appSettingsSchema);

// Paramètres en vigueur : ceux de la base, sinon les valeurs par défaut.
export async function loadAppSettings() {
  const doc = await AppSettings.findById(SETTINGS_ID).lean();
  const settings = appDefaults();
  if (doc) for (const key of Object.keys(APP_DEFAULTS)) if (doc[key] !== undefined) settings[key] = doc[key];
  return settings;
}

// settings : seulement les valeurs changées, pour que les autres suivent toujours leur valeur par défaut.
export async function saveAppSettings(settings) {
  await AppSettings.findByIdAndUpdate(SETTINGS_ID, { $set: settings }, { upsert: true, runValidators: true });
}
