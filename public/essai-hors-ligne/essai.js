// Page JETABLE de l'essai C1-0 (docs/plan-phase-c1.md) : carte vectorielle, GPS et stockage hors ligne.
// La carte vient directement d'OpenFreeMap, sans passer par le serveur de Traceo. Les mesures restent
// dans l'appareil, et le rapport ne contient aucune coordonnée.
/* global L, protomapsL */
import { tilesOf } from './zone.js';
import { backgroundColor, labelRules, paintRules } from './style.js';

// Conditions d'OpenFreeMap (https://openfreemap.org/tos/, 19/12/2026) : par téléchargement, 3 000
// tuiles et 50 Mo au plus, 4 requêtes en parallèle.
const TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
const MAX_TILES = 3000;
const MAX_BYTES = 50_000_000;
const PARALLEL = 4;
const MIN_ZOOM = 7;
const DB_NAME = 'essai-hors-ligne';
let startedAt = performance.now();
const $ = (id) => document.getElementById(id);
const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const mo = (bytes) => `${(bytes / 1e6).toLocaleString('fr-BE', { maximumFractionDigits: 1 })} Mo`;
const when = (time) => new Date(time).toLocaleString('fr-BE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const network = () => (navigator.onLine ? 'en ligne' : 'hors ligne');

// ---- Stockage : une entrée par tuile, comme le ferait la vraie mise hors ligne ----

const wrap = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const finished = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onabort = tx.onerror = () => reject(tx.error);
});

const opening = indexedDB.open(DB_NAME, 1);
opening.onupgradeneeded = () => {
  opening.result.createObjectStore('tiles');
  opening.result.createObjectStore('meta');
};
const db = await wrap(opening);
const getMeta = (key) => wrap(db.transaction('meta').objectStore('meta').get(key));
const setMeta = (key, value) => {
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put(value, key);
  return finished(tx);
};

// Contrôle complet : chaque tuile est relue, pas seulement comptée.
async function checkTiles() {
  let count = 0;
  let bytes = 0;
  await new Promise((resolve, reject) => {
    const request = db.transaction('tiles').objectStore('tiles').openCursor();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return resolve();
      count += 1;
      bytes += cursor.value.byteLength;
      cursor.continue();
    };
  });
  return { count, bytes };
}

async function fetchTile(url) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.status === 404 || response.status === 204) return new ArrayBuffer(0);
      if (!response.ok) throw new Error(`OpenFreeMap a répondu ${response.status}`);
      // Le navigateur a déjà décompressé la tuile : on la recompresse pour la garder.
      return await new Response(response.body.pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((resolve) => { setTimeout(resolve, attempt * 1000); });
    }
  }
}

// Chaque tuile est gardée dès son arrivée : après une coupure, seules les manquantes sont demandées.
async function download(onProgress) {
  const began = Date.now();
  const trace = await (await fetch('data/trace.json')).json();
  const source = await (await fetch(TILEJSON_URL)).json();
  const template = source.tiles[0];
  const maxZoom = source.maxzoom;
  const list = tilesOf(trace.points, MIN_ZOOM, maxZoom);
  if (list.length > MAX_TILES) throw new Error(`${list.length} tuiles, trop pour un téléchargement`);

  if ((await getMeta('template')) !== template) {
    const tx = db.transaction(['tiles', 'meta'], 'readwrite');
    tx.objectStore('tiles').clear();
    tx.objectStore('meta').put(template, 'template');
    await finished(tx);
  }
  const kept = new Set(await wrap(db.transaction('tiles').objectStore('tiles').getAllKeys()));
  const missing = list.filter((tile) => !kept.has(tile.join('/')));
  let { bytes } = await checkTiles();
  let done = kept.size;
  const queue = missing[Symbol.iterator]();
  const worker = async () => {
    for (const [z, x, y] of queue) {
      const data = await fetchTile(template.replace('{z}', z).replace('{x}', x).replace('{y}', y));
      bytes += data.byteLength;
      if (bytes > MAX_BYTES) throw new Error('zone de plus de 50 Mo');
      const tx = db.transaction('tiles', 'readwrite');
      tx.objectStore('tiles').put(data, `${z}/${x}/${y}`);
      await finished(tx);
      done += 1;
      onProgress(done / list.length);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));

  const zone = { at: Date.now(), ...(await checkTiles()), maxZoom, seconds: Math.round((Date.now() - began) / 1000), resumed: kept.size };
  if (zone.count !== list.length) throw new Error('des tuiles manquent');
  await setMeta('zone', zone);
  localStorage.setItem('essai-zone', JSON.stringify(zone));
}

