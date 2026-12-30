// Tests des photos du lot 9 (bivouacs et POI seulement).
// Première partie : traitement de l'image (sharp), sans base. Seconde partie : API contre une vraie
// base MongoDB, ignorée sauf si TEST_MONGODB_URI est défini. La base indiquée est VIDÉE par ces tests
// (nom suffixé « -photos ») : ne jamais pointer vers une base réelle.

import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { processPhoto, detectFormat, PHOTO_MAX_SIDE, THUMB_MAX_SIDE } from '../server/services/photos.js';
import { createApp } from '../server/app.js';
import { NO_LIMITS } from './no-limits.js';
import { createLogger } from '../server/logging/logger.js';
import { createMemoryMailer } from '../server/mail/mailer.js';
import { ensureAdmin } from '../server/auth/admin.js';
import { User } from '../server/models/user.js';
import { AuthToken, EmailToken } from '../server/models/auth-token.js';
import { Hike } from '../server/models/hike.js';
import { Bivouac } from '../server/models/bivouac.js';
import { Poi } from '../server/models/poi.js';
import { Photo } from '../server/models/photo.js';

// ---- Jeu de photos de test -------------------------------------------------------------------

const GPS = { GPSLatitudeRef: 'N', GPSLatitude: '45/1 30/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '6/1 15/1 0/1' };

// JPEG 3000 × 2000 avec position GPS, appareil, date et commentaire.
async function jpegWithMetadata({ width = 3000, height = 2000, orientation } = {}) {
  let img = sharp({ create: { width, height, channels: 3, background: '#3366aa' } })
    .jpeg()
    .withExif({ IFD0: { Make: 'Appareil', Model: 'Modèle', Artist: 'Gregory' }, IFD2: { DateTimeOriginal: '2026:07:14 08:00:00' }, IFD3: GPS });
  if (orientation) img = img.withMetadata({ orientation });
  return img.toBuffer();
}
const pngWithAlpha = () => sharp({ create: { width: 800, height: 600, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
// En-tête d'un fichier HEIC (iPhone) : « ftypheic » à l'octet 4.
const heic = () => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic'), Buffer.alloc(200)]);
// 6 Mo commençant comme un JPEG.
const tooLarge = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(11 * 1024 * 1024)]);

async function assertNoMetadata(buffer) {
  const meta = await sharp(buffer).metadata();
  assert.equal(meta.format, 'jpeg');
  assert.equal(meta.exif, undefined, 'aucune donnée EXIF (GPS compris)');
  assert.equal(meta.xmp, undefined, 'aucune donnée XMP');
  assert.equal(meta.iptc, undefined, 'aucune donnée IPTC');
  assert.equal(meta.orientation, undefined);
  return meta;
}

test('format reconnu par la signature, pas par le nom', () => {
  assert.equal(detectFormat(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 0, 0, 0])), 'jpeg');
  assert.equal(detectFormat(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'png');
  assert.equal(detectFormat(heic()), null);
  assert.equal(detectFormat(Buffer.from('GIF89a......')), null);
});

test('JPEG : réduit à 2048 px, vignette 400 px, toutes les métadonnées retirées (GPS compris)', async () => {
  const source = await jpegWithMetadata();
  assert.ok((await sharp(source).metadata()).exif, 'la source a bien des métadonnées');
  const out = await processPhoto(source);
  assert.equal(out.width, PHOTO_MAX_SIDE);
  assert.equal(out.height, Math.round((2000 * PHOTO_MAX_SIDE) / 3000));
  const full = await assertNoMetadata(out.image);
  assert.equal(full.width, PHOTO_MAX_SIDE);
  const thumb = await assertNoMetadata(out.thumb);
  assert.equal(Math.max(thumb.width, thumb.height), THUMB_MAX_SIDE);
  assert.ok(!out.image.includes(Buffer.from('Gregory')), 'aucun texte de la source dans le fichier');
});

test('orientation EXIF appliquée avant de la retirer (photo debout)', async () => {
  const out = await processPhoto(await jpegWithMetadata({ width: 600, height: 400, orientation: 6 }));
  assert.equal(out.width, 400);
  assert.equal(out.height, 600);
  await assertNoMetadata(out.image);
});

test('petite photo jamais agrandie', async () => {
  const out = await processPhoto(await jpegWithMetadata({ width: 300, height: 200 }));
  assert.equal(out.width, 300);
  assert.equal(out.height, 200);
});

test('PNG transparent : enregistré en JPEG sur fond blanc', async () => {
  const out = await processPhoto(await pngWithAlpha());
  await assertNoMetadata(out.image);
  const { data } = await sharp(out.image).raw().toBuffer({ resolveWithObject: true });
  assert.ok(data[0] > 245 && data[1] > 245 && data[2] > 245, 'fond blanc');
});

test('refus : HEIC, trop lourd, vide, illisible', async () => {
  await assert.rejects(processPhoto(heic()), { status: 415, code: 'UNSUPPORTED_PHOTO_FORMAT' });
  await assert.rejects(processPhoto(tooLarge()), { status: 413, code: 'PHOTO_TOO_LARGE' });
  await assert.rejects(processPhoto(Buffer.alloc(0)), { status: 400, code: 'EMPTY_PHOTO' });
  await assert.rejects(processPhoto(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 7)])), { status: 400, code: 'INVALID_PHOTO' });
});

