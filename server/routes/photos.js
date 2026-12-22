// Photos d'un bivouac ou d'un POI (lot 9, A-52), montées sur leurs routes (bivouacs.js, pois.js) :
//
//   GET    /api/<bivouacs|pois>/:id/photos                       → { photos, limit }
//   POST   /api/<bivouacs|pois>/:id/photos                       corps = le fichier JPEG ou PNG brut
//                                                                (pas de multipart) → 201 { photo, photos, limit }
//   GET    /api/<bivouacs|pois>/:id/photos/:photoId/full         image réduite (JPEG)
//   GET    /api/<bivouacs|pois>/:id/photos/:photoId/thumb        vignette (JPEG)
//   DELETE /api/<bivouacs|pois>/:id/photos/:photoId              → { photos, limit }
//
// Bivouacs et POI communautaires (décisions de Gregory, 18/12/2026) : qui voit le contenu voit ses
// photos et peut en AJOUTER (dans la limite partagée MAX_PHOTOS) ; une photo appartient à celui qui
// l'envoie. La RETIRER : son auteur ou l'administrateur ; pour la photo d'un autre, c'est une demande à
// l'administrateur (403 PHOTO_LOCKED ici, voir place-requests.js). Contenu invisible : 404. Les images exigent le
// jeton : le navigateur les télécharge par fetch (décision de Gregory, 16/12/2026), sauf celles d'un point
// COMMUNAUTAIRE, lisibles sans compte (lot B7, choix Q10 validé par Gregory, 18/12/2026).
// Le corps n'est lu qu'après le contrôle d'accès. Les images ne sont pas mises en cache (no-store), sauf
// quelques minutes dans le navigateur d'un visiteur.
// Erreurs : 400 EMPTY_PHOTO, INVALID_PHOTO ; 403 PHOTO_LOCKED ; 404 PHOTO_NOT_FOUND ; 409 PHOTO_LIMIT_REACHED ;
//           413 PHOTO_TOO_LARGE ; 415 UNSUPPORTED_PHOTO_FORMAT.

import express from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/errors.js';
import { ACTIVITIES } from '../logging/logger.js';
import { Photo, photosFor } from '../models/photo.js';
import { deletePhoto } from '../services/place-actions.js';
import { PHOTO_MAX_BYTES, processPhoto } from '../services/photos.js';

// Aucun cache : rien ne reste sur l'appareil (décision de Gregory, 16/12/2026). La fiche ouverte garde
// ses images en mémoire tant qu'elle reste ouverte (public/js/photos.js).
const IMAGE_CACHE = 'no-store';
// Visiteur : cache court, dans son navigateur seulement (jamais sur un proxy partagé).
const VISITOR_IMAGE_CACHE = 'private, max-age=300';

// Corps brut, quel que soit son Content-Type : le format est vérifié sur les octets.
const rawBody = express.raw({ type: () => true, limit: PHOTO_MAX_BYTES });
function readRaw(req, res) {
  return new Promise((resolve, reject) => {
    rawBody(req, res, (err) => {
      if (err?.type === 'entity.too.large') reject(new ApiError(413, 'PHOTO_TOO_LARGE', 'Photo trop lourde : 10 Mo au plus'));
      else if (err) reject(err);
      else resolve(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
    });
  });
}

// router : routeur du contenu ; kind : 'bivouac' | 'poi' ; load(req) : charge le contenu visible par
// l'utilisateur ou lève son 404 ; loadReadable(req) : même chose pour lire seulement (bivouac de moins
// de 24 h d'une randonnée publique, B-26) ; maxPhotos : MAX_PHOTOS ; process : traitement (injectable pour les tests).
export function mountPhotoRoutes(router, { kind, load, loadReadable = load, logger, maxPhotos, process = processPhoto }) {
  const notFound = () => new ApiError(404, 'PHOTO_NOT_FOUND', 'Photo introuvable');
  const activity = (req, action, parent, photoId) =>
    logger.activity(action, { req, details: { object: 'photo', parentKind: kind, parentId: parent._id.toString(), photoId } });

  async function loadPhoto(req, parent, projection) {
    if (!mongoose.isValidObjectId(req.params.photoId)) throw notFound();
    const photo = await Photo.findOne({ _id: req.params.photoId, parent: parent._id }, projection);
    if (!photo) throw notFound();
    return photo;
  }

  // Visiteur : photos d'un point communautaire seulement, même si une randonnée publique montre un point
  // plus récent (B-26).
  async function loadForPhotos(req) {
    const parent = await loadReadable(req);
    if (req.user.visitor && !parent.isCommunity) throw notFound();
    return parent;
  }

  router.get('/:id/photos', async (req, res) => {
    const parent = await loadForPhotos(req);
    res.json({ photos: await photosFor(parent._id, req.user), limit: maxPhotos });
  });

  router.post('/:id/photos', async (req, res) => {
    const parent = await load(req);
    const count = await Photo.countDocuments({ parent: parent._id });
    if (count >= maxPhotos) throw new ApiError(409, 'PHOTO_LIMIT_REACHED', `${maxPhotos} photos au plus`);
    const processed = await process(await readRaw(req, res));
    const photo = await Photo.create({ owner: req.user.id, parentKind: kind, parent: parent._id, ...processed });
    activity(req, ACTIVITIES.CREATE, parent, photo._id.toString());
    res.status(201).json({ photo: photo.toSummaryJSON(), photos: await photosFor(parent._id, req.user), limit: maxPhotos });
  });

  for (const size of ['full', 'thumb']) {
    const field = size === 'full' ? 'image' : 'thumb';
    router.get(`/:id/photos/:photoId/${size}`, async (req, res) => {
      const parent = await loadForPhotos(req);
      const photo = await loadPhoto(req, parent, { [field]: 1 });
      if (req.user.visitor) res.vary('Authorization');
      res.set('Cache-Control', req.user.visitor ? VISITOR_IMAGE_CACHE : IMAGE_CACHE).type('jpeg').send(photo[field]);
    });
  }

  router.delete('/:id/photos/:photoId', async (req, res) => {
    const parent = await load(req);
    const photo = await loadPhoto(req, parent, { _id: 1, owner: 1 });
    if (photo.owner.toString() !== req.user.id && req.user.role !== 'admin') {
      throw new ApiError(403, 'PHOTO_LOCKED', 'Retrait à demander à l\'administrateur');
    }
    await deletePhoto(photo);
    activity(req, ACTIVITIES.DELETE, parent, photo._id.toString());
    res.json({ photos: await photosFor(parent._id, req.user), limit: maxPhotos });
  });
}