// ---- Journal des mesures ----

const journal = (await getMeta('journal')) ?? { opens: [], moves: [], loads: [], gps: [], resumes: [], gpx: [] };
let saveTimer;
function record(kind, entry) {
  journal[kind].push({ at: Date.now(), net: network(), ...entry });
  journal[kind] = journal[kind].slice(-200);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => setMeta('journal', journal).catch(() => {}), 300);
}

// ---- Carte ----

// Se fait passer pour une archive PMTiles auprès de protomaps-leaflet, mais lit IndexedDB.
const tileSource = {
  async getZxy(z, x, y) {
    const data = await wrap(db.transaction('tiles').objectStore('tiles').get(`${z}/${x}/${y}`));
    if (!data?.byteLength) return undefined;
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
    return { data: await new Response(stream).arrayBuffer() };
  },
};

const vectorLayer = (maxDataZoom) => protomapsL.leafletLayer({
  url: tileSource,
  maxDataZoom,
  paintRules,
  labelRules,
  backgroundColor,
  lang: 'fr',
  maxZoom: 19,
  attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openmaptiles.org/">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
});

let map;
async function showMap(zone) {
  const trace = await (await fetch('data/trace.json')).json();
  map = L.map('map', { minZoom: MIN_ZOOM + 1, maxZoom: 19 }).setView([50.713, 4.533], 14);
  map.attributionControl.setPrefix(false);
  const layer = vectorLayer(zone.maxZoom);

  // Durée entre la demande des tuiles et leur affichage complet.
  let loadStart = 0;
  let first = true;
  layer.on('loading', () => { loadStart = performance.now(); });
  layer.on('load', () => {
    if (first) {
      first = false;
      record('opens', { ms: Math.round(performance.now() - startedAt), ...lastCheck });
    }
    record('loads', { ms: Math.round(performance.now() - loadStart), zoom: map.getZoom() });
  });
  layer.addTo(map);

  const line = trace.points.map(([lat, lng]) => [lat, lng]);
  L.polyline(line, { color: '#ffffff', weight: 8, opacity: 0.8 }).addTo(map);
  L.polyline(line, { color: '#d9480f', weight: 4 }).addTo(map);
  for (const stop of [line[0], ...trace.arrets]) L.circleMarker(stop, { radius: 7, color: '#fff', weight: 2, fillColor: '#111', fillOpacity: 1 }).addTo(map);
  measureFluidity();
  $('actions').hidden = false;
  $('gpx').addEventListener('click', () => shareGpx(trace));
}

// Images affichées pendant un geste, et pendant la demi-seconde qui suit.
function measureFluidity() {
  let frames = null;
  let endTimer;
  let previous;
  const tick = (time) => {
    if (!frames) return;
    if (previous) frames.push(time - previous);
    previous = time;
    requestAnimationFrame(tick);
  };
  map.on('movestart zoomstart', () => {
    clearTimeout(endTimer);
    if (frames) return;
    frames = [];
    previous = 0;
    requestAnimationFrame(tick);
  });
  map.on('moveend zoomend', () => {
    clearTimeout(endTimer);
    endTimer = setTimeout(() => {
      const list = frames ?? [];
      frames = null;
      if (list.length < 5 || document.hidden) return;
      const time = list.reduce((sum, value) => sum + value, 0);
      record('moves', { fps: Math.round((list.length * 1000) / time), worst: Math.round(Math.max(...list)) });
    }, 500);
  });
}

// ---- Position ----

let watch = null;
let waitingSince = 0;
let resumeSince = 0;
let restartTimer;
let restarted = false;
let marker;
let circle;

