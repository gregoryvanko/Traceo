// Paramètres du profil BRouter « hiking-mountain » (ADM-13) : globaux, stockés en base pour être
// modifiables à chaud par l'administrateur (H-42). Un seul document (_id 'global').
// L'écran d'administration arrive au lot 11 ; le lot 5 ne fait que les lire, avec les valeurs par
// défaut du profil officiel tant que l'administrateur n'a rien changé.

import mongoose from 'mongoose';

// Valeurs par défaut du profil officiel (docs/administration.md, ADM-13).
export const ROUTING_DEFAULTS = Object.freeze({
  hiking_routes_preference: 0.2,
  SAC_scale_limit: 3,
  SAC_scale_preferred: 1,
  consider_elevation: false,
  consider_noise: false,
  consider_river: false,
  consider_forest: false,
  consider_town: false,
  iswet: false,
  allow_steps: true,
  allow_ferries: true,
});

const SETTINGS_ID = 'global';

const routingSettingsSchema = new mongoose.Schema(
  {
    _id: { type: String, default: SETTINGS_ID },
    hiking_routes_preference: { type: Number, min: 0.1, max: 2, default: ROUTING_DEFAULTS.hiking_routes_preference },
    SAC_scale_limit: { type: Number, min: 0, max: 6, default: ROUTING_DEFAULTS.SAC_scale_limit },
    SAC_scale_preferred: { type: Number, min: 0, max: 6, default: ROUTING_DEFAULTS.SAC_scale_preferred },
    consider_elevation: { type: Boolean, default: false },
    consider_noise: { type: Boolean, default: false },
    consider_river: { type: Boolean, default: false },
    consider_forest: { type: Boolean, default: false },
    consider_town: { type: Boolean, default: false },
    iswet: { type: Boolean, default: false },
    allow_steps: { type: Boolean, default: true },
    allow_ferries: { type: Boolean, default: true },
  },
  { collection: 'routingsettings', timestamps: true },
);

export const RoutingSettings = mongoose.models.RoutingSettings
  ?? mongoose.model('RoutingSettings', routingSettingsSchema);

// Paramètres en vigueur : ceux de la base, sinon les valeurs par défaut. Lus à chaque calcul, pour
// qu'un changement de l'administrateur s'applique au calcul suivant sans redémarrage.
export async function loadRoutingSettings() {
  const doc = await RoutingSettings.findById(SETTINGS_ID).lean();
  const settings = { ...ROUTING_DEFAULTS };
  if (doc) for (const key of Object.keys(ROUTING_DEFAULTS)) if (doc[key] !== undefined) settings[key] = doc[key];
  return settings;
}
