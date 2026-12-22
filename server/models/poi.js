// POI (A-54) : point d'eau, point de vue ou danger. Comme un bivouac, un POI est INDÉPENDANT des
// randonnées (décision de Gregory, 15/12/2026) : il n'appartient à aucune trace, s'affiche sur la
// carte dans la zone visible, et se liste avec les bivouacs (filtrable par type).
// Un POI a TOUJOURS UN NOM et devient communautaire 24 h après sa création (décisions de Gregory,
// 18/12/2026) ;
// droits communs aux bivouacs : place-rights.js. Photos (lot 9) : collection « photos »
// (server/models/photo.js), supprimées avec leur contenu.

import mongoose from 'mongoose';
import { placeRights } from './place-rights.js';
import { TEXT_INDEX_OPTIONS } from '../services/text-search.js';

// Types, liste fermée (A-54) ; d'autres pourront s'ajouter.
export const POI_TYPES = Object.freeze(['water', 'viewpoint', 'danger']);
export const POI_NAME_MAX_LENGTH = 120;
export const POI_REMARKS_MAX_LENGTH = 5000;

const poiSchema = new mongoose.Schema(
  {
    // Créateur (le POI n'appartient à personne, décision de Gregory, 18/12/2026).
    creator: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Passage en communautaire : création + 24 h (place-rights.js).
    communityAt: { type: Date, default: null },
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

// Couche de la zone visible, et recherche des voisins (règle des 50 m).
poiSchema.index({ lat: 1, lon: 1 });
// Recherche par nom (lot B4, B-10).
poiSchema.index({ name: 'text' }, { ...TEXT_INDEX_OPTIONS });

placeRights(poiSchema);

// Forme courte (couche de la carte, liste).
poiSchema.methods.toSummaryJSON = function toSummaryJSON() {
  return {
    id: this._id.toString(),
    kind: this.type,
    name: this.name,
    lat: this.lat,
    lon: this.lon,
    elevation: this.elevation ?? null,
    creator: { id: this.creator.toString() },
    pending: !this.isCommunity,
    communityAt: this.communityAt ?? null,
  };
};

// Forme complète (fiche), sans ce qui dépend de l'utilisateur (droits, créateur : routes/pois.js).
poiSchema.methods.toFullJSON = function toFullJSON() {
  return { ...this.toSummaryJSON(), remarks: this.remarks, communityAt: this.communityAt ?? null, createdAt: this.createdAt, updatedAt: this.updatedAt };
};

export const Poi = mongoose.models.Poi ?? mongoose.model('Poi', poiSchema);
