// Bivouac (A-50 à A-53) : collection séparée des randonnées (décision de Gregory, 14/12/2026),
// pour pouvoir, en phase B, publier un bivouac seul (B-04) et l'ajouter à une autre randonnée (B-23).
// En phase A, un bivouac est privé. Une randonnée le désigne (champ bivouacs de la randonnée) ;
// dupliquer une randonnée PARTAGE ses bivouacs entre l'original et la copie (décision de Gregory,
// 14/12/2026) : un même bivouac peut donc servir à plusieurs randonnées de son auteur.
// Le lot 4 pose le modèle ; la création et l'édition arrivent aux lots 7 et 8, les photos au lot 9.

import mongoose from 'mongoose';
import { VISIBILITIES } from './hike.js';

// Eau, abri, terrain plat : oui / non / inconnu (A-51).
export const TRISTATE = Object.freeze(['yes', 'no', 'unknown']);

const bivouacSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    visibility: { type: String, enum: VISIBILITIES, default: 'private' },

    lat: { type: Number, required: true, min: -90, max: 90 },
    lon: { type: Number, required: true, min: -180, max: 180 },
    // Calculée automatiquement (Open-Meteo, A-35), au lot 8.
    elevation: { type: Number, default: null },

    name: { type: String, default: '', trim: true, maxlength: 120 },
    description: { type: String, default: '', maxlength: 5000 },
    attributes: {
      water: { type: String, enum: TRISTATE, default: 'unknown' },
      shelter: { type: String, enum: TRISTATE, default: 'unknown' },
      flat: { type: String, enum: TRISTATE, default: 'unknown' },
      tentCapacity: { type: Number, default: null, min: 0 },
    },
    remarks: { type: String, default: '', maxlength: 5000 },
  },
  { collection: 'bivouacs', timestamps: true },
);

export const Bivouac = mongoose.models.Bivouac ?? mongoose.model('Bivouac', bivouacSchema);
