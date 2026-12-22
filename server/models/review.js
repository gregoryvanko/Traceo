// Avis (B-30, lot B5) : note de 1 à 5, commentaire et date de passage facultative, laissés par un
// utilisateur sur la randonnée PUBLIQUE d'un autre ou sur un bivouac COMMUNAUTAIRE. Un seul par personne
// et par contenu (index unique). Règles et routes : routes/reviews.js ; note moyenne : services/reviews.js.

import mongoose from 'mongoose';

export const REVIEW_KINDS = Object.freeze(['hike', 'bivouac']);
export const RATING_MIN = 1;
export const RATING_MAX = 5;
export const REVIEW_COMMENT_MAX_LENGTH = 2000;

const reviewSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: REVIEW_KINDS, required: true },
    target: { type: mongoose.Schema.Types.ObjectId, required: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    rating: { type: Number, required: true, min: RATING_MIN, max: RATING_MAX },
    comment: { type: String, required: true, maxlength: REVIEW_COMMENT_MAX_LENGTH },
    // Jour du passage, AAAA-MM-JJ : un jour, pas un instant (aucun fuseau horaire).
    visitedOn: { type: String, default: null },
  },
  { collection: 'reviews', timestamps: true },
);
reviewSchema.index({ target: 1, author: 1 }, { unique: true });
reviewSchema.index({ target: 1, updatedAt: -1 });
reviewSchema.index({ author: 1 });

// Avis d'un contenu, gardés avec lui (recherche, listes) : note moyenne arrondie au dixième, comme elle
// est affichée ; nombre ; date du dernier avis écrit ou modifié (B-31). Tenu à jour par services/reviews.js.
export const reviewStatsSchema = {
  average: { type: Number, default: null },
  count: { type: Number, default: 0 },
  lastAt: { type: Date, default: null },
};
export const reviewStatsJSON = (doc) => ({
  average: doc.reviewStats?.average ?? null,
  count: doc.reviewStats?.count ?? 0,
  lastAt: doc.reviewStats?.lastAt ?? null,
});

export const Review = mongoose.models.Review ?? mongoose.model('Review', reviewSchema);
