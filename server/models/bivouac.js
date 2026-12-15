// Bivouac (A-50 à A-53) : collection séparée des randonnées (décision de Gregory, 14/12/2026),
// pour pouvoir, en phase B, publier un bivouac seul (B-04) et l'ajouter à une autre randonnée (B-23).
// En phase A, un bivouac est privé. Une randonnée le désigne (champ bivouacs de la randonnée) ;
// dupliquer une randonnée PARTAGE ses bivouacs entre l'original et la copie (décision de Gregory,
// 14/12/2026) : un même bivouac peut donc servir à plusieurs randonnées de son auteur.
// Le lot 4 pose le modèle. Lot 7 : un point de passage converti en bivouac crée le bivouac (à
// l'enregistrement de la trace), le déplacer déplace le bivouac, et un bivouac vide qui ne sert plus
// à aucune randonnée est supprimé (décision de Gregory, 15/12/2026). Attributs : lot 8 ; photos : lot 9.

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
    // Source à trancher au lot 8 (A-51).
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

// Couche « mes bivouacs » de la zone visible (lot 7).
bivouacSchema.index({ owner: 1, lat: 1, lon: 1 });

// Vide = rien de renseigné : ni nom, ni description, ni remarques, ni attribut (décision de Gregory,
// 15/12/2026 : un bivouac vide qui ne sert plus à aucune randonnée est supprimé).
bivouacSchema.methods.isEmpty = function isEmpty() {
  const a = this.attributes ?? {};
  return !this.name && !this.description && !this.remarks
    && ['water', 'shelter', 'flat'].every((k) => !a[k] || a[k] === 'unknown')
    && (a.tentCapacity === null || a.tentCapacity === undefined);
};

// Seul le propriétaire déplace ou modifie un bivouac ; l'administrateur a tous les droits (décisions
// de Gregory, 15/12/2026).
bivouacSchema.methods.canEdit = function canEdit(user) {
  return user?.role === 'admin' || this.owner.toString() === user?.id;
};

bivouacSchema.methods.toSummaryJSON = function toSummaryJSON() {
  return { id: this._id.toString(), name: this.name, lat: this.lat, lon: this.lon, owner: this.owner.toString() };
};

export const Bivouac = mongoose.models.Bivouac ?? mongoose.model('Bivouac', bivouacSchema);
