// Bivouacs et POI (lot 8, communautaires depuis le 18/12/2026) : couche de la carte, liste de la zone
// visible dans le panneau, fiche, création, demandes à l'administrateur.
//
// Décisions de Gregory (15/12/2026, lot 8) :
//   - ils s'affichent TOUJOURS sur la zone visible de la carte (liste, consultation, édition) ;
//     depuis le 19/12/2026, le filtre du panneau « Sur la carte » choisit ce qui s'affiche (plus
//     d'entrée « Masquer » dans le menu hamburger) ;
//   - la liste est dans le panneau (tiroir sur téléphone), filtrable par type ; toucher un élément
//     centre la carte et ouvre sa fiche dans le panneau ;
//   - l'altitude vient de BRouter (calculée par le serveur).
// Décisions de Gregory (18/12/2026, bivouacs et POI communautaires, règle simplifiée) :
//   - un bivouac comme un POI a toujours un nom ;
//   - pendant le délai réglé par l'administrateur (24 h par défaut, ADM-16), seul son créateur le voit (petit sablier sur l'icône) et en fait ce qu'il veut ;
//     ensuite il est communautaire : toute modification de la fiche (proposée depuis la même fiche),
//     tout déplacement, toute suppression est une DEMANDE validée par l'administrateur (qui, lui,
//     agit directement) ; les demandes en attente se suivent sur la fiche ;
//   - création par « Créer » du MENU seulement : choisir le type (create-dialog.js), toucher la
//     carte, remplir la fiche ; rien
//     n'est créé avant « Enregistrer » ; les photos s'ajoutent après ce premier enregistrement ;
//   - la liste montre ceux de la zone visible de la carte, avec un filtre « créés par moi » ;
//   - pas deux points du même type à moins de 50 m (409 PLACE_TOO_CLOSE).
// En mode édition d'une randonnée, toucher un bivouac l'ajoute à la fin de la trace (lot 7) :
// l'éditeur le demande par setInterceptor.

import { rangeFilters } from './range-filters.js';
import { api } from './api.js';
import { connection } from './connection.js';
import { formatDelay } from './delay.js';
import { translatePage } from './i18n.js';
import { findNear, isTemporary, newClientId } from './pending-places.js';
import { setupPhotos } from './photos.js';
import { textWithLogin } from './user-profile.js';

const L = window.L;
const $ = (id) => document.getElementById(id);

export const KINDS = Object.freeze(['bivouac', 'water', 'viewpoint', 'danger']);
const POI_KINDS = KINDS.filter((k) => k !== 'bivouac');
const TRISTATE = ['unknown', 'yes', 'no'];

// Même dessin que l'icône des randonnées sur la carte (hike-traces.js).
export const HIKE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">'
  + '<circle cx="6" cy="19" r="2.5" fill="currentColor"/><circle cx="18" cy="5" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/>'
  + '<path d="M8.5 19h8a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const FILTER_KEY = 'traceo.placesFilter';
const MINE_KEY = 'traceo.placesMine';
const RANGES_KEY = 'traceo.hikeRanges'; // filtres étapes, distance, D+ des randonnées
const LAYER_DELAY_MS = 300;
// Réseau trop lent en suivant une randonnée gardée sur l'appareil : ses points à elle servent.
const DEVICE_TIMEOUT_MS = 6000;
// Création sans réponse au bout de cette attente : le point est gardé sur l'appareil.
const CREATE_TIMEOUT_MS = 15_000;
const PLACE_ZOOM = 15;
// Regroupement des marqueurs proches, avec les icônes des randonnées : marker-groups.js
// (demandes de Gregory, 17/12/2026).

