// Randonnée à garder sur l'appareil (lot C1-5, C-01 à C-07) : ce que le client doit emporter. Les tuiles de
// la carte ne passent pas par ce serveur (C-22) : il en donne la liste, le client les télécharge à leur source.

import mongoose from 'mongoose';
import { zoneOf, MIN_ZOOM, MAX_ZOOM } from '../../public/js/offline-zone.js';
import { ApiError } from '../middleware/errors.js';
import { Bivouac } from '../models/bivouac.js';
import { Hike } from '../models/hike.js';
import { Photo } from '../models/photo.js';
import { visibleFilter } from '../models/place-rights.js';
import { Poi } from '../models/poi.js';
import { bboxFilter } from '../routes/place-fields.js';
import { loginsOf } from './place-actions.js';

// Poids moyen d'une tuile, pour la taille annoncée : 43 Ko mesurés à Rixensart, 20 au Mont-Blanc, 150 à
// Bruxelles (docs/plan-phase-c1.md, section 2). Un ordre de grandeur, pas une promesse.
export const TILE_BYTES = 45_000;
// Au-delà (quatre téléchargements de 3 000 tuiles, C-22), la randonnée est refusée : loin du cadre d'usage de
// 4 jours (C-18).
export const MAX_TILES = 12_000;

// Q2 (Gregory, 23/12/2026) : les siennes et les publiques ; pas les privées des autres, même pour l'admin.
export const canTakeOffline = (hike, user) => hike.visibility === 'public' || hike.owner.toString() === user.id;

// Change dès que la randonnée ou un de ses bivouacs change (C-06). Un avis n'est pas une modification.
async function versionsOf(hikes) {
  const ids = hikes.flatMap((h) => h.bivouacs ?? []);
  const docs = ids.length ? await Bivouac.find({ _id: { $in: ids } }).select('updatedAt') : [];
  const updatedAt = new Map(docs.map((b) => [b._id.toString(), b.updatedAt.getTime()]));
  return new Map(hikes.map((h) => [
    h._id.toString(),
    String(Math.max(h.updatedAt.getTime(), ...(h.bivouacs ?? []).map((id) => updatedAt.get(id.toString()) ?? 0))),
  ]));
}

function zoneOfHike(hike) {
  const points = (hike.waypoints ?? []).map((w) => [w.lat, w.lon]);
  for (const segment of hike.segments ?? []) for (const [lon, lat] of segment.coordinates) points.push([lat, lon]);
  if ((hike.waypoints ?? []).length < 2) throw new ApiError(400, 'HIKE_WITHOUT_TRACK', 'Randonnée sans trace');
  return zoneOf(points);
}

async function photosOf(ids) {
  const photos = new Map();
  const rows = await Photo.aggregate([
    { $match: { parent: { $in: ids } } },
    { $sort: { createdAt: 1, _id: 1 } },
    { $project: { parent: 1, width: 1, height: 1, bytes: { $add: [{ $binarySize: '$image' }, { $binarySize: '$thumb' }] } } },
  ]);
  for (const { _id, parent, ...photo } of rows) {
    const key = parent.toString();
    if (!photos.has(key)) photos.set(key, []);
    photos.get(key).push({ id: _id.toString(), ...photo });
  }
  return photos;
}

// Bivouacs et POI de la zone que l'utilisateur voit, et tous ceux de la randonnée ; fiches en lecture seule.
async function placesOf(hike, zone, user, maxPhotos) {
  const bbox = bboxFilter(zone.bbox);
  const mine = await Hike.distinct('bivouacs', { owner: user.id });
  const [bivouacs, pois, own] = await Promise.all([
    Bivouac.find({ ...bbox, ...visibleFilter(user, mine) }),
    Poi.find({ ...bbox, ...visibleFilter(user) }),
    Bivouac.find({ _id: { $in: hike.bivouacs ?? [] } }),
  ]);
  const ownIds = new Set(own.map((b) => b._id.toString()));
  const docs = [...own, ...[...bivouacs, ...pois].filter((d) => !ownIds.has(d._id.toString()) && zone.contains(d))];
  const [logins, photos] = await Promise.all([loginsOf(docs.map((d) => d.creator)), photosOf(docs.map((d) => d._id))]);
  return docs.map((doc) => ({
    ...doc.toFullJSON(),
    creator: doc.creatorJSON(logins),
    canEdit: false,
    canMove: false,
    canDelete: false,
    readOnly: true,
    photos: photos.get(doc._id.toString()) ?? [],
    photoLimit: maxPhotos,
  }));
}

// summary : seulement les tailles, pour les annoncer avant le téléchargement (C-04).
export async function offlineHike(hike, user, { maxPhotos, summary = false }) {
  const zone = zoneOfHike(hike);
  const tiles = zone.tiles(MAX_TILES);
  if (!tiles) throw new ApiError(400, 'OFFLINE_ZONE_TOO_LARGE', 'Zone trop grande pour être gardée sur l\'appareil');
  const [places, versions] = await Promise.all([placesOf(hike, zone, user, maxPhotos), versionsOf([hike])]);
  const photos = places.flatMap((p) => p.photos);
  return {
    version: versions.get(hike._id.toString()),
    tileCount: tiles.length,
    estimatedBytes: tiles.length * TILE_BYTES,
    photoCount: photos.length,
    photoBytes: photos.reduce((sum, p) => sum + p.bytes, 0),
    ...(summary ? {} : { places, zone: { minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM, tiles } }),
  };
}

// État des randonnées gardées sur l'appareil (C-06) : available false = plus lisible, à effacer.
export async function offlineStatuses(ids, user) {
  const hikes = await Hike.find({ _id: { $in: ids.filter((id) => mongoose.isValidObjectId(id)) } })
    .select('owner visibility updatedAt bivouacs');
  const available = hikes.filter((h) => canTakeOffline(h, user));
  const versions = await versionsOf(available);
  return ids.map((id) => ({ id, available: versions.has(id), version: versions.get(id) ?? null }));
}
