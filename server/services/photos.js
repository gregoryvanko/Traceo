// Traitement d'une photo envoyée (lot 9, A-52), fait côté serveur (décision de Gregory, 13/12/2026).
//
// Décisions de Gregory (16/12/2026) :
//   - JPEG et PNG seulement, 10 Mo au plus ; le type est lu dans les premiers octets du fichier, pas
//     dans son nom ni dans l'en-tête Content-Type (un HEIC renommé en .jpg est refusé) ;
//   - l'image est ré-encodée avec sharp : redressée selon son orientation, réduite à PHOTO_MAX_SIDE px
//     au plus grand côté, et une vignette de THUMB_MAX_SIDE px est créée ; l'original n'est pas gardé ;
//   - TOUTES les métadonnées sont retirées, GPS compris (sharp n'en recopie aucune par défaut) ;
//   - tout est enregistré en JPEG ; un PNG transparent prend un fond blanc.

import sharp from 'sharp';
import { ApiError } from '../middleware/errors.js';

export const PHOTO_MAX_BYTES = 10 * 1024 * 1024; // 10 Mo (Gregory, 17/12/2026 ; 5 Mo avant)
export const PHOTO_MAX_SIDE = 2048;
export const THUMB_MAX_SIDE = 400;
// Choix de Claude, à valider : bon compromis poids / qualité pour une photo de téléphone.
const PHOTO_QUALITY = 82;
const THUMB_QUALITY = 75;
// Refuse les images démesurées (bombe de décompression) : 100 mégapixels.
const MAX_INPUT_PIXELS = 100_000_000;

// 'jpeg', 'png' ou null d'après la signature du fichier.
export function detectFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  return null;
}

async function encode(buffer, side, quality) {
  return sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' })
    .rotate() // applique l'orientation EXIF, qui disparaît ensuite avec les autres métadonnées
    .resize(side, side, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
}

// Renvoie { image, thumb, width, height } ou lève une ApiError :
// 400 EMPTY_PHOTO, 413 PHOTO_TOO_LARGE, 415 UNSUPPORTED_PHOTO_FORMAT, 400 INVALID_PHOTO.
export async function processPhoto(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new ApiError(400, 'EMPTY_PHOTO', 'Aucune image reçue');
  if (buffer.length > PHOTO_MAX_BYTES) throw new ApiError(413, 'PHOTO_TOO_LARGE', 'Photo trop lourde : 10 Mo au plus');
  if (!detectFormat(buffer)) throw new ApiError(415, 'UNSUPPORTED_PHOTO_FORMAT', 'Formats acceptés : JPEG et PNG');
  try {
    const full = await encode(buffer, PHOTO_MAX_SIDE, PHOTO_QUALITY);
    const thumb = await encode(buffer, THUMB_MAX_SIDE, THUMB_QUALITY);
    return { image: full.data, thumb: thumb.data, width: full.info.width, height: full.info.height };
  } catch {
    throw new ApiError(400, 'INVALID_PHOTO', 'Image illisible');
  }
}
