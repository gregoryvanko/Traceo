// Favori (B-41, demande de Gregory, 22/12/2026) : randonnée PUBLIQUE d'un autre qu'un utilisateur garde
// dans « Mes enregistrements ». Un simple repère vers l'original, jamais une copie : l'utilisateur voit
// toujours la version actuelle. Redevenue privée, la randonnée n'est plus montrée, mais le favori est
// gardé et réapparaît si elle est publiée à nouveau ; supprimée, le favori l'est aussi.

import mongoose from 'mongoose';

const favoriteSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    hike: { type: mongoose.Schema.Types.ObjectId, ref: 'Hike', required: true, index: true },
  },
  { collection: 'favorites', timestamps: { createdAt: true, updatedAt: false } },
);
favoriteSchema.index({ user: 1, hike: 1 }, { unique: true });

export const Favorite = mongoose.models.Favorite ?? mongoose.model('Favorite', favoriteSchema);

// Favoris visibles d'un utilisateur, derniers ajoutés d'abord : [{ hike, addedAt }]. Seulement les
// randonnées encore publiques ; fields : champs lus.
export async function visibleFavorites(userId, fields) {
  const favorites = await Favorite.find({ user: userId }).sort({ createdAt: -1, _id: -1 });
  const hikes = await mongoose.model('Hike').find({ _id: { $in: favorites.map((f) => f.hike) }, visibility: 'public' }).select(fields);
  const byId = new Map(hikes.map((h) => [h._id.toString(), h]));
  return favorites.flatMap((f) => {
    const hike = byId.get(f.hike.toString());
    return hike ? [{ hike, addedAt: f.createdAt }] : [];
  });
}