function startWatch() {
  if (watch !== null) navigator.geolocation.clearWatch(watch);
  watch = navigator.geolocation.watchPosition(onPosition, onPositionError, { enableHighAccuracy: true, maximumAge: 0, timeout: 120_000 });
}

function onPosition({ coords, timestamp }) {
  const now = Date.now();
  const accuracy = Math.round(coords.accuracy);
  if (waitingSince) {
    record('gps', { s: Math.round((now - waitingSince) / 1000), accuracy });
    waitingSince = 0;
  }
  // Une position mesurée avant le retour à l'écran ne prouve pas la reprise.
  if (resumeSince && timestamp >= resumeSince) {
    clearTimeout(restartTimer);
    record('resumes', { s: Math.round((now - resumeSince) / 1000), accuracy, restarted });
    resumeSince = 0;
  }
  const at = [coords.latitude, coords.longitude];
  if (!marker) {
    circle = L.circle(at, { radius: accuracy, weight: 1, color: '#1a56db', fillOpacity: 0.12 }).addTo(map);
    marker = L.circleMarker(at, { radius: 8, color: '#fff', weight: 3, fillColor: '#1a56db', fillOpacity: 1 }).addTo(map);
    map.setView(at, Math.max(map.getZoom(), 15));
  }
  circle.setLatLng(at).setRadius(accuracy);
  marker.setLatLng(at);
  setStatus(`Position à ± ${accuracy} m`);
}

function onPositionError(error) {
  const reason = { 1: 'autorisation refusée', 2: 'position introuvable', 3: 'aucune position en 2 minutes' }[error.code];
  record('gps', { error: reason });
  setStatus(`GPS : ${reason}`);
}

$('locate').addEventListener('click', () => {
  if (marker && watch !== null) return map.setView(marker.getLatLng(), Math.max(map.getZoom(), 15));
  waitingSince = Date.now();
  setStatus('Recherche de la position…');
  startWatch();
});

// Écran verrouillé puis rallumé : la position reprend-elle seule ? Sinon, on relance après 15 s.
document.addEventListener('visibilitychange', () => {
  clearTimeout(restartTimer);
  if (document.hidden || watch === null || waitingSince) return;
  resumeSince = Date.now();
  restarted = false;
  restartTimer = setTimeout(() => {
    restarted = true;
    startWatch();
  }, 15_000);
});

// ---- GPX et rapport ----

async function share(data, kind) {
  try {
    if (!navigator.canShare?.(data)) throw new Error('partage refusé par le navigateur');
    await navigator.share(data);
    return kind && record(kind, { ok: true });
  } catch (error) {
    if (error.name === 'AbortError') return kind && record(kind, { error: 'annulé' });
    if (kind) record(kind, { error: error.message });
    return setStatus(`Partage impossible : ${error.message}`);
  }
}

function shareGpx(trace) {
  const points = trace.points
    .map(([lat, lon, ele]) => `<trkpt lat="${lat}" lon="${lon}">${ele === null ? '' : `<ele>${ele}</ele>`}</trkpt>`)
    .join('\n');
  const gpx = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Traceo" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>${trace.nom}</name><trkseg>\n${points}\n</trkseg></trk>\n</gpx>\n`;
  share({ files: [new File([gpx], 'essai-rixensart.gpx', { type: 'application/gpx+xml' })] }, 'gpx');
}

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

