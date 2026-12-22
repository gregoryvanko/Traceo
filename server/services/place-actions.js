// Actions sur un bivouac ou un POI qui passent soit directement (créateur pendant 24 h, bivouac privé,
// administrateur), soit par une demande acceptée par l'administrateur (décisions de Gregory,
// 18/12/2026) : déplacer, supprimer, retirer une photo. Même code dans les deux cas.

import { User } from '../models/user.js';
import { Bivouac } from '../models/bivouac.js';
import { Poi } from '../models/poi.js';
import { Photo, deletePhotosOf } from '../models/photo.js';
import { deleteFavoritesOf } from '../models/favorite.js';
import { deleteReviewsOf } from './reviews.js';
import { deleteRequestsOf } from '../models/place-request.js';
import { moveInHikes, detachFromHikes } from './bivouac-hikes.js';

export const PLACE_MODELS = Object.freeze({ bivouac: Bivouac, poi: Poi });

// Type du point pour la règle des 50 m : 'bivouac' ou le type du POI.
export const proximityKind = (placeKind, doc) => (placeKind === 'bivouac' ? 'bivouac' : doc.type);

// Déplace le point ; l'altitude est redemandée à BRouter ; un bivouac est déplacé pour toutes ses
// randonnées (décision de Gregory, 15/12/2026). elevationOf(point, req) : services/elevation.js.
export async function movePlace(placeKind, doc, { lat, lon }, { elevationOf, req }) {
  doc.lat = lat;
  doc.lon = lon;
  doc.elevation = await elevationOf({ lat, lon }, req);
  await doc.save();
  if (placeKind === 'bivouac') await moveInHikes(doc._id, { lat, lon });
  return doc;
}

// Supprime le point, ses photos, ses favoris, ses avis et les demandes qui le visent. Un bivouac encore utilisé : dans
// chaque randonnée, son point devient une fin d'étape sans bivouac (décision de Gregory, 15/12/2026).
// Renvoie les randonnées touchées [{ id, title }].
export async function deletePlace(placeKind, doc) {
  const detached = placeKind === 'bivouac' ? await detachFromHikes(doc._id) : [];
  await deletePhotosOf(doc._id);
  await deleteRequestsOf({ places: [doc._id] });
  await deleteFavoritesOf([doc._id]);
  await deleteReviewsOf([doc._id]);
  await doc.deleteOne();
  return detached;
}

export async function deletePhoto(photo) {
  await deleteRequestsOf({ photos: [photo._id] });
  await Photo.deleteOne({ _id: photo._id });
}

// Pseudos d'utilisateurs : Map(id → login). Un compte supprimé n'y est pas (« Utilisateur supprimé »).
export async function loginsOf(ids) {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const users = await User.find({ _id: { $in: unique } }).select('login');
  return new Map(users.map((u) => [u._id.toString(), u.login]));
}