const svg = (body, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false">${body}</svg>`;
const stroke = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
// Icônes des types (choix de Claude, à valider) : tente, goutte, œil, triangle.
export const KIND_ICONS = Object.freeze({
  bivouac: `<path d="M2 20h20M12 4 3 20M12 4l9 16M12 13l-3 7M12 13l3 7" ${stroke}/>`,
  water: `<path d="M12 3s-6 7-6 11.5a6 6 0 0 0 12 0C18 10 12 3 12 3z" ${stroke}/>`,
  viewpoint: `<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" ${stroke}/><circle cx="12" cy="12" r="3" ${stroke}/>`,
  danger: `<path d="M12 3.5 2.5 20h19L12 3.5z" ${stroke}/><path d="M12 10v4.5M12 17.2v.3" ${stroke}/>`,
});
// Attributs d'un bivouac en lecture (demande de Gregory, 23/12/2026) : goutte, toit, sol plat, tente.
const FACT_ICONS = Object.freeze({
  water: KIND_ICONS.water,
  shelter: `<path d="M3 11.5 12 4l9 7.5M6 9.5V20h12V9.5" ${stroke}/>`,
  flat: `<path d="M3 18h18M6 13h12M8.5 10.5 6 13l2.5 2.5M15.5 10.5 18 13l-2.5 2.5" ${stroke}/>`,
  tents: KIND_ICONS.bivouac,
});
const SLOPE = `<path d="M3 19h18V7z" ${stroke}/>`; // terrain pas plat : une pente, plus lisible qu'un sol barré
const NO_BAR = `<path d="M4 4l16 16" ${stroke}/>`; // « non » : icône barrée
export const kindIcon = (kind, size) => svg(KIND_ICONS[kind] ?? KIND_ICONS.bivouac, size);
// Petit sablier d'un point encore dans ses 24 h (décision de Gregory, 18/12/2026, N5).
const HOURGLASS = '<span class="place-badge" aria-hidden="true"><svg viewBox="0 0 24 24" width="10" height="10" focusable="false"><path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
// Créé sans réseau (C-24) : flèche vers le haut tant qu'il attend l'envoi, « ! » si le serveur l'a refusé.
const badge = (name, path) => `<span class="place-badge place-badge--${name}" aria-hidden="true"><svg viewBox="0 0 24 24" width="10" height="10" focusable="false"><path d="${path}" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
const TO_SEND = badge('queued', 'M12 21V4M5 11l7-7 7 7');
const REJECTED = badge('rejected', 'M12 3v11M12 20.5v.1');
const badgeOf = (item) => (item.error ? REJECTED : item.queued ? TO_SEND : item.pending ? HOURGLASS : '');
export const placeIcon = (item, size) => kindIcon(item.kind, size) + badgeOf(item);

function readStored(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function store(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Choix valable pour cette visite seulement.
  }
}

const isCoarsePointer = () => window.matchMedia('(pointer: coarse)').matches;
const toPoint = (latlng) => {
  const { lat, lng } = L.latLng(latlng).wrap();
  return { lat: Number(lat.toFixed(6)), lon: Number(lng.toFixed(6)) };
};
const roundedElevation = ({ elevation }) => (Number.isFinite(elevation) ? Math.round(elevation) : null);
const pathOf = (kind) => (kind === 'bivouac' ? 'bivouacs' : 'pois');

// mapView : carte (map.js). onUnauthorized() : jeton refusé. onMessage(key, kind) : message global.
// getUser() : utilisateur connecté ({ id, role }), null pour un visiteur sans compte (lot B7).
// requireAccount() : faux pour un visiteur, qui est alors invité à se connecter (LP-21).
// onShare({ kind, id, title }) : lien de partage d'un point communautaire (B-27).
// onShowPanel() : montre la vue « Bivouacs et POI » dans le panneau (et l'ouvre).
// onPlacing(on) : début / fin du choix d'une position sur la carte (sur téléphone, le tiroir se
// referme pour libérer la carte). onBivouacChanged({ type: 'moved' | 'deleted' | 'renamed', ... }) :
// pour la randonnée ouverte. markerGroup : groupe d'icônes commun (marker-groups.js).
// Panneau « Sur la carte » (demande de Gregory, 19/12/2026) : la liste montre aussi les randonnées
// de la zone (getHikes() → [{ id, title }], onOpenHike(id)), et son filtre vaut aussi pour la carte
// (onFilterChange(filtre) : traces montrées ou cachées).
// onOpenProfile(login) : pseudo du créateur touché sur la fiche (B-40).
// pending : bivouacs et POI créés sans réseau, pas encore envoyés (pending-places.js). getHikeId() : randonnée
// suivie, ou null. onKept(place, id) : point créé ou modifié (place), ou supprimé (null) pendant le suivi.
export function setupPlaces({ pending, getHikeId = () => null, onKept = () => {}, mapView, markerGroup, t, getLanguage, getUser, onUnauthorized, onMessage, onShowPanel, onPlacing, onBivouacChanged, onOpenProfile, requireAccount, onShare, reviews, getHikes = () => [], onOpenHike, onFilterChange, onRangesChange }) {
  const { map } = mapView;
  // Marqueurs dans le groupe commun aux icônes des randonnées (marker-groups.js) ; la fiche ouverte
  // a le sien à part (glissable, jamais regroupé).
  let groupedMarkers = [];
  const clustered = {
    clearLayers() {
      markerGroup.replace(groupedMarkers, []);
      groupedMarkers = [];
    },
  };
  const single = L.layerGroup().addTo(map);
  const layer = { clearLayers() { clustered.clearLayers(); single.clearLayers(); } };
  // Plus d'entrée « Masquer les bivouacs et POI » dans le menu : le filtre du panneau la remplace
  // (décision de Gregory, 19/12/2026). La couche est donc toujours chargée.
  const visible = true;
  let filter = readStored(FILTER_KEY, 'all');
  if (filter !== 'all' && filter !== 'hikes' && !KINDS.includes(filter)) filter = 'all';
  let active = false; // utilisateur connecté, application affichée
  let mine = readStored(MINE_KEY, 'false') === 'true';
  // « Créés par moi » n'a pas de sens sans compte ; le choix gardé dans le navigateur reviendra avec lui.
  const mineOnly = () => mine && Boolean(getUser());
  let layerItems = []; // zone visible (couche et liste)
  let layerLoaded = false;
  let layerTimer = null;
  let layerRequest = 0;
  let listShown = false; // liste affichée dans le panneau : la zone visible se charge même couche cachée
  let hidden = new Set(); // bivouacs dessinés par la randonnée ouverte
  let following = false; // mode « suivre » (C-20) : tous les points, fiches en lecture seule
  let device = null; // points gardés sur l'appareil avec la randonnée suivie (lot C1-5)
  let interceptor = null; // (place) => true si l'éditeur a pris le toucher
  let current = null; // fiche ouverte : { kind, data, draft } (draft : pas encore enregistrée)
  let placing = null; // { kind, id?, request? } : choix d'une position (création, déplacement, demande)
  let truncatedShown = false;
  let placedAt = 0; // heure du dernier toucher pris pour placer (l'éditeur ne doit pas l'utiliser)

  // Photos de la fiche ouverte (lot 9).
  const photos = setupPhotos({
    readLocal: async (photoId, size) => device?.readPhoto(photoId, size),
    t,
    onUnauthorized,
    errorKey: (code) => errorKey(code),
    // Photo d'un autre : demande de retrait à l'administrateur (décision de Gregory, 18/12/2026).
    onRequestRemoval: (photo) => openRequest({ kind: 'photo', photo: photo.id }),
  });

  // Avis d'un bivouac communautaire (lot B5), sur sa fiche en lecture. reviews : setupReviews().
  const reviewSection = reviews.createSection($('place-reviews'));

  // ---- Points créés sans réseau (C-24) --------------------------------------------------------

  // Même forme que la fiche du serveur ; id propre à l'appareil, sans photos tant qu'il n'est pas envoyé.
  const localId = (clientId) => `local-${clientId}`;
  const queuedItem = (p) => ({
    name: '', remarks: '', description: '', attributes: {}, elevation: null, ...p.body,
    id: localId(p.clientId), clientId: p.clientId, kind: p.kind, lat: p.lat, lon: p.lon, updatedAt: p.createdAt,
    creator: { id: p.user, login: getUser()?.login }, queued: true, error: p.error, pending: true,
    canEdit: true, canMove: true, canDelete: true, photos: [], photoLimit: 0,
  });
  const queued = () => (getUser() ? pending.list().map(queuedItem) : []);
  // En suivi, les fiches sont en lecture, sauf mes points tout récents : pour corriger ce que je viens d'ajouter.
  // Un bivouac de la trace suivie n'y est pas modifiable ; un point déjà envoyé demande du réseau.
  const canEditHere = (data) => !following || data.queued
    || Boolean(data.pending && data.canEdit && isMine(data) && !hidden.has(data.id) && connection.isOnline());
  // Sans réseau, la règle des 50 m est vérifiée avec les points connus de l'appareil ; le serveur refera la sienne.
  function nearOnDevice(point, exceptId = null) {
    return findNear(point, [...queued(), ...layerItems, ...(device?.places ?? [])].filter((p) => p.id !== exceptId));
  }
  const showNear = (near) => showError('error.PLACE_TOO_CLOSE_NAMED', { name: placeName(near) });

  // ---- Couche de la carte -------------------------------------------------------------------

  const wanted = () => active && (visible || listShown);

  function scheduleLayer() {
    clearTimeout(layerTimer);
    if (!wanted()) return;
    layerTimer = setTimeout(loadLayer, LAYER_DELAY_MS);
  }

  // Points gardés sur l'appareil ; ceux dont le délai est passé depuis sont devenus communautaires.
  const deviceItem = (item) => ({ ...item, pending: Date.parse(item.communityAt) > Date.now() });
  function showDeviceLayer() {
    const bounds = map.getBounds();
    layerItems = device.places.filter((p) => bounds.contains([p.lat, p.lon])).map(deviceItem);
    layerLoaded = true;
    renderLayer();
  }

  async function loadLayer() {
    if (!wanted()) return;
    const bbox = mapView.bboxParam();
    const request = (layerRequest += 1);
    if (device && !device.isOnline()) return showDeviceLayer();
    const timeout = device ? DEVICE_TIMEOUT_MS : undefined;
    const [bivs, pois] = await Promise.all([api('GET', `/bivouacs?bbox=${bbox}`, undefined, { timeout }), api('GET', `/pois?bbox=${bbox}`, undefined, { timeout })]);
    if (request !== layerRequest || !active) return; // une demande plus récente est partie
    if (device && !(bivs.ok && pois.ok)) return showDeviceLayer();
    if (bivs.status === 401 || pois.status === 401) return onUnauthorized();
    if (bivs.status === 429 || pois.status === 429) {
      // Limite des appels d'un visiteur : la zone se recharge seule dès que le serveur l'accepte.
      clearTimeout(layerTimer);
      layerTimer = setTimeout(scheduleLayer, Math.max(bivs.retryAfter ?? 0, pois.retryAfter ?? 0));
      return onMessage('error.TOO_MANY_REQUESTS', 'error');
    }
    if (!bivs.ok || !pois.ok) return; // couche d'aide : sans elle, le reste continue
    layerItems = [...bivs.data.bivouacs, ...pois.data.pois].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    layerLoaded = true;
    const truncated = bivs.data.truncated || pois.data.truncated;
    if (truncated && !truncatedShown) onMessage('places.truncated');
    truncatedShown = truncated;
    renderLayer();
    if (listShown) renderList();
  }

  function placeName(item) {
    return item.name || t(`places.unnamed.${item.kind}`);
  }

  function renderLayer() {
    layer.clearLayers();
    if (!active || !visible) return;
    const grouped = [];
    const size = isCoarsePointer() ? [34, 34] : [28, 28];
    // Fiche ouverte d'un contenu absent de la couche (hors de la zone chargée, ou pas encore créé) :
    // son marqueur est ajouté.
    const known = [...queued(), ...layerItems];
    const items = current && (current.draft || !known.some((i) => i.id === current.data.id))
      ? [...known, { ...current.data }]
      : known;
    for (const item of items) {
      if (item.kind === 'bivouac' && hidden.has(item.id)) continue;
      // Filtre du panneau, appliqué aussi à la carte (19/12/2026) ; la fiche ouverte reste visible.
      const isCurrent = current && (current.draft ? !item.id : current.data.id === item.id);
      if (!isCurrent && !matches(item)) continue;
      const selected = current ? (current.draft ? !item.id : current.data.id === item.id) : false;
      const icon = L.divIcon({
        className: `place-marker place-marker--${item.kind}${selected ? ' is-selected' : ''}${item.pending ? ' is-pending' : ''}`,
        html: placeIcon(item, 18),
        iconSize: size,
      });
      // Fiche ouverte : son marqueur se glisse aussi (en plus du bouton « déplacer », choix de Gregory,
      // 15/12/2026), en modification seulement (pas en lecture, demande de Gregory, 19/12/2026).
      const marker = L.marker([item.lat, item.lon], {
        group: item.kind === 'bivouac' ? 'bivouac' : 'poi', icon, title: placeName(item), bubblingMouseEvents: false, zIndexOffset: selected ? 500 : 0,
        draggable: selected && !placing && current?.mode === 'edit',
      });
      if (selected) {
        marker.on('dragend', () => {
          if (!current) return;
          const point = toPoint(marker.getLatLng());
          moveTo(point);
        });
      }
      marker.on('click', (e) => {
        L.DomEvent.stop(e);
        // Position choisie sur un marqueur existant : vaut un toucher de la carte à cet endroit.
        if (placing) return aimAt(e.latlng);
        if (!item.id) return undefined;
        // Pas encore sur le serveur : ne peut pas servir à une trace.
        if (!item.queued && interceptor?.(item)) return undefined;
        // Choisi dans un éventail : la carte zoome dessus (demande de Gregory, 23/12/2026).
        return openPlace(item.kind, item.id, { center: markerGroup.isFanned(marker) });
      });
      if (selected) marker.addTo(single);
      else grouped.push(marker);
    }
    markerGroup.replace([], grouped);
    groupedMarkers = grouped;
  }

  map.on('moveend', scheduleLayer);

  // ---- Liste « Mes bivouacs » ---------------------------------------------------------------

  const number = (value, digits = 0) => value.toLocaleString(getLanguage(), { maximumFractionDigits: digits });
  const meters = (value) => t('hikes.meters', { value: number(Math.round(value)) });

  // Créé par moi. Un visiteur n'a pas de compte (getUser() null) : rien n'est à lui.
  const isMine = (item) => Boolean(getUser()) && item.creator?.id === getUser().id;

  // Filtre par sorte (tout, randonnées, bivouacs, points d'eau…) et « créés par moi ».
  function matches(item) {
    if (following) return true;
    if (filter !== 'all' && item.kind !== filter) return false;
    return !mineOnly() || isMine(item);
  }
  const showsHikes = () => filter === 'all' || filter === 'hikes';

  // Dernière ligne d'un élément de la liste : qui l'a créé, seulement (demande de Gregory, 23/12/2026).
  function byLine(own, author) {
    if (own) return t('find.mine');
    return author?.login ? t('hikes.by', { login: author.login }) : t('hikes.byDeleted');
  }

  // Chiffres d'une randonnée, entre son titre et son auteur (demande de Gregory, 23/12/2026).
  function hikeFigures(hike) {
    const number = (value, digits = 0) => value.toLocaleString(getLanguage(), { maximumFractionDigits: digits });
    return [
      t('hikes.km', { value: number(hike.distance / 1000, 1) }),
      `↑ ${t('hikes.meters', { value: number(Math.round(hike.ascent)) })}`,
      t(hike.stageCount > 1 ? 'find.stages' : 'find.stage', { count: hike.stageCount }),
    ].join(' · ');
  }

  function hikeRow(hike) {
    const li = document.createElement('li');
    li.className = 'place-card';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'place-card__open';
    open.title = t('hikes.open');
    const icon = document.createElement('span');
    icon.className = 'place-card__icon place-card__icon--hike';
    icon.innerHTML = HIKE_ICON;
    icon.title = t('panel.hike');
    const body = document.createElement('span');
    body.className = 'place-card__body';
    const name = document.createElement('span');
    name.className = 'place-card__title';
    name.textContent = hike.title;
    const figures = document.createElement('span');
    figures.className = 'place-card__meta';
    figures.textContent = hikeFigures(hike);
    const meta = document.createElement('span');
    meta.className = 'place-card__meta';
    // Son auteur (B-06), et l'icône bleu-gris de la carte pour celle d'un autre (B-15).
    meta.textContent = byLine(hike.mine, hike.author);
    icon.classList.toggle('place-card__icon--hike-other', !hike.mine);
    body.append(name, figures, meta);
    open.append(icon, body);
    open.addEventListener('click', () => onOpenHike?.(hike.id));
    li.append(open);
    return li;
  }

  function renderList() {
    const list = $('places-list');
    list.replaceChildren();
    $('places-filter').value = filter;
    $('places-mine').checked = mine;
    const status = $('places-status');
    const bounds = map.getBounds();
    const known = [...queued().filter((p) => bounds.contains([p.lat, p.lon])), ...layerItems];
    const items = known.filter(matches);
    const hikes = showsHikes() ? getHikes().filter((h) => !mineOnly() || h.mine) : [];
    for (const hike of hikes) list.append(hikeRow(hike));
    const total = known.length + getHikes().length;
    const filtered = total || Object.keys(rangeParams).length; // le serveur ne renvoie que les randonnées filtrées
    status.textContent = !layerLoaded ? t('app.loading') : items.length || hikes.length ? '' : t(filtered ? 'places.emptyFilter' : 'places.empty');
    status.hidden = !status.textContent;
    for (const item of items) {
      const li = document.createElement('li');
      li.className = 'place-card';
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'place-card__open';
      open.title = t('places.open');
      const icon = document.createElement('span');
      icon.className = `place-card__icon place-marker--${item.kind}`;
      icon.innerHTML = placeIcon(item, 16);
      icon.title = t(`places.kind.${item.kind}`);
      const body = document.createElement('span');
      body.className = 'place-card__body';
      const name = document.createElement('span');
      name.className = 'place-card__title';
      name.textContent = placeName(item);
      const meta = document.createElement('span');
      meta.className = 'place-card__meta';
      const parts = [byLine(isMine(item), item.creator)];
      if (item.queued) parts.push(t(item.error ? 'places.rejected' : 'places.queued'));
      else if (item.pending) parts.push(t('places.pending'));
      meta.textContent = parts.join(' · ');
      body.append(name, meta);
      open.append(icon, body);
      open.addEventListener('click', () => openPlace(item.kind, item.id, { center: true }));
      li.append(open);
      list.append(li);
    }
  }

  $('places-filter').addEventListener('change', (event) => {
    filter = event.target.value;
    store(FILTER_KEY, filter);
    renderRanges();
    renderList();
    renderLayer();
    onFilterChange?.(filter);
  });
  $('places-mine').addEventListener('change', (event) => {
    mine = event.target.checked;
    store(MINE_KEY, String(mine));
    renderList();
    renderLayer();
    onFilterChange?.(filter);
  });

  // ---- Filtres des randonnées : étapes, distance, D+ (Gregory, 22/12/2026) ---------------------

  const ranges = rangeFilters($('map-filters'));
  try {
    ranges.restore(JSON.parse(readStored(RANGES_KEY, '{}')));
  } catch {
    // Valeur illisible : aucun filtre.
  }
  let rangeError = null; // clé du message affiché
  let rangeParams = ranges.read().params ?? {};

  function renderRanges() {
    const active = Object.keys(rangeParams).length > 0;
    $('map-filters').hidden = !showsHikes();
    $('map-filters-active').hidden = !active;
    $('map-filters-clear').hidden = !ranges.isActive();
    $('map-filters-error').textContent = rangeError ? t(rangeError) : '';
    $('map-filters-error').hidden = !rangeError;
    // Panneau fermé : une pastille rappelle que des randonnées sont cachées.
    $('panel-toggle').classList.toggle('is-filtered', active && showsHikes());
  }

  // Saisie invalide : message, et la carte garde les filtres d'avant.
  function applyRanges() {
    const { params, error } = ranges.read();
    rangeError = error ?? null;
    if (!error) {
      rangeParams = params;
      store(RANGES_KEY, JSON.stringify(ranges.save()));
      onRangesChange?.(rangeParams);
    }
    renderRanges();
  }
  $('map-filters').addEventListener('change', applyRanges);
  $('map-filters-clear').addEventListener('click', () => {
    ranges.clear();
    applyRanges();
  });
  renderRanges();

  // ---- Création (menu) : toucher la carte, fiche ----------------------------------------------

  function hintKey() {
    if (!placing) return '';
    if (placing.aim) return 'places.aimHint';
    if (placing.request) return 'places.request.moveHint';
    return placing.id ? 'places.moveHint' : `places.placeHint.${placing.kind}`;
  }

  function renderHint() {
    $('place-hint-text').textContent = hintKey() ? t(hintKey()) : '';
    $('place-hint').hidden = !placing;
    $('place-hint').classList.toggle('has-aim', Boolean(placing?.aim));
    $('place-hint-confirm').hidden = !placing?.aim;
    $('place-crosshair').hidden = !placing?.aim;
  }

  // « Créer » du menu, type choisi : un brouillon ouvert est abandonné (rien n'était créé).
  function startCreate(kind) {
    if (current?.draft) closeForm();
    startPlacing({ kind });
  }

  // Choix d'une position sur la carte : nouveau bivouac / POI, ou déplacement (id), direct ou demandé.
  // Écran tactile (demande de Gregory, 24/12/2026) : la croix au centre de la carte désigne l'endroit, et un
  // bouton valide ; toucher la carte y amène la croix. À la souris : un clic suffit.
  function startPlacing(target) {
    placing = { ...target, aim: isCoarsePointer() };
    renderHint();
    map.getContainer().classList.add('is-placing');
    onPlacing?.(true);
    renderLayer();
  }

  function stopPlacing() {
    placing = null;
    renderHint();
    map.getContainer().classList.remove('is-placing');
    onPlacing?.(false);
    renderLayer();
  }

  // « Annuler » (demande de Gregory, 23/12/2026) : rien n'est encore créé, il n'y a rien à supprimer.
  $('place-hint-cancel').addEventListener('click', () => stopPlacing());

  $('place-hint-confirm').addEventListener('click', () => placeAt(map.getCenter()));

  map.on('click', (e) => aimAt(e.latlng));

  function aimAt(latlng) {
    if (placing?.aim) return map.panTo(latlng);
    return placeAt(latlng);
  }

  function placeAt(latlng) {
    if (!placing) return undefined;
    const target = placing;
    placedAt = Date.now();
    stopPlacing();
    const point = toPoint(latlng);
    if (target.id) return moveTo(point);
    // Rien n'est créé avant « Enregistrer » (décision de Gregory, 18/12/2026) : fiche vide.
    openDraft(target.kind, point);
    return undefined;
  }

  // Fiche vide d'un nouveau point. onCreated(point, { reused }) : appelé après la création (éditeur :
  // conversion d'un point de la trace, qui reprend un bivouac existant à moins de 50 m, N7).
  function openDraft(kind, point, { onCreated = null, forTrack = false, center = true } = {}) {
    const draft = { kind, name: '', lat: point.lat, lon: point.lon, elevation: null, pending: true, canEdit: true, attributes: {}, remarks: '', description: '' };
    showForm(kind === 'bivouac' ? 'bivouac' : 'poi', draft, { draft: true, onCreated, forTrack });
    onShowPanel?.();
    // La fiche (tiroir sur téléphone) s'ouvre : le point reste visible à côté.
    if (center) mapView.centerOn([point.lat, point.lon], map.getZoom());
    form.name.focus({ preventScroll: true });
  }

  // Nouvelle position (bouton « déplacer » puis toucher, ou marqueur glissé) : brouillon mis à jour,
  // déplacement direct si permis, sinon demande à l'administrateur.
  function moveTo(point) {
    if (!current) return undefined;
    if (current.draft) {
      current.data = { ...current.data, ...point };
      renderLayer();
      return undefined;
    }
    if (current.data.canMove) return savePlace({ lat: point.lat, lon: point.lon }, { moved: true });
    renderLayer(); // le marqueur glissé revient à sa place en attendant la validation
    return openRequest({ kind: 'move', ...point });
  }

  // ---- Fiche --------------------------------------------------------------------------------

  const form = $('place-form');
  // Fiche en carte flottante (option B, Gregory, 19/12/2026) : lecture d'abord, puis formulaire.
  const card = $('place-card');

  function errorKey(code) {
    const key = `error.${code}`;
    return t(key) === key ? 'error.UNKNOWN' : key;
  }

  function showError(key, params = {}) {
    const box = $('place-error');
    box.dataset.key = key;
    box.textContent = t(key, params);
    box.hidden = false;
  }

  // Erreur d'API, avec le nom du point trop proche (409 PLACE_TOO_CLOSE).
  function apiErrorText(res) {
    const near = res.data?.error?.near;
    if (res.code === 'PLACE_TOO_CLOSE' && near) {
      return { key: 'error.PLACE_TOO_CLOSE_NAMED', params: { name: near.name || t(`places.unnamed.${near.kind}`) } };
    }
    // Point encore caché d'un autre (moins de 24 h) : rien n'en est dit (N6).
    if (res.code === 'PLACE_TOO_CLOSE' && res.data?.error?.hidden) return { key: 'error.PLACE_TOO_CLOSE_HIDDEN', params: {} };
    return { key: errorKey(res.code), params: {} };
  }

  function clearError() {
    const box = $('place-error');
    box.hidden = true;
    delete box.dataset.key;
  }

  // goneKey : message si le point n'est plus lisible (lien de partage).
  async function openPlace(kind, id, { center, goneKey = null }) {
    const waiting = queued().find((p) => p.id === id);
    if (waiting) {
      if (placing) stopPlacing();
      showForm(kind, waiting);
      onShowPanel?.();
      if (center) mapView.centerOn([waiting.lat, waiting.lon], Math.max(map.getZoom(), PLACE_ZOOM));
      return undefined;
    }
    const local = device?.places.find((p) => p.id === id);
    const res = local && !device.isOnline() ? { ok: false } : await api('GET', `/${pathOf(kind)}/${encodeURIComponent(id)}`, undefined, { timeout: local ? DEVICE_TIMEOUT_MS : undefined });
    if (local && !res.ok) {
      showForm(kind, deviceItem(local));
      onShowPanel?.();
      if (center) mapView.centerOn([local.lat, local.lon], Math.max(map.getZoom(), PLACE_ZOOM));
      return undefined;
    }
    if (res.status === 401) return onUnauthorized();
    if (!res.ok) {
      onMessage(goneKey && res.status === 404 ? goneKey : errorKey(res.code), 'error');
      refresh();
      return undefined;
    }
    const data = res.data.bivouac ?? res.data.poi;
    if (placing) stopPlacing();
    showForm(kind, data);
    onShowPanel?.();
    if (center) mapView.centerOn([data.lat, data.lon], Math.max(map.getZoom(), PLACE_ZOOM));
    return undefined;
  }

  // mode : 'read' (point existant, décision de Gregory, 19/12/2026) ou 'edit' (formulaire ; toujours
  // pour un point pas encore créé).
  function showForm(kind, data, { draft = false, onCreated = null, forTrack = false, mode = draft ? 'edit' : 'read' } = {}) {
    current = { kind, data, draft, onCreated, forTrack, mode };
    if (draft) loadPlaceDelay();
    card.hidden = false;
    clearError();
    const isBivouac = kind === 'bivouac';
    $('place-form-icon').className = `place-card__icon place-marker--${data.kind}`;
    $('place-form-icon').innerHTML = kindIcon(data.kind, 18);
    for (const el of card.querySelectorAll('[data-for="bivouac"]')) el.hidden = !isBivouac;
    for (const el of card.querySelectorAll('[data-for="poi"]')) el.hidden = isBivouac;
    form.name.value = data.name ?? '';
    form.remarks.value = data.remarks ?? '';
    if (isBivouac) {
      form.description.value = data.description ?? '';
      for (const key of ['water', 'shelter', 'flat']) form[key].value = data.attributes?.[key] ?? 'unknown';
      form.tentCapacity.value = data.attributes?.tentCapacity ?? '';
    } else {
      form.type.value = data.kind;
    }
    renderFormInfo();
    if (draft) {
      photos.clear();
      $('place-photos').hidden = true;
    } else photos.show(kind, data);
    if (isBivouac && !draft && !data.pending && !following) reviewSection.show('bivouac', data.id);
    else reviewSection.clear();
    renderMode();
    showRejection();
    scrollToTop();
    renderLayer();
  }

  // Point refusé par le serveur à l'envoi : la raison, sur sa fiche.
  function showRejection() {
    const { error } = current.data;
    if (!error) return;
    const { near, hidden: isHidden } = error;
    const { key, params } = apiErrorText({ code: error.code, data: { error: { near, hidden: isHidden } } });
    showError(key, params);
  }

  // Contenu de la fiche remis en haut : autre point, ou passage de la lecture à la modification.
  function scrollToTop() {
    card.querySelector('.float-card__body').scrollTop = 0;
  }

  function renderMode() {
    if (!current) return;
    const { mode, data, draft } = current;
    $('place-read').hidden = mode !== 'read';
    form.hidden = mode !== 'edit';
    photos.setEditable(mode === 'edit');
    $('place-card-title').textContent = draft ? t(`places.newKind.${data.kind}`) : placeName(data);
    renderCreator();
    renderFavorite();
    // Moins de 24 h : pas encore de lien (B-27).
    $('place-share').hidden = mode !== 'read' || Boolean(data.pending) || following;
    if (mode === 'read') renderRead();
  }

  // Lecture de la fiche : type et altitude, description, attributs, remarques.
  function renderRead() {
    const { data, kind } = current;
    const meta = [t(`places.kind.${data.kind}`)];
    if (data.elevation !== null && data.elevation !== undefined) meta.push(meters(data.elevation));
    $('place-read-meta').textContent = meta.join(' · ');
    const text = (id, value) => {
      $(id).textContent = value ?? '';
      $(id).hidden = !value;
    };
    text('place-read-description', kind === 'bivouac' ? data.description : '');
    text('place-read-remarks', data.remarks);
    // Une case par attribut renseigné : icône bleue (oui) ou grise et barrée (non), avec son texte.
    const facts = $('place-read-attributes');
    facts.replaceChildren();
    const addFact = (icon, yes, label) => {
      const li = document.createElement('li');
      li.className = yes ? 'place-fact' : 'place-fact place-fact--no';
      li.innerHTML = svg(!yes && icon === 'flat' ? SLOPE : FACT_ICONS[icon] + (yes ? '' : NO_BAR), 24);
      const span = document.createElement('span');
      span.textContent = label;
      li.append(span);
      facts.append(li);
    };
    if (kind === 'bivouac') {
      const a = data.attributes ?? {};
      for (const key of ['water', 'shelter', 'flat']) {
        if (a[key] === 'yes' || a[key] === 'no') addFact(key, a[key] === 'yes', t(`places.fact.${key}.${a[key]}`));
      }
      const tents = a.tentCapacity;
      if (tents !== null && tents !== undefined) {
        addFact('tents', tents > 0, t(`places.fact.tents.${tents === 0 ? 'none' : tents === 1 ? 'one' : 'many'}`, { n: tents }));
      }
    }
    facts.hidden = !facts.children.length;
    const edit = t(data.canEdit ? 'places.edit' : 'places.propose');
    $('place-edit-label').textContent = edit;
    // Bivouac de moins de 24 h d'un autre, lu par une randonnée publique (B-26) : rien à modifier.
    $('place-edit').hidden = Boolean(data.readOnly) || !canEditHere(data);
  }

  function setMode(mode) {
    if (!current || current.draft) return;
    // Retour à la lecture : le formulaire reprend les valeurs enregistrées.
    if (mode === 'read') return showForm(current.kind, current.data);
    current.mode = mode;
    clearError();
    renderMode();
    scrollToTop();
    renderLayer(); // le marqueur devient glissable
    form.name.focus({ preventScroll: true });
    return undefined;
  }
  $('place-edit').addEventListener('click', () => requireAccount() && setMode('edit'));
  $('place-share').addEventListener('click', () => {
    if (current) onShare({ ...current.data, kind: current.kind === 'bivouac' ? 'bivouac' : 'poi', title: placeName(current.data) });
  });

  // Favori (B-41, Gregory, 22/12/2026) : point communautaire d'un autre, sur sa fiche en lecture.
  function renderFavorite() {
    const button = $('place-favorite');
    const { data, draft, mode } = current;
    button.hidden = Boolean(draft) || mode !== 'read' || !data.canFavorite || following;
    button.setAttribute('aria-pressed', String(Boolean(data.favorite)));
    button.title = t(data.favorite ? 'favorites.remove' : 'favorites.add');
    button.setAttribute('aria-label', button.title);
  }
  function favoriteChanged(id, favorite) {
    if (!current || current.draft || current.data.id !== id) return;
    current.data.favorite = favorite;
    renderFavorite();
  }
  $('place-favorite').addEventListener('click', async () => {
    if (!current || current.draft) return;
    const { kind, data } = current;
    $('place-favorite').disabled = true;
    const res = await api(data.favorite ? 'DELETE' : 'PUT', `/${kind === 'bivouac' ? 'bivouacs' : 'pois'}/${encodeURIComponent(data.id)}/favorite`);
    $('place-favorite').disabled = false;
    if (res.status === 401) {
      onUnauthorized();
      return;
    }
    if (!res.ok) {
      const key = `error.${res.code}`;
      onMessage(t(key) === key ? 'error.UNKNOWN' : key, 'error');
      return;
    }
    favoriteChanged(data.id, !data.favorite);
  });

  const dateTime = (value) => new Date(value).toLocaleString(getLanguage(), { dateStyle: 'short', timeStyle: 'short' });
  const isAdmin = () => getUser?.()?.role === 'admin';

  // Délai avant qu'un point devienne public (ADM-16), relu à chaque nouveau point : l'administrateur
  // peut le changer à tout moment.
  let placeDelayHours = null;
  async function loadPlaceDelay() {
    const res = await api('GET', '/legal');
    if (!res.ok) return;
    placeDelayHours = res.data.placeDelayHours;
    if (current?.draft) renderCreator();
  }

  function renderCreator() {
    const { data, draft, mode } = current;
    const parts = [];
    let creator = []; // pseudo à toucher : son profil public (B-40)
    if (draft) {
      if (!connection.isOnline()) parts.push(t('places.draftOffline'));
      if (placeDelayHours) parts.push(t('places.draftNote', { delay: formatDelay(placeDelayHours, getLanguage()) }));
    } else if (data.queued) parts.push(t(data.error ? 'places.rejectedNote' : 'places.queuedNote'));
    else {
      if (data.creator?.login) creator = textWithLogin('places.creator', data.creator.login, {}, { t, onOpenProfile: following ? null : onOpenProfile });
      else parts.push(t('places.creatorDeleted'));
      // Pendant 24 h : visible de son créateur seul, qui le modifie librement (N1, N5).
      if (data.pending && data.canEdit && !isAdmin() && canEditHere(data)) parts.push(t('places.freeUntil', { date: dateTime(data.communityAt) }));
      else if (data.pending && data.communityAt) parts.push(t('places.communityFrom', { date: dateTime(data.communityAt) }));
      // Après : les changements sont proposés à l'administrateur (N2) ; dit en modification
      // seulement (demande de Gregory, 23/12/2026).
      if (mode === 'edit' && getUser() && !data.canEdit && !data.readOnly) parts.push(t('places.proposeNote'));
    }
    // Avertissement B-07 : tout point communautaire, et le bivouac récent d'un autre lu par une
    // randonnée publique ; bulle « ? », en lecture (demande de Gregory, 23/12/2026).
    const noWarning = draft || mode !== 'read' || Boolean(data.pending && !data.readOnly);
    $('place-warning-help').hidden = noWarning;
    if (noWarning) $('place-warning').hidden = true;
    $('place-creator').replaceChildren(...creator, creator.length && parts.length ? ' ' : '', parts.join(' '));
    $('place-creator').hidden = !creator.length && !parts.length;
    $('place-name-label').textContent = t('places.name.required');
    $('place-name-hint').hidden = true;
    // Bouton : « Enregistrer », ou « Proposer la modification ».
    $('place-save-label').textContent = t(draft || data.canEdit ? 'hikes.save' : 'places.propose');
  }

  const REQUEST_LABELS = { edit: 'places.request.pending.edit', move: 'places.request.pending.move', delete: 'places.request.pending.delete', photo: 'places.request.pending.photo' };

  function renderRequests() {
    const box = $('place-requests');
    box.replaceChildren();
    const requests = current.draft || following ? [] : current.data.requests ?? [];
    box.hidden = !requests.length;
    for (const r of requests) {
      const li = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = t(REQUEST_LABELS[r.kind]) + (r.mine ? ` ${t('places.request.mine')}` : '');
      li.append(text);
      if (r.mine) {
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'icon-button';
        cancel.textContent = '×';
        cancel.title = t('places.request.cancel');
        cancel.setAttribute('aria-label', t('places.request.cancel'));
        cancel.addEventListener('click', () => cancelRequest(r.id));
        li.append(cancel);
      }
      box.append(li);
    }
  }

  function renderFormInfo() {
    if (!current) return;
    const { data, draft } = current;
    renderCreator();
    renderRequests();
    // Pas encore créé : ni déplacer (glisser le marqueur suffit), ni supprimer (fermer = annuler).
    $('place-delete').hidden = draft;
    $('place-move').hidden = draft;
    const labelKey = (direct, base) => (direct ? base : `${base}Request`);
    for (const [id, key, direct] of [['place-move', 'places.move', data.canMove], ['place-delete', 'places.delete', data.canDelete]]) {
      const label = t(labelKey(direct, key));
      $(id).title = label;
      $(id).setAttribute('aria-label', label);
    }
    $('place-back').hidden = draft; // nouveau point : le × de la fiche annule
    $('place-back').title = t('places.cancelEdit');
    $('place-back').setAttribute('aria-label', $('place-back').title);
    // Altitude : calculée par BRouter, corrigeable à la main ; un déplacement la recalcule.
    // En mètres entiers, comme à la lecture et comme le serveur les attend.
    form.elevation.value = roundedElevation(data) ?? '';
    const hikes = $('place-hikes');
    hikes.replaceChildren();
    const usedBy = data.hikes ?? [];
    $('place-hikes-title').closest('.place-info').hidden = draft || current.kind !== 'bivouac';
    $('place-hikes-title').textContent = usedBy.length ? t('places.hikes') : t('places.usedBy.none');
    for (const h of usedBy) {
      const li = document.createElement('li');
      li.textContent = h.title;
      hikes.append(li);
    }
    // Randonnées des autres : le nombre des publiques seulement (B-14, décision de Gregory, 18/12/2026).
    if (data.publicHikes) {
      const li = document.createElement('li');
      li.textContent = t(usedBy.length ? 'places.publicHikesToo' : 'places.publicHikes', { count: data.publicHikes });
      hikes.append(li);
      if (!usedBy.length) $('place-hikes-title').textContent = t('places.hikesAll');
    }
  }

  function closeForm() {
    current = null;
    if (requestDialog.open) requestDialog.close();
    photos.clear();
    reviewSection.clear();
    form.hidden = true;
    card.hidden = true;
    if (placing?.id) stopPlacing();
    renderLayer();
    if (listShown) renderList();
  }

  function readForm() {
    const body = { name: form.name.value, remarks: form.remarks.value };
    if (current.kind === 'bivouac') {
      body.description = form.description.value;
      const capacity = form.tentCapacity.value.trim();
      body.attributes = {
        water: form.water.value,
        shelter: form.shelter.value,
        flat: form.flat.value,
        tentCapacity: capacity === '' ? null : Number(capacity),
      };
      if (body.attributes.tentCapacity !== null && !Number.isInteger(body.attributes.tentCapacity)) return { error: 'error.INVALID_ATTRIBUTES' };
    } else {
      body.type = form.type.value;
    }
    // N'envoie l'altitude que si elle a été changée dans le champ.
    const elevation = form.elevation.value.trim();
    const shown = roundedElevation(current.data);
    const typed = elevation === '' ? null : Number(elevation);
    if (typed !== null && !Number.isFinite(typed)) return { error: 'error.INVALID_ELEVATION' };
    if (typed !== shown) body.elevation = typed;
    return body;
  }

  // Enregistre la fiche (ou seulement la position, moved). Un POI qui change de type reste un POI.
  async function savePlace(body, { moved = false } = {}) {
    if (!current) return;
    const { kind, data, draft } = current;
    if (draft) return createPlace(body);
    if (data.queued) return saveQueued(body, { moved });
    // Après 24 h : la fiche modifiée devient une proposition à l'administrateur (N2).
    if (!moved && !data.canEdit) return openRequest({ kind: 'edit', changes: body });
    const res = await api('PATCH', `/${pathOf(kind)}/${encodeURIComponent(data.id)}`, body);
    if (res.status === 401) return onUnauthorized();
    if (!res.ok) {
      if (moved) renderLayer(); // le marqueur glissé revient à sa place
      const { key, params } = apiErrorText(res);
      return showError(key, params);
    }
    const next = res.data.bivouac ?? res.data.poi;
    if (current?.data.id === data.id) {
      // Enregistrée : retour à la lecture, à jour ; déplacée : la fiche reste dans son mode.
      if (moved) {
        current.data = next;
        renderFormInfo();
        renderMode();
      } else showForm(kind, next);
    }
    if (following) onKept(next, next.id);
    if (kind === 'bivouac') {
      if (moved) onBivouacChanged?.({ type: 'moved', id: next.id, lat: next.lat, lon: next.lon });
      else onBivouacChanged?.({ type: 'renamed', id: next.id, name: next.name });
    }
    refresh();
    return undefined;
  }

  // Point qui attend l'envoi : modifié ou déplacé sur l'appareil.
  function saveQueued(body, { moved }) {
    const { kind, data } = current;
    const point = { kind: body.type ?? data.kind, lat: body.lat ?? data.lat, lon: body.lon ?? data.lon };
    const near = connection.isOnline() ? null : nearOnDevice(point, data.id);
    if (near) {
      renderLayer(); // le marqueur glissé revient à sa place
      return showNear(near);
    }
    let entry;
    try {
      entry = pending.update(data.clientId, { ...point, body: moved ? {} : body });
    } catch {
      return showError('error.DEVICE_FULL');
    }
    if (!entry) return undefined;
    if (moved) {
      // La saisie en cours reste dans le formulaire.
      current.data = queuedItem(entry);
      clearError();
      renderFormInfo();
      renderMode();
      renderLayer();
    } else showForm(kind, queuedItem(entry));
    pending.sync();
    return undefined;
  }

  // Création gardée sur l'appareil : réseau absent, ou Traceo sans réponse.
  function queuePlace(body) {
    const { kind, data, clientId } = current;
    const point = { kind: body.type ?? data.kind, lat: data.lat, lon: data.lon };
    const near = nearOnDevice(point);
    if (near) return showNear(near);
    let entry;
    try {
      entry = pending.add({ clientId, ...point, body, hikeId: following ? getHikeId() : null });
    } catch {
      return showError('error.DEVICE_FULL');
    }
    showForm(kind, queuedItem(entry));
    onMessage('places.kept');
    pending.sync();
    return undefined;
  }

  // Premier « Enregistrer » d'une fiche nouvelle : le point est créé, la fiche reste ouverte pour
  // ajouter des photos (choix de Claude, à valider). Sans réseau, il est gardé sur l'appareil (C-24), sauf
  // pour la trace en cours d'édition, qui a besoin du serveur.
  async function createPlace(body) {
    const draft = current;
    const { kind, data, onCreated, forTrack } = draft;
    draft.clientId ??= newClientId();
    if (!forTrack && !connection.isOnline()) return queuePlace(body);
    const res = await api('POST', `/${pathOf(kind)}`, { ...body, lat: data.lat, lon: data.lon, ...(forTrack ? { forTrack: true } : { clientId: draft.clientId }) }, { timeout: forTrack ? undefined : CREATE_TIMEOUT_MS });
    const lost = !forTrack && isTemporary(res);
    if (lost && current === draft) queuePlace(body);
    if (res.status === 401) return onUnauthorized();
    if (lost || current !== draft) return undefined; // fiche abandonnée pendant l'envoi
    if (!res.ok) {
      const { key, params } = apiErrorText(res);
      return showError(key, params);
    }
    const created = res.data.bivouac ?? res.data.poi;
    showForm(kind, created);
    onMessage(res.data.reused ? 'places.reused' : 'places.created');
    if (following) onKept(created, created.id);
    onCreated?.(created, { reused: Boolean(res.data.reused) });
    refresh();
    return undefined;
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!current) return;
    clearError();
    const body = readForm();
    if (body.error) return showError(body.error);
    // Nom obligatoire (règle simplifiée du 18/12/2026).
    if (!body.name.trim()) return showError('error.NAME_REQUIRED');
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    return savePlace(body).finally(() => {
      button.disabled = false;
    });
  });

  $('place-back').addEventListener('click', () => setMode('read'));
  $('place-card-close').addEventListener('click', () => closeForm());
  $('place-move').addEventListener('click', () => {
    if (current && !current.draft) startPlacing({ kind: current.kind, id: current.data.id, request: !current.data.canMove });
  });

  // Suppression : confirmation qui nomme les randonnées qui utilisent le bivouac.
  const deleteDialog = $('place-delete-dialog');
  $('place-delete').addEventListener('click', () => {
    if (!current || current.draft) return;
    const { data, kind } = current;
    if (!data.canDelete) return openRequest({ kind: 'delete' });
    const usedBy = data.hikes ?? [];
    $('place-delete-text').textContent = t(`places.delete.confirm.${kind === 'bivouac' ? 'bivouac' : 'poi'}`, { name: placeName(data) });
    const list = $('place-delete-hikes');
    list.replaceChildren();
    for (const h of usedBy) {
      const li = document.createElement('li');
      li.textContent = h.title;
      list.append(li);
    }
    $('place-delete-used').hidden = !usedBy.length;
    list.hidden = !usedBy.length;
    const others = data.otherHikes ?? 0;
    $('place-delete-others').textContent = others ? t('places.delete.others', { count: others }) : '';
    $('place-delete-others').hidden = !others;
    deleteDialog.querySelector('[data-role="error"]').hidden = true;
    deleteDialog.showModal();
  });
  deleteDialog.querySelector('[data-action="cancel"]').addEventListener('click', () => deleteDialog.close());
  deleteDialog.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!current) return deleteDialog.close();
    const { kind, data } = current;
    if (data.queued) {
      deleteDialog.close();
      closeForm();
      pending.remove(data.clientId);
      return undefined;
    }
    const res = await api('DELETE', `/${pathOf(kind)}/${encodeURIComponent(data.id)}`);
    if (res.status === 401) {
      deleteDialog.close();
      return onUnauthorized();
    }
    if (!res.ok && res.status !== 404) {
      const box = deleteDialog.querySelector('[data-role="error"]');
      box.textContent = t(errorKey(res.code));
      box.hidden = false;
      return undefined;
    }
    deleteDialog.close();
    closeForm();
    if (following) onKept(null, data.id);
    if (kind === 'bivouac') onBivouacChanged?.({ type: 'deleted', id: data.id });
    refresh();
    return undefined;
  });

  // ---- Demandes à l'administrateur (décisions de Gregory, 18/12/2026) ---------------------------

  const requestDialog = $('place-request-dialog');
  let pendingRequest = null; // { kind: 'move' | 'delete' | 'photo', lat?, lon?, photo? }

  function openRequest(request) {
    if (!current || current.draft) return;
    pendingRequest = request;
    $('place-request-title').textContent = t(`places.request.title.${request.kind}`, { name: placeName(current.data) });
    requestDialog.querySelector('[name="comment"]').value = '';
    requestDialog.querySelector('[data-role="error"]').hidden = true;
    requestDialog.showModal();
  }

  requestDialog.querySelector('[data-action="cancel"]').addEventListener('click', () => requestDialog.close());
  requestDialog.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!current || !pendingRequest) return requestDialog.close();
    const { kind, data } = current;
    const comment = requestDialog.querySelector('[name="comment"]').value;
    const res = await api('POST', `/${pathOf(kind)}/${encodeURIComponent(data.id)}/requests`, { ...pendingRequest, comment });
    if (res.status === 401) {
      requestDialog.close();
      return onUnauthorized();
    }
    if (!res.ok) {
      const box = requestDialog.querySelector('[data-role="error"]');
      const { key, params } = apiErrorText(res);
      box.textContent = t(key, params);
      box.hidden = false;
      return undefined;
    }
    requestDialog.close();
    if (current?.data.id === data.id) {
      current.data = { ...current.data, requests: res.data.requests };
      // Modification proposée : la fiche remontre les valeurs actuelles, en attendant la décision.
      if (pendingRequest?.kind === 'edit') showForm(current.kind, current.data);
      else renderRequests();
    }
    onMessage('places.request.sent');
    return undefined;
  });

  async function cancelRequest(requestId) {
    if (!current) return undefined;
    const { kind, data } = current;
    const res = await api('DELETE', `/${pathOf(kind)}/${encodeURIComponent(data.id)}/requests/${encodeURIComponent(requestId)}`);
    if (res.status === 401) return onUnauthorized();
    if (!res.ok && res.status !== 404) return showError(errorKey(res.code));
    if (current?.data.id === data.id) {
      const requests = res.ok ? res.data.requests : (data.requests ?? []).filter((r) => r.id !== requestId);
      current.data = { ...current.data, requests };
      renderRequests();
    }
    return undefined;
  }

  // ---- Interface publique -------------------------------------------------------------------

  // Recharge la zone visible (couche et liste).
  function refresh() {
    loadLayer();
  }

  function relocalize() {
    translatePage(card);
    renderList();
    renderFormInfo();
    renderMode();
    photos.relocalize();
    reviewSection.relocalize();
    renderLayer();
    renderHint();
  }


  return {
    // Application affichée (connecté ou visiteur) ou quittée.
    start() {
      active = true;
      $('places-mine').closest('label').hidden = !getUser();
      renderLayer(); // sans réseau, au moins les points qui attendent l'envoi
      loadLayer();
    },
    reset() {
      active = false;
      clearTimeout(layerTimer);
      layerItems = [];
      layerLoaded = false;
      listShown = false;
      hidden = new Set();
      current = null;
      photos.clear();
      reviewSection.clear();
      if (placing) stopPlacing();
      if (requestDialog.open) requestDialog.close();
      following = false;
      device = null;
      form.hidden = true;
      card.hidden = true;
      layer.clearLayers();
    },
    // Vue « Bivouacs et POI » montrée dans le panneau : zone visible chargée (ou rechargée).
    showList() {
      listShown = true;
      renderList();
      loadLayer();
    },
    // Le panneau montre une autre vue (ou se ferme) : la liste ne demande plus la zone visible.
    hideList() {
      listShown = false;
    },
    // Panneau refermé par sa croix (ou par l'entrée du menu), ou autre vue montrée : la fiche ouverte
    // est quittée comme par la flèche de retour (marqueur redevenu normal, brouillon abandonné,
    // changements non enregistrés perdus) (demande de Gregory, 18/12/2026).
    closeSheet() {
      if (current) closeForm();
    },
    // Point supprimé depuis l'administration : mêmes suites que depuis sa fiche.
    deletedElsewhere({ kind, id }) {
      if (current?.data.id === id) closeForm();
      if (kind === 'bivouac') onBivouacChanged?.({ type: 'deleted', id });
      refresh();
    },
    // Favori ajouté ou retiré depuis « Mes enregistrements ».
    favoriteChanged,
    // Filtre du panneau : les randonnées sont-elles montrées (carte et liste) ?
    showsHikes,
    // Filtres étapes, distance, D+ des randonnées : paramètres de l'API.
    hikeRanges: () => rangeParams,
    // « Créés par moi » : il vaut aussi pour les randonnées (lot B2).
    mineOnly,
    // Randonnées de la zone rechargées (hike-traces.js) : liste à jour si elle est affichée.
    hikesChanged() {
      if (listShown) renderList();
    },
    // « Créer » du menu : create(kind), kind parmi KINDS.
    create: startCreate,
    refresh,
    relocalize,
    // Bivouac ou POI touché dans « Mes enregistrements » : la carte se centre dessus, au zoom où il
    // n'est plus regroupé, sans ouvrir sa fiche (décision de Gregory, 19/12/2026).
    show(place) {
      mapView.centerOn([place.lat, place.lon], Math.max(map.getZoom(), PLACE_ZOOM));
    },
    // Fiche d'un bivouac ou d'un POI : depuis l'administration (carte centrée), ou après la conversion
    // d'un point en bivouac dans l'éditeur (center false : le point est déjà sous les yeux).
    open(kind, id, { center = true, goneKey } = {}) {
      return openPlace(kind, id, { center, goneKey });
    },
    // Point dont la fiche est ouverte : { kind, id }, ou null.
    openTarget: () => (current && !current.draft && !current.data.queued ? { kind: current.kind === 'bivouac' ? 'bivouac' : 'poi', id: current.data.id } : null),
    // Fiche vide d'un bivouac pour un point de la trace (éditeur, N4) : rien n'est créé avant
    // « Enregistrer » ; onCreated(bivouac, { reused }) le rattache alors au point.
    createForTrack(point, onCreated) {
      if (placing) stopPlacing();
      openDraft('bivouac', point, { onCreated, forTrack: true, center: false });
    },
    // Points créés sans réseau, en attente d'envoi, pour « Mes enregistrements ».
    queued,
    pendingChanged() {
      if (!active) return;
      renderLayer();
      if (listShown) renderList();
    },
    // Envoyé : la fiche ouverte devient celle du serveur, sans perdre une saisie en cours.
    queuedSent({ clientId }, place) {
      layerItems = [place, ...layerItems.filter((i) => i.id !== place.id)];
      if (current?.data.id === localId(clientId)) {
        if (current.mode === 'read') showForm(current.kind, place);
        else {
          const untouched = form.elevation.value === String(roundedElevation(current.data) ?? '');
          current.data = place;
          if (untouched) form.elevation.value = roundedElevation(place) ?? '';
          clearError();
          renderMode();
        }
      }
      refresh();
    },
    queuedRejected({ clientId, error }) {
      if (current?.data.id !== localId(clientId)) return;
      current.data = { ...current.data, error };
      renderMode();
      showRejection();
    },
    // Bivouacs dessinés par la randonnée ouverte (points de sa trace) : pas en double dans la couche.
    setHidden(ids) {
      const next = new Set(ids);
      if (next.size === hidden.size && [...next].every((id) => hidden.has(id))) return;
      hidden = next;
      renderLayer();
    },
    // Randonnée suivie gardée sur l'appareil (lot C1-5) : { places, readPhoto(id, size), isOnline() }, ou null.
    setDevice(next) {
      device = next;
      loadLayer();
    },
    // Mode « suivre » : la fiche ouverte se ferme, les filtres du panneau ne comptent plus.
    setFollowing(on) {
      following = on;
      if (placing) stopPlacing();
      if (current) closeForm();
      else renderLayer();
    },
    // L'éditeur prend le toucher d'un bivouac en mode édition (ajout à la fin de la trace).
    setInterceptor(fn) {
      interceptor = fn;
    },
    // Vrai si le toucher en cours sert à placer un bivouac ou un POI : l'éditeur de trace l'ignore.
    takesMapClick() {
      return Boolean(placing) || Date.now() - placedAt < 400;
    },
  };
}
