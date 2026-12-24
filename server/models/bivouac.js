// Bivouac (A-50 à A-53) : collection séparée des randonnées (décision de Gregory, 14/12/2026).
// Bivouacs COMMUNAUTAIRES (décisions de Gregory, 18/12/2026, voir place-rights.js) : toujours nommé,
// visible de son créateur seul pendant 24 h, puis de tous, et toute randonnée peut l'utiliser (B-23). Une randonnée le désigne (champ bivouacs de la randonnée) ;
// un même bivouac peut servir à plusieurs randonnées.
// Le lot 4 pose le modèle. Lot 7 : un point de passage converti en bivouac crée le bivouac (à
// l'enregistrement de la trace), le déplacer déplace le bivouac, et un bivouac retiré qui ne sert plus
// à aucune randonnée est supprimé (décision de Gregory, 15/12/2026). Photos (lot 9) :
// collection « photos » (server/models/photo.js), supprimées avec leur contenu.
// Lot 8 : attributs et remarques (A-51), altitude donnée par BRouter (décision de Gregory, 15/12/2026),
// bivouac isolé créé depuis « Mes bivouacs » (A-57), écran « Mes bivouacs » (A-55).

import mongoose from 'mongoose';
import { placeRights } from './place-rights.js';
import { clientIdField } from '../services/client-id.js';
import { reviewStatsSchema, reviewStatsJSON } from './review.js';

// Eau, abri, terrain plat : oui / non / inconnu (A-51).
export const TRISTATE = Object.freeze(['yes', 'no', 'unknown']);
export const BIVOUAC_NAME_MAX_LENGTH = 120;
export const BIVOUAC_TEXT_MAX_LENGTH = 5000;
export const TENT_CAPACITY_MAX = 999;
// Origine (lot 8) : 'track' = créé en convertissant un point de la trace (lot 7) ou à l'import GPX ;
// 'list' = bivouac isolé, créé par le menu (A-57). Seul un bivouac 'track' encore dans ses 24 h est
// supprimé automatiquement quand plus aucune randonnée ne l'utilise ; un bivouac communautaire ne
// l'est jamais (sa suppression passe par l'administrateur).
export const BIVOUAC_ORIGINS = Object.freeze(['track', 'list']);

const bivouacSchema = new mongoose.Schema(
  {
    // Créateur (le bivouac n'appartient à personne, décision de Gregory, 18/12/2026).
    creator: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Passage en communautaire : création + délai réglé par l'admin (ADM-16, place-rights.js).
    communityAt: { type: Date, default: null },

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
    // Note moyenne, nombre et date du dernier avis (lot B5, B-31).
    reviewStats: reviewStatsSchema,
  },
  { collection: 'bivouacs', timestamps: true },
);

// Couche de la zone visible, et recherche des voisins (règle des 50 m).
bivouacSchema.index({ lat: 1, lon: 1 });

placeRights(bivouacSchema);
clientIdField(bivouacSchema);

bivouacSchema.methods.toSummaryJSON = function toSummaryJSON() {
  return {
    id: this._id.toString(),
    kind: 'bivouac',
    name: this.name,
    lat: this.lat,
    lon: this.lon,
    elevation: this.elevation ?? null,
    creator: { id: this.creator.toString() },
    pending: !this.isCommunity,
    reviews: reviewStatsJSON(this),
    communityAt: this.communityAt ?? null,
  };
};

// Forme complète (fiche), sans ce qui dépend de l'utilisateur (droits, créateur : routes/bivouacs.js).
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
    communityAt: this.communityAt ?? null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const Bivouac = mongoose.models.Bivouac ?? mongoose.model('Bivouac', bivouacSchema);
