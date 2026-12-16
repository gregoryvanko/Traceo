// Bivouac (A-50 à A-53) : collection séparée des randonnées (décision de Gregory, 14/12/2026),
// pour pouvoir, en phase B, publier un bivouac seul (B-04) et l'ajouter à une autre randonnée (B-23).
// En phase A, un bivouac est privé. Une randonnée le désigne (champ bivouacs de la randonnée) ;
// dupliquer une randonnée PARTAGE ses bivouacs entre l'original et la copie (décision de Gregory,
// 14/12/2026) : un même bivouac peut donc servir à plusieurs randonnées de son auteur.
// Le lot 4 pose le modèle. Lot 7 : un point de passage converti en bivouac crée le bivouac (à
// l'enregistrement de la trace), le déplacer déplace le bivouac, et un bivouac retiré qui ne sert plus
// à aucune randonnée est supprimé (décision de Gregory, 15/12/2026). Photos (lot 9) :
// collection « photos » (server/models/photo.js), supprimées avec leur contenu.
// Lot 8 : attributs et remarques (A-51), altitude donnée par BRouter (décision de Gregory, 15/12/2026),
// bivouac isolé créé depuis « Mes bivouacs » (A-57), écran « Mes bivouacs » (A-55).

import mongoose from 'mongoose';
import { VISIBILITIES } from './hike.js';

// Eau, abri, terrain plat : oui / non / inconnu (A-51).
export const TRISTATE = Object.freeze(['yes', 'no', 'unknown']);
export const BIVOUAC_NAME_MAX_LENGTH = 120;
export const BIVOUAC_TEXT_MAX_LENGTH = 5000;
export const TENT_CAPACITY_MAX = 999;
// Origine (lot 8) : 'track' = créé en convertissant un point de la trace (lot 7) ; 'list' = bivouac
// isolé créé depuis « Mes bivouacs » (A-57). Seul un bivouac 'track' est supprimé automatiquement
// quand plus aucune randonnée ne l'utilise : un bivouac isolé reste dans la liste (choix de Claude,
// à valider par Gregory).
export const BIVOUAC_ORIGINS = Object.freeze(['track', 'list']);

const bivouacSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    visibility: { type: String, enum: VISIBILITIES, default: 'private' },

    lat: { type: Number, required: true, min: -90, max: 90 },
    lon: { type: Number, required: true, min: -180, max: 180 },
    // Altitude du point de sentier le plus proche, donnée par BRouter, recalculée à chaque pose ou
    // déplacement (A-51, décision de Gregory, 15/12/2026) ; null si BRouter n'en donne pas.
    elevation: { type: Number, default: null },
    origin: { type: String, enum: BIVOUAC_ORIGINS, default: 'track' },

    name: { type: String, default: '', trim: true, maxlength: BIVOUAC_NAME_MAX_LENGTH },
    description: { type: String, default: '', maxlength: BIVOUAC_TEXT_MAX_LENGTH },
    attributes: {
      water: { type: String, enum: TRISTATE, default: 'unknown' },
      shelter: { type: String, enum: TRISTATE, default: 'unknown' },
      flat: { type: String, enum: TRISTATE, default: 'unknown' },
      tentCapacity: { type: Number, default: null, min: 0, max: TENT_CAPACITY_MAX },
    },
    remarks: { type: String, default: '', maxlength: BIVOUAC_TEXT_MAX_LENGTH },
  },
  { collection: 'bivouacs', timestamps: true },
);

// Couche « mes bivouacs » de la zone visible (lot 7).
bivouacSchema.index({ owner: 1, lat: 1, lon: 1 });

// Seul le propriétaire déplace ou modifie un bivouac ; l'administrateur a tous les droits (décisions
// de Gregory, 15/12/2026).
bivouacSchema.methods.canEdit = function canEdit(user) {
  return user?.role === 'admin' || this.owner.toString() === user?.id;
};

bivouacSchema.methods.toSummaryJSON = function toSummaryJSON() {
  return {
    id: this._id.toString(),
    kind: 'bivouac',
    name: this.name,
    lat: this.lat,
    lon: this.lon,
    elevation: this.elevation ?? null,
    owner: this.owner.toString(),
  };
};

// Forme complète (fiche de « Mes bivouacs »).
bivouacSchema.methods.toFullJSON = function toFullJSON() {
  const a = this.attributes ?? {};
  return {
    ...this.toSummaryJSON(),
    description: this.description,
    attributes: {
      water: a.water ?? 'unknown',
      shelter: a.shelter ?? 'unknown',
      flat: a.flat ?? 'unknown',
      tentCapacity: a.tentCapacity ?? null,
    },
    remarks: this.remarks,
    updatedAt: this.updatedAt,
  };
};

export const Bivouac = mongoose.models.Bivouac ?? mongoose.model('Bivouac', bivouacSchema);
