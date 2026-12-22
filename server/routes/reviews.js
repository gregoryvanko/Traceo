// Avis (B-30, B-31, B-35, lot B5), mêmes routes pour une randonnée publique et un bivouac communautaire :
//   GET    …/:id/reviews?page=       → { summary: { average, count, lastAt }, canReview, mine, reviews, page, more }
//                                      mine : mon avis, ou null ; reviews : ceux des autres, derniers
//                                      écrits ou modifiés d'abord, REVIEWS_PAGE_SIZE par page
//   POST   …/:id/reviews             { rating, comment, visitedOn? } → 201 { review, summary }
//   PATCH  …/:id/reviews/:reviewId   les mêmes champs, tous facultatifs ; son auteur seul → { review, summary }
//   DELETE …/:id/reviews/:reviewId   son auteur, même si le contenu n'est plus public, ou
//                                      l'administrateur (B-35) → { summary }
// Un avis : { id, rating, comment, visitedOn, createdAt, updatedAt, author: { id, login }, mine, canDelete }.
// Visiteur sans compte (lot B7) : il lit ; canReview dit ce qu'il pourrait faire avec un compte.
// Règles (décision de Gregory, 18/12/2026) : un avis par personne et par contenu ; ni sur sa propre
// randonnée, ni sur un POI, ni sur un bivouac de moins de 24 h.
// Erreurs : 400 INVALID_RATING, COMMENT_REQUIRED, INVALID_COMMENT, INVALID_VISIT_DATE, INVALID_PAGE,
//           REVIEW_NOT_ALLOWED ; 403 REVIEW_LOCKED ; 404 REVIEW_NOT_FOUND ; 409 REVIEW_EXISTS.

import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Review, RATING_MIN, RATING_MAX, REVIEW_COMMENT_MAX_LENGTH, reviewStatsJSON } from '../models/review.js';
import { refreshReviewStats } from '../services/reviews.js';
import { loginsOf } from '../services/place-actions.js';

export const REVIEWS_PAGE_SIZE = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

function readRating(value) {
  if (!Number.isInteger(value) || value < RATING_MIN || value > RATING_MAX) {
    throw new ApiError(400, 'INVALID_RATING', `Note entière de ${RATING_MIN} à ${RATING_MAX}`);
  }
  return value;
}

function readComment(value) {
  if (value !== undefined && typeof value !== 'string') throw new ApiError(400, 'INVALID_COMMENT', 'Commentaire invalide');
  const comment = value?.trim();
  if (!comment) throw new ApiError(400, 'COMMENT_REQUIRED', 'Commentaire obligatoire');
  if (comment.length > REVIEW_COMMENT_MAX_LENGTH) {
    throw new ApiError(400, 'INVALID_COMMENT', `Commentaire de ${REVIEW_COMMENT_MAX_LENGTH} caractères au plus`);
  }
  return comment;
}

// Jour existant, pas dans le futur (un jour de marge : la date est celle du fuseau de l'utilisateur).
function readVisitedOn(value) {
  if (value === undefined || value === null || value === '') return null;
  const date = typeof value === 'string' && /^(19|20)\d\d-\d\d-\d\d$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  const valid = date && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) && date.getTime() <= Date.now() + DAY_MS;
  if (!valid) throw new ApiError(400, 'INVALID_VISIT_DATE', 'Date de passage AAAA-MM-JJ, pas dans le futur');
  return value;
}

function readPage(value = '1') {
  const page = typeof value === 'string' && /^\d{1,4}$/.test(value) ? Number(value) : 0;
  if (page < 1) throw new ApiError(400, 'INVALID_PAGE', 'page : à partir de 1');
  return page;
}

function reviewJSON(review, logins, user) {
  const id = review.author.toString();
  const mine = id === user.id;
  return {
    id: review._id.toString(),
    rating: review.rating,
    comment: review.comment,
    visitedOn: review.visitedOn ?? null,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
    author: { id, login: logins.get(id) ?? null },
    mine,
    canDelete: mine || user.role === 'admin',
  };
}

