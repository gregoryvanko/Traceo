// POI (A-54) : point d'eau, point de vue ou danger. Comme un bivouac, un POI est INDÉPENDANT des
// randonnées (décision de Gregory, 15/12/2026) : il n'appartient à aucune trace, s'affiche sur la
// carte dans la zone visible, et se gère dans la même liste que les bivouacs (« Mes bivouacs »,
// filtrable par type). Privé en phase A, comme les bivouacs : seul son auteur le voit (et l'admin) ;
// la publication arrive en phase B (décision de Gregory, 15/12/2026). Photos (lot 9) :
// collection « photos » (server/models/photo.js), supprimées avec leur contenu.

import mongoose from 'mongoose';
import { VISIBILITIES } from './hike.js';

// Types, liste fermée (A-54) ; d'autres pourront s'ajouter.
export const POI_TYPES = Object.freeze(['water', 'viewpoint', 'danger']);
export const POI_NAME_MAX_LENGTH = 120;
export const POI_REMARKS_MAX_LENGTH = 5000;

const poiSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    visibility: { type: String, enum: VISIBILITIES, default: 'private' },
    type: { type: String, enum: POI_TYPES, required: true },

    lat: { type: Number, required: true, min: -90, max: 90 },
    lon: { type: Number, required: true, min: -180, max: 180 },
    // Altitude du point de sentier le plus proche, donnée par BRouter (même règle que les bivouacs).
    elevation: { type: Number, default: null },

    name: { type: String, default: '', trim: true, maxlength: POI_NAME_MAX_LENGTH },
    remarks: { type: String, default: '', maxlength: POI_REMARKS_MAX_LENGTH },
  },
  { collection: 'pois', timestamps: true },
);

// Couche de la zone visible.
poiSchema.index({ owner: 1, lat: 1, lon: 1 });

// Seul l'auteur modifie un POI ; l'administrateur a tous les droits.
poiSchema.methods.canEdit = function canEdit(user) {
  return user?.role === 'admin' || this.owner.toString() === user?.id;
};

// Forme courte (couche de la carte, liste).
poiSchema.methods.toSummaryJSON = function toSummaryJSON() {
  return {
    id: this._id.toString(),
    kind: this.type,
    name: this.name,
    lat: this.lat,
    lon: this.lon,
    elevation: this.elevation ?? null,
    owner: this.owner.toString(),
  };
};

// Forme complète (fiche).
poiSchema.methods.toFullJSON = function toFullJSON() {
  return { ...this.toSummaryJSON(), remarks: this.remarks, updatedAt: this.updatedAt };
};

export const Poi = mongoose.models.Poi ?? mongoose.model('Poi', poiSchema);
