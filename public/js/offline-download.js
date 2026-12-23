// Mise hors ligne d'une randonnée (lot C1-5, C-02 à C-04) : remplit un paquet de offline-store.js. Chaque
// fichier est gardé dès son arrivée : après une coupure, seuls les manquants sont redemandés. Sans DOM,
// testé par node:test.

// Conditions d'OpenFreeMap (C-22), par téléchargement lancé par l'utilisateur.
export const MAX_TILES = 3000;
export const MAX_BYTES = 50_000_000;
const PARALLEL = 4;
// Place laissée aux tuiles déjà demandées quand la limite de poids approche.
const BYTES_MARGIN = PARALLEL * 1_000_000;
const ATTEMPTS = 3;
const FILE_TIMEOUT_MS = 30_000;

const gzip = (body) => new Response(body.pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
export const gunzip = (data) => new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();

const tilePath = (tile) => `tile/${tile.join('/')}`;

// Une tentative limitée dans le temps, et arrêtée avec signal.
async function attempt(work, signal) {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, FILE_TIMEOUT_MS);
  signal?.addEventListener('abort', stop);
  try {
    return await work(controller.signal);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

async function withRetries(work, signal, retryMs) {
  for (let n = 1; ; n += 1) {
    try {
      return await attempt(work, signal);
    } catch (error) {
      signal?.throwIfAborted();
      if (n === ATTEMPTS) throw error;
      await new Promise((resolve) => { setTimeout(resolve, n * retryMs); });
    }
  }
}

// store : offline-store.js. plan : réponse de GET /api/hikes/:id/offline. template : adresse des tuiles,
// {z}/{x}/{y}. fetchPhoto(place, photoId, size, signal) → ArrayBuffer. onProgress(faits, total).
// Renvoie { ready: true }, ou { ready: false, done, total } quand la limite d'un téléchargement est atteinte :
// l'utilisateur lance le suivant. Rejette en cas de coupure ; le paquet inachevé reste, à reprendre.
export async function downloadPack({ store, plan, user, template, withPhotos, fetchPhoto, onProgress = () => {}, signal, fetchImpl = (...args) => fetch(...args), limits = { tiles: MAX_TILES, bytes: MAX_BYTES }, retryMs = 1000 }) {
  const { hike, version, zone } = plan;
  const places = withPhotos ? plan.places : plan.places.map((place) => ({ ...place, photos: [] }));
  const packs = (await store.listPacks()).filter((p) => p.hike.id === hike.id && p.user === user);

  // Reprise du paquet inachevé, sauf si la carte de la source a changé de date : jamais deux mélangées.
  let partial = packs.find((p) => p.status === 'partial');
  if (partial && partial.template !== template) {
    await store.deletePack(partial.key);
    partial = null;
  }
  const pack = { key: partial?.key ?? `${hike.id}:${Date.now()}`, user, status: 'partial', version, template, withPhotos, hike, places, savedAt: null, count: 0, bytes: 0, gone: false, changed: false };
  await store.putPack(pack);

  const wanted = new Map(zone.tiles.map((tile) => [tilePath(tile), {
    tile: true,
    load: async (stop) => {
      const [z, x, y] = tile;
      const response = await fetchImpl(template.replace('{z}', z).replace('{x}', x).replace('{y}', y), { signal: stop });
      if (response.status === 404 || response.status === 204) return new ArrayBuffer(0); // rien à cet endroit
      if (!response.ok) throw new Error(`Carte : ${response.status}`);
      return gzip(response.body); // le navigateur l'a déjà décompressée
    },
  }]));
  for (const place of places) {
    for (const { id } of place.photos) {
      for (const size of ['thumb', 'full']) wanted.set(`photo/${id}/${size}`, { load: (stop) => fetchPhoto(place, id, size, stop) });
    }
  }

  const kept = new Set(await store.listFiles(pack.key));
  for (const path of kept) if (!wanted.has(path)) await store.deleteFile(pack.key, path);
  // Mise à jour : ce que l'ancien paquet a déjà n'est pas redemandé.
  const previous = packs.find((p) => p.status === 'ready');
  const reusable = new Set(previous ? await store.listFiles(previous.key) : []);

  let done = [...wanted.keys()].filter((path) => kept.has(path)).length;
  onProgress(done, wanted.size);
  let tiles = 0;
  let bytes = 0;
  let failure = null;
  const queue = [...wanted].filter(([path]) => !kept.has(path))[Symbol.iterator]();
  async function worker() {
    for (const [path, { tile, load }] of queue) {
      let data = reusable.has(path) && (!tile || previous.template === template) ? await store.getFile(previous.key, path) : null;
      if (!data) {
        if (tile) {
          if (tiles >= limits.tiles || bytes > limits.bytes - Math.min(BYTES_MARGIN, limits.bytes / 2)) return;
          tiles += 1;
        }
        data = await withRetries(load, signal, retryMs);
        if (tile) bytes += data.byteLength;
      }
      if (failure) return;
      signal?.throwIfAborted();
      await store.putFile(pack.key, path, data);
      done += 1;
      onProgress(done, wanted.size);
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, () => worker().catch((error) => { failure ??= error; })));
  if (failure) throw failure;
  if (done < wanted.size) return { ready: false, done, total: wanted.size };

  const found = await store.measure(pack.key);
  if (found.count !== wanted.size) throw new Error('Des fichiers manquent');
  await store.putPack({ ...pack, ...found, status: 'ready', savedAt: Date.now() });
  for (const old of packs) if (old.key !== pack.key) await store.deletePack(old.key);
  return { ready: true };
}