// load(req) : contenu que l'utilisateur peut lire, sinon 404 ; allowed(doc, user) : il peut y donner un avis.
export function mountReviewRoutes(router, { kind, load, allowed, logger }) {
  const notFound = () => new ApiError(404, 'REVIEW_NOT_FOUND', 'Avis introuvable');
  const activity = (req, action, review, extra = {}) => logger.activity(action, {
    req,
    details: { object: 'review', reviewId: review._id.toString(), targetKind: kind, targetId: review.target.toString(), ...extra },
  });
  const isAuthor = (review, user) => review.author.toString() === user.id;

  async function loadAllowed(req) {
    const doc = await load(req);
    if (!allowed(doc, req.user)) {
      throw new ApiError(400, 'REVIEW_NOT_ALLOWED', 'Avis seulement sur la randonnée publique d\'un autre ou un bivouac communautaire');
    }
    return doc;
  }

  async function findReview(req) {
    const { id, reviewId } = req.params;
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(reviewId)) return null;
    return Review.findOne({ _id: reviewId, kind, target: id });
  }

  const one = async (review, user) => reviewJSON(review, await loginsOf([review.author]), user);

  router.get('/:id/reviews', async (req, res) => {
    const doc = await load(req);
    const page = readPage(req.query.page);
    const about = { kind, target: doc._id };
    const [mine, found] = await Promise.all([
      req.user.visitor ? null : Review.findOne({ ...about, author: req.user.id }),
      Review.find({ ...about, ...(req.user.visitor ? {} : { author: { $ne: req.user.id } }) })
        .sort({ updatedAt: -1, _id: -1 })
        .skip((page - 1) * REVIEWS_PAGE_SIZE)
        .limit(REVIEWS_PAGE_SIZE + 1),
    ]);
    const reviews = found.slice(0, REVIEWS_PAGE_SIZE);
    const logins = await loginsOf([mine, ...reviews].map((r) => r?.author));
    res.json({
      summary: reviewStatsJSON(doc),
      canReview: !mine && allowed(doc, req.user),
      mine: mine && reviewJSON(mine, logins, req.user),
      reviews: reviews.map((r) => reviewJSON(r, logins, req.user)),
      page,
      more: found.length > REVIEWS_PAGE_SIZE,
    });
  });

  router.post('/:id/reviews', async (req, res) => {
    const doc = await loadAllowed(req);
    const body = req.body ?? {};
    const fields = { rating: readRating(body.rating), comment: readComment(body.comment), visitedOn: readVisitedOn(body.visitedOn) };
    let review;
    try {
      review = await Review.create({ kind, target: doc._id, author: req.user.id, ...fields });
    } catch (err) {
      if (err?.code === 11000) throw new ApiError(409, 'REVIEW_EXISTS', 'Un seul avis par personne : modifiez le vôtre');
      throw err;
    }
    const summary = await refreshReviewStats(kind, doc._id);
    activity(req, ACTIVITIES.CREATE, review);
    res.status(201).json({ review: await one(review, req.user), summary });
  });

  router.patch('/:id/reviews/:reviewId', async (req, res) => {
    const doc = await loadAllowed(req);
    const review = await findReview(req);
    if (!review) throw notFound();
    // L'administrateur supprime un avis, il ne le réécrit pas.
    if (!isAuthor(review, req.user)) throw new ApiError(403, 'REVIEW_LOCKED', 'Avis d\'un autre');
    const body = req.body ?? {};
    if (body.rating !== undefined) review.rating = readRating(body.rating);
    if (body.comment !== undefined) review.comment = readComment(body.comment);
    if (body.visitedOn !== undefined) review.visitedOn = readVisitedOn(body.visitedOn);
    await review.save();
    const summary = await refreshReviewStats(kind, doc._id);
    activity(req, ACTIVITIES.UPDATE, review);
    res.json({ review: await one(review, req.user), summary });
  });

  router.delete('/:id/reviews/:reviewId', async (req, res) => {
    const review = await findReview(req);
    if (!review) throw notFound();
    const author = isAuthor(review, req.user);
    if (!author && req.user.role !== 'admin') {
      await load(req); // contenu invisible : 404, sans rien révéler
      throw new ApiError(403, 'REVIEW_LOCKED', 'Avis d\'un autre');
    }
    await review.deleteOne();
    const summary = await refreshReviewStats(kind, review.target);
    // Avis d'un autre retiré par l'administrateur : son auteur est gardé dans le journal.
    activity(req, ACTIVITIES.DELETE, review, author ? {} : { authorId: review.author.toString() });
    res.json({ summary });
  });
}
