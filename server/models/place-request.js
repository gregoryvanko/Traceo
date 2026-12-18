// Demandes à l'administrateur sur un bivouac ou un POI communautaire (décisions de Gregory,
// 18/12/2026) : n'importe quel utilisateur connecté DEMANDE de modifier la fiche (règle simplifiée du
// 18/12/2026 : après 24 h, toute modification), de déplacer le point, de le supprimer, ou de retirer
// la photo d'un autre ; rien ne change avant que l'administrateur ne valide. La fiche
// montre « demande en attente » ; acceptée, le changement se voit ; refusée, la mention disparaît
// (pas d'e-mail ni de motif). Une demande traitée (acceptée, refusée, annulée par son auteur) est
// effacée : le journal d'activité en garde la trace.
// PLUSIEURS demandes par action, une par utilisateur (décision de Gregory, 18/12/2026, choix 2 de la
// PR 64 ; « une par utilisateur » : choix de Claude). Un déplacement accepté clôt les autres demandes
// de déplacement du même point (devenues sans objet).

import mongoose from 'mongoose';

export const REQUEST_KINDS = Object.freeze(['edit', 'move', 'delete', 'photo']);
export const REQUEST_PLACE_KINDS = Object.freeze(['bivouac', 'poi']);
export const REQUEST_COMMENT_MAX_LENGTH = 500;

const requestSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: REQUEST_KINDS, required: true },
    placeKind: { type: String, enum: REQUEST_PLACE_KINDS, required: true },
    place: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    // Retrait d'une photo : la photo visée.
    photo: { type: mongoose.Schema.Types.ObjectId, default: null },
    // Modification : les champs proposés (seulement ceux qui changent), déjà validés.
    changes: { type: mongoose.Schema.Types.Mixed, default: null },
    // Déplacement : la position proposée.
    lat: { type: Number, default: null, min: -90, max: 90 },
    lon: { type: Number, default: null, min: -180, max: 180 },
    comment: { type: String, default: '', maxlength: REQUEST_COMMENT_MAX_LENGTH },
    requester: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  { collection: 'placerequests', timestamps: { createdAt: true, updatedAt: false } },
);

// Une demande en attente par action et par utilisateur (photo null pour un déplacement ou une suppression).
requestSchema.index({ place: 1, kind: 1, photo: 1, requester: 1 }, { unique: true });

requestSchema.methods.toSummaryJSON = function toSummaryJSON(user) {
  return {
    id: this._id.toString(),
    kind: this.kind,
    placeKind: this.placeKind,
    place: this.place.toString(),
    photo: this.photo?.toString() ?? null,
    ...(this.kind === 'move' ? { lat: this.lat, lon: this.lon } : {}),
    ...(this.kind === 'edit' ? { changes: this.changes ?? {} } : {}),
    comment: this.comment,
    createdAt: this.createdAt,
    mine: Boolean(user?.id) && this.requester.toString() === user.id,
  };
};

// Demandes sur un point (fiche).
export function requestsOf(placeId) {
  return PlaceRequest.find({ place: placeId }).sort({ createdAt: 1, _id: 1 });
}

// Efface les demandes sur des points supprimés, ou sur des photos retirées.
export async function deleteRequestsOf({ places = [], photos = [] } = {}) {
  const or = [];
  if (places.length) or.push({ place: { $in: places } });
  if (photos.length) or.push({ photo: { $in: photos } });
  if (!or.length) return 0;
  const result = await PlaceRequest.deleteMany({ $or: or });
  return result.deletedCount ?? 0;
}

export const PlaceRequest = mongoose.models.PlaceRequest ?? mongoose.model('PlaceRequest', requestSchema);
