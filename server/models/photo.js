// Photo d'un bivouac ou d'un POI (lot 9, A-52). Une randonnée n'a PAS de photos (décision de Gregory,
// 15/12/2026). Collection séparée (décision de Gregory, 16/12/2026) : une fiche, une liste ou la couche
// de la carte ne chargent jamais les images. Chaque document garde l'image réduite et sa vignette, en
// JPEG, déjà traitées par le serveur (server/services/photos.js) : aucune métadonnée, GPS compris
// (décision de Gregory, 16/12/2026). L'original n'est pas conservé (décision de Gregory, 16/12/2026).
// Les photos suivent leur contenu : supprimées avec leur bivouac ou leur POI (deletePhotosOf).
// Bivouacs et POI communautaires (décision de Gregory, 18/12/2026) : tout utilisateur connecté ajoute
// des photos ; une photo appartient à CELUI QUI L'ENVOIE (owner), qui peut la retirer ; retirer celle
// d'un autre est une demande validée par l'administrateur. Elle reste après la suppression du compte
// de son auteur.

import mongoose from 'mongoose';

export const PHOTO_PARENTS = Object.freeze(['bivouac', 'poi']);

const photoSchema = new mongoose.Schema(
  {
    // Celui qui l'a envoyée.
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    parentKind: { type: String, enum: PHOTO_PARENTS, required: true },
    parent: { type: mongoose.Schema.Types.ObjectId, required: true },
    image: { type: Buffer, required: true },
    thumb: { type: Buffer, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
  },
  { collection: 'photos', timestamps: { createdAt: true, updatedAt: false } },
);

// Photos d'un contenu, dans l'ordre d'envoi (décision de Gregory, 16/12/2026).
photoSchema.index({ parent: 1, createdAt: 1 });

photoSchema.methods.toSummaryJSON = function toSummaryJSON() {
  return { id: this._id.toString(), owner: this.owner.toString(), width: this.width, height: this.height, createdAt: this.createdAt };
};

// Liste des photos d'un contenu, sans les images.
export async function photosOf(parentId) {
  const docs = await Photo.find({ parent: parentId }, { image: 0, thumb: 0 }).sort({ createdAt: 1, _id: 1 });
  return docs.map((p) => p.toSummaryJSON());
}

// Même liste, vue par un utilisateur : mine (envoyée par lui) et canDelete (la retirer directement :
// son auteur ou l'administrateur, décision de Gregory, 18/12/2026).
export async function photosFor(parentId, user) {
  return (await photosOf(parentId)).map((p) => {
    const mine = Boolean(user?.id) && p.owner === user.id;
    return { ...p, mine, canDelete: mine || user?.role === 'admin' };
  });
}

// Supprime les photos d'un ou plusieurs contenus (bivouacs ou POI supprimés). Renvoie leur nombre.
export async function deletePhotosOf(parentIds) {
  const ids = Array.isArray(parentIds) ? parentIds : [parentIds];
  if (!ids.length) return 0;
  const result = await Photo.deleteMany({ parent: { $in: ids } });
  return result.deletedCount ?? 0;
}

export const Photo = mongoose.models.Photo ?? mongoose.model('Photo', photoSchema);