// ---- API --------------------------------------------------------------------------------------

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';
const ADMIN = { login: 'chef', password: 'mot-de-passe-admin' };
const MAX_PHOTOS = 2;
let server;
let baseUrl;
const logs = [];

async function call(method, path, { body, raw, type, token } = {}) {
  const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (raw !== undefined) headers['Content-Type'] = type ?? 'image/jpeg';
  const response = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers,
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const isJson = (response.headers.get('content-type') ?? '').includes('json');
  const data = isJson ? await response.json() : Buffer.from(await response.arrayBuffer());
  return { status: response.status, body: data, headers: response.headers };
}

async function signup(login) {
  const res = await call('POST', '/auth/signup', {
    body: { login, email: `${login}@example.com`, password: 'sentier-des-cretes', acceptCgu: true },
  });
  assert.equal(res.status, 201);
  return res.body.token;
}

before(async () => {
  if (skip) return;
  const dbName = `${new URL(uri).pathname.slice(1) || 'traceo-test'}-photos`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), AuthToken.init(), EmailToken.init(), Hike.init(), Bivouac.init(), Poi.init(), Photo.init()]);
  const app = createApp({
    isDatabaseConnected: () => true,
    logger: createLogger({ store: { insert: async (e) => logs.push(e) } }),
    maxPhotos: MAX_PHOTOS,
    limits: NO_LIMITS, auth: { tokenTtlDays: 30, appUrl: 'http://traceo.test', adminLogin: ADMIN.login, mailer: createMemoryMailer() },
  });
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (skip) return;
  await new Promise((resolve) => server.close(resolve));
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

beforeEach(async () => {
  if (skip) return;
  await Promise.all([User, AuthToken, EmailToken, Hike, Bivouac, Poi, Photo].map((m) => m.deleteMany({})));
  await ensureAdmin(ADMIN);
  logs.length = 0;
});

test('bivouac : envoyer, lister, lire, supprimer une photo ; limite MAX_PHOTOS', { skip }, async () => {
  const token = await signup('photographe');
  const { id } = (await call('POST', '/bivouacs', { token, body: { lat: 45, lon: 6, name: 'Lac' } })).body.bivouac;

  const sent = await call('POST', `/bivouacs/${id}/photos`, { token, raw: await jpegWithMetadata() });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  assert.equal(sent.body.limit, MAX_PHOTOS);
  assert.equal(sent.body.photos.length, 1);
  const photoId = sent.body.photo.id;
  assert.ok(logs.some((l) => l.action === 'create' && l.details?.object === 'photo'), 'envoi journalisé');

  // La fiche liste les photos, sans les images.
  const fiche = (await call('GET', `/bivouacs/${id}`, { token })).body.bivouac;
  assert.deepEqual(fiche.photos.map((p) => p.id), [photoId]);
  assert.equal(fiche.photoLimit, MAX_PHOTOS);

  for (const size of ['full', 'thumb']) {
    const img = await call('GET', `/bivouacs/${id}/photos/${photoId}/${size}`, { token });
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/jpeg');
    assert.equal(img.headers.get('cache-control'), 'no-store', 'aucun cache (décision de Gregory)');
    await assertNoMetadata(img.body);
  }

  // PNG accepté (Content-Type sans importance), puis limite atteinte.
  assert.equal((await call('POST', `/bivouacs/${id}/photos`, { token, raw: await pngWithAlpha(), type: 'application/octet-stream' })).status, 201);
  const third = await call('POST', `/bivouacs/${id}/photos`, { token, raw: await jpegWithMetadata() });
  assert.equal(third.status, 409);
  assert.equal(third.body.error.code, 'PHOTO_LIMIT_REACHED');

  const del = await call('DELETE', `/bivouacs/${id}/photos/${photoId}`, { token });
  assert.equal(del.status, 200);
  assert.equal(del.body.photos.length, 1);
  assert.equal((await call('GET', `/bivouacs/${id}/photos/${photoId}/full`, { token })).status, 404);
});