async function reportText() {
  const zone = await getMeta('zone');
  const { usage, quota } = (await navigator.storage?.estimate?.()) ?? {};
  const persisted = await navigator.storage?.persisted?.();
  const { opens, moves, loads, gps, resumes, gpx } = journal;
  const os = navigator.userAgent.match(/(?:iPhone OS|CPU OS|Version\/|Chrome\/)[ ]?[\d_.]+/g)?.join(', ') ?? 'inconnu';
  const lines = [
    `Appareil : ${os} ; ${standalone ? 'application installée' : 'navigateur'} ; écran ×${devicePixelRatio}`,
    `Zone : ${zone.count} tuiles, ${mo(zone.bytes)}, téléchargée le ${when(zone.at)} en ${zone.seconds} s${zone.resumed ? `, dont ${zone.resumed} tuiles reprises après une coupure` : ''}`,
    `Stockage : ${usage === undefined ? 'inconnu' : `${mo(usage)} utilisés sur ${mo(quota)}`} ; protégé : ${persisted ? 'oui' : 'non'}`,
    '',
    `Ouvertures (${opens.length}) :`,
    ...opens.slice(-8).map((o) => `- ${when(o.at)}, ${o.net}, carte en ${o.ms} ms, ${o.complete ? 'données complètes' : 'DONNÉES INCOMPLÈTES'}`),
    '',
    moves.length
      ? `Gestes (${moves.length}) : ${median(moves.map((m) => m.fps))} images/s en général, ${Math.min(...moves.map((m) => m.fps))} au pire ; plus long blocage ${Math.max(...moves.map((m) => m.worst))} ms (médiane ${median(moves.map((m) => m.worst))} ms)`
      : 'Gestes : aucun',
    loads.length ? `Affichage des tuiles : ${median(loads.map((l) => l.ms))} ms en général, ${Math.max(...loads.map((l) => l.ms))} ms au pire` : 'Affichage des tuiles : aucun',
    '',
    'Première position :',
    ...(gps.length ? gps.slice(-6).map((g) => `- ${when(g.at)}, ${g.net} : ${g.error ?? `${g.s} s, ± ${g.accuracy} m`}`) : ['- pas essayé']),
    'Position au retour de l\'écran :',
    ...(resumes.length ? resumes.slice(-6).map((r) => `- ${when(r.at)}, ${r.net} : ${r.s} s, ± ${r.accuracy} m, ${r.restarted ? 'relancée par la page' : 'reprise seule'}`) : ['- pas essayé']),
    `GPX : ${gpx.length ? gpx.slice(-3).map((g) => `${g.net}, ${g.ok ? 'partagé' : g.error}`).join(' ; ') : 'pas essayé'}`,
  ];
  return lines.join('\n');
}

$('report-open').addEventListener('click', async () => {
  $('report-text').textContent = await reportText();
  $('report').hidden = false;
});
$('report-close').addEventListener('click', () => { $('report').hidden = true; });
$('report-share').addEventListener('click', () => share({ text: $('report-text').textContent }));

// ---- Démarrage ----

function setStatus(text) { $('status').textContent = text; }
function showNetwork() { setStatus(navigator.onLine ? 'En ligne' : 'Hors ligne'); }
addEventListener('online', showNetwork);
addEventListener('offline', showNetwork);

let lastCheck;
async function start() {
  const zone = await getMeta('zone');
  const found = zone && await checkTiles();
  const complete = Boolean(zone && found.count === zone.count && found.bytes === zone.bytes);
  lastCheck = { complete };
  if (zone) {
    await showMap(zone);
    showNetwork();
    if (!complete) setStatus(`Données incomplètes : ${found.count} tuiles sur ${zone.count}`);
    return;
  }
  const before = JSON.parse(localStorage.getItem('essai-zone') ?? 'null');
  if (before) {
    $('setup-lost').textContent = `La carte téléchargée le ${when(before.at)} a été effacée du téléphone. Note-le : c'est un résultat de l'essai.`;
    $('setup-lost').hidden = false;
  }
  $('setup-install').hidden = standalone;
  $('setup').hidden = false;
}

$('download').addEventListener('click', async () => {
  $('download').disabled = true;
  $('progress').hidden = false;
  $('setup-error').hidden = true;
  try {
    await navigator.storage?.persist?.();
    // La page elle-même doit être gardée avant d'annoncer que tout est prêt.
    await navigator.serviceWorker.ready;
    await download((value) => { $('progress').value = value; });
    startedAt = performance.now();
    $('setup').hidden = true;
    await start();
    setStatus('Zone enregistrée : tu peux passer en mode avion');
  } catch (error) {
    $('setup-error').textContent = `Échec du téléchargement : ${error.message}. Réessaie.`;
    $('setup-error').hidden = false;
  }
  $('download').disabled = false;
  $('progress').hidden = true;
});

navigator.serviceWorker?.register('sw.js').catch((error) => setStatus(`Page non gardée hors ligne : ${error.message}`));
start();
