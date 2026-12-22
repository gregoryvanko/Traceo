// Favori (B-41, demandes de Gregory, 22/12/2026) : randonnée PUBLIQUE, bivouac ou POI COMMUNAUTAIRE d'un
// autre, gardé par un utilisateur dans « Mes enregistrements ». Un simple repère vers l'original, jamais
// une copie : l'utilisateur voit toujours la version actuelle. Règles et lecture : services/favorites.js.

import mongoose from 'mongoose';

export const FAVORITE_KINDS = Object.freeze(['hike', 'bivouac', 'poi']);

const favoriteSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: FAVORITE_KINDS, required: true },
    target: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  },
  { collection: 'favorites', timestamps: { createdAt: true, updatedAt: false } },
);
favoriteSchema.index({ user: 1, target: 1 }, { unique: true });

export const Favorite = mongoose.models.Favorite ?? mongoose.model('Favorite', favoriteSchema);

export const isFavorite = async (user, target) => Boolean(user.id && await Favorite.exists({ user: user.id, target }));

// Contenus supprimés : leurs favoris aussi.
export const deleteFavoritesOf = (targets) => Favorite.deleteMany({ target: { $in: targets } });