test('refus à l\'envoi : HEIC, plus de 10 Mo, sans jeton, bivouac caché d\'un autre (moins de 24 h)', { skip }, async () => {
  const token = await signup('alice');
  const other = await signup('bruno');
  const { id } = (await call('POST', '/bivouacs', { token, body: { lat: 45, lon: 6, name: 'Lac' } })).body.bivouac;

  const h = await call('POST', `/bivouacs/${id}/photos`, { token, raw: heic(), type: 'image/heic' });
  assert.equal(h.status, 415);
  assert.equal(h.body.error.code, 'UNSUPPORTED_PHOTO_FORMAT');
  const big = await call('POST', `/bivouacs/${id}/photos`, { token, raw: tooLarge() });
  assert.equal(big.status, 413);
  assert.equal(big.body.error.code, 'PHOTO_TOO_LARGE');

  assert.equal((await call('POST', `/bivouacs/${id}/photos`, { raw: await jpegWithMetadata() })).status, 401);
  const foreign = await call('POST', `/bivouacs/${id}/photos`, { token: other, raw: await jpegWithMetadata() });
  assert.equal(foreign.status, 404);
  assert.equal(foreign.body.error.code, 'BIVOUAC_NOT_FOUND');
  assert.equal(await Photo.countDocuments(), 0);

  // Une photo d'alice n'est lisible ni par bruno, ni sans jeton ; l'admin la lit.
  const photoId = (await call('POST', `/bivouacs/${id}/photos`, { token, raw: await jpegWithMetadata() })).body.photo.id;
  assert.equal((await call('GET', `/bivouacs/${id}/photos/${photoId}/thumb`, { token: other })).status, 404);
  assert.equal((await call('GET', `/bivouacs/${id}/photos/${photoId}/thumb`)).status, 404);
  const admin = (await call('POST', '/auth/login', { body: ADMIN })).body.token;
  assert.equal((await call('GET', `/bivouacs/${id}/photos/${photoId}/thumb`, { token: admin })).status, 200);
});

test('POI : photos, et supprimées avec le POI', { skip }, async () => {
  const token = await signup('eau');
  const { id } = (await call('POST', '/pois', { token, body: { type: 'water', lat: 45, lon: 6, name: 'Source' } })).body.poi;
  const sent = await call('POST', `/pois/${id}/photos`, { token, raw: await jpegWithMetadata() });
  assert.equal(sent.status, 201);
  assert.equal((await call('GET', `/pois/${id}`, { token })).body.poi.photos.length, 1);
  // Une photo d'un autre contenu n'est pas lisible par ce chemin.
  const { id: other } = (await call('POST', '/pois', { token, body: { type: 'danger', lat: 45, lon: 6, name: 'Éboulis' } })).body.poi;
  assert.equal((await call('GET', `/pois/${other}/photos/${sent.body.photo.id}/full`, { token })).status, 404);

  assert.equal((await call('DELETE', `/pois/${id}`, { token })).status, 204);
  assert.equal(await Photo.countDocuments(), 0);
});

test('les photos suivent leur bivouac : supprimé à la main ou retiré de sa dernière randonnée', { skip }, async () => {
  const token = await signup('suiveur');
  const { id } = (await call('POST', '/bivouacs', { token, body: { lat: 45, lon: 6, name: 'Lac' } })).body.bivouac;
  await call('POST', `/bivouacs/${id}/photos`, { token, raw: await jpegWithMetadata() });
  assert.equal((await call('DELETE', `/bivouacs/${id}`, { token })).status, 200);
  assert.equal(await Photo.countDocuments(), 0);

  // Bivouac créé sur la trace (lot 7), puis retiré : supprimé avec ses photos.
  const { id: hikeId } = (await call('POST', '/hikes', { token, body: { title: 'Boucle' } })).body.hike;
  const a = { lat: 45, lon: 6 };
  const b = { lat: 45.01, lon: 6.01, stop: 'bivouac', bivouac: 'new:1' };
  const c = { lat: 45.02, lon: 6.02 };
  const seg = (p, q) => ({ mode: 'free', status: 'computed', coordinates: [[p.lon, p.lat], [q.lon, q.lat]] });
  const put = await call('PUT', `/hikes/${hikeId}/track`, { token, body: { waypoints: [a, b, c], segments: [seg(a, b), seg(b, c)] } });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const bivouacId = put.body.created['new:1'];
  assert.ok(bivouacId);
  await call('POST', `/bivouacs/${bivouacId}/photos`, { token, raw: await jpegWithMetadata() });
  assert.equal(await Photo.countDocuments(), 1);
  const removed = await call('PUT', `/hikes/${hikeId}/track`, { token, body: { waypoints: [a, c], segments: [seg(a, c)] } });
  assert.equal(removed.status, 200);
  assert.equal(await Bivouac.countDocuments({ _id: bivouacId }), 0);
  assert.equal(await Photo.countDocuments(), 0);
});
