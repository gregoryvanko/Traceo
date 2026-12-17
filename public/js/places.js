// « Mes bivouacs » et POI (lot 8) : couche de la carte, liste dans le panneau, fiche, création.
//
// Décisions de Gregory (15/12/2026) :
//   - bivouacs et POI (eau, point de vue, danger) sont indépendants des randonnées et privés en
//     phase A : chacun ne voit que les siens (A-53) ; sur la carte, l'administrateur voit ceux de
//     tous, comme les traces (décision de Gregory, 17/12/2026), sa liste ne montrant que les siens ;
//   - ils s'affichent TOUJOURS sur la zone visible de la carte (liste, consultation, édition) ; une
//     entrée du menu hamburger les montre ou les cache (choix gardé dans le navigateur) ;
//   - « Mes bivouacs » est une liste dans le panneau (tiroir sur téléphone), filtrable par type ;
//     toucher un élément centre la carte et ouvre sa fiche dans le panneau ;
//   - un bivouac isolé ou un POI se crée par le bouton « + » de la liste : choisir le type, puis
//     toucher la carte ;
//   - l'altitude vient de BRouter (calculée par le serveur) ;
//   - supprimer un bivouac encore utilisé : confirmation qui nomme les randonnées, puis son point
//     devient une fin d'étape sans bivouac dans chacune.
// En mode édition d'une randonnée, toucher un bivouac l'ajoute à la fin de la trace (lot 7) :
// l'éditeur le demande par setInterceptor.

import { api } from './api.js';
import { translatePage } from './i18n.js';
import { setupPhotos } from './photos.js';

const L = window.L;
const $ = (id) => document.getElementById(id);

export const KINDS = Object.freeze(['bivouac', 'water', 'viewpoint', 'danger']);
const POI_KINDS = KINDS.filter((k) => k !== 'bivouac');
const TRISTATE = ['unknown', 'yes', 'no'];

const VISIBLE_KEY = 'traceo.placesVisible';
// Ancienne clé du lot 7 (couche « mes bivouacs » en édition), reprise comme valeur par défaut.
const OLD_VISIBLE_KEY = 'traceo.bivouacLayerVisible';
const FILTER_KEY = 'traceo.placesFilter';
const LAYER_DELAY_MS = 300;
const PLACE_ZOOM = 15;
// Regroupement des marqueurs proches (demande de Gregory, 17/12/2026, même principe que les icônes
// des randonnées) : une icône avec leur nombre, écartée en éventail au toucher. À partir de ce zoom,
// plus de regroupement, pour toucher chaque marqueur directement (en édition notamment : un bivouac
// touché s'ajoute à la trace) (validé par Gregory, 17/12/2026).
const CLUSTER_OFF_ZOOM = 15;

const svg = (body, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false">${body}</svg>`;
const stroke = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
// Icônes des types (choix de Claude, à valider) : tente, goutte, œil, triangle.
export const KIND_ICONS = Object.freeze({
  bivouac: `<path d="M2 20h20M12 4 3 20M12 4l9 16M12 13l-3 7M12 13l3 7" ${stroke}/>`,
  water: `<path d="M12 3s-6 7-6 11.5a6 6 0 0 0 12 0C18 10 12 3 12 3z" ${stroke}/>`,
  viewpoint: `<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" ${stroke}/><circle cx="12" cy="12" r="3" ${stroke}/>`,
  danger: `<path d="M12 3.5 2.5 20h19L12 3.5z" ${stroke}/><path d="M12 10v4.5M12 17.2v.3" ${stroke}/>`,
});
export const kindIcon = (kind, size) => svg(KIND_ICONS[kind] ?? KIND_ICONS.bivouac, size);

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
const pathOf = (kind) => (kind === 'bivouac' ? 'bivouacs' : 'pois');

// mapView : carte (map.js). onUnauthorized() : jeton refusé. onMessage(key, kind) : message global.
// onShowPanel() : montre la vue « Mes bivouacs » dans le panneau (et l'ouvre).
// onPlacing(on) : début / fin du choix d'une position sur la carte (sur téléphone, le tiroir se
// referme pour libérer la carte). onBivouacChanged({ type: 'moved' | 'deleted' | 'renamed', ... }) :
// pour la randonnée ouverte.
export function setupPlaces({ mapView, t, getLanguage, onUnauthorized, onMessage, onShowPanel, onPlacing, onBivouacChanged }) {
  const { map } = mapView;
  // Marqueurs regroupés ; la fiche ouverte a le sien à part (glissable, jamais regroupé). Sans le
  // plugin (non chargé), les marqueurs restent séparés.
  const clustered = (L.markerClusterGroup
    ? L.markerClusterGroup({
      zoomToBoundsOnClick: false, // toucher un groupe l'écarte, sans zoomer
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: false,
      disableClusteringAtZoom: CLUSTER_OFF_ZOOM,
      maxClusterRadius: 40,
      spiderLegPolylineOptions: { weight: 2, color: '#111111', opacity: 0.5 },
      spiderfyDistanceMultiplier: isCoarsePointer() ? 1.8 : 1.4,
      iconCreateFunction: (cluster) => {
        const size = isCoarsePointer() ? 38 : 32;
        return L.divIcon({ className: 'place-marker place-marker--group', html: `<span>${cluster.getChildCount()}</span>`, iconSize: [size, size] });
      },
    })
    : L.layerGroup()).addTo(map);
  clustered.on?.('clusterclick', (e) => {
    if (placing) return;
    e.layer.spiderfy();
  });
  const single = L.layerGroup().addTo(map);
  const layer = { clearLayers() { clustered.clearLayers(); single.clearLayers(); } };
  let visible = readStored(VISIBLE_KEY, readStored(OLD_VISIBLE_KEY, 'true')) !== 'false';
  let filter = readStored(FILTER_KEY, 'all');
  if (filter !== 'all' && !KINDS.includes(filter)) filter = 'all';
  let active = false; // utilisateur connecté, application affichée
  let layerItems = []; // zone visible
  let layerTimer = null;
  let layerRequest = 0;
  let listItems = null; // liste complète (null : pas encore chargée)
  let hidden = new Set(); // bivouacs dessinés par la randonnée ouverte
  let interceptor = null; // (place) => true si l'éditeur a pris le toucher
  let current = null; // fiche ouverte : { kind, data }
  let placing = null; // { kind, id? } : choix d'une position en cours (création ou déplacement)
  let truncatedShown = false;
  let placedAt = 0; // heure du dernier toucher pris pour placer (l'éditeur ne doit pas l'utiliser)

  // Photos de la fiche ouverte (lot 9).
  const photos = setupPhotos({ t, onUnauthorized, errorKey: (code) => errorKey(code) });

  // ---- Entrée du menu hamburger (décision de Gregory, 15/12/2026) -----------------------------

  const toggle = $('places-layer-toggle');
  toggle.addEventListener('click', () => setVisible(!visible));

  function renderToggle() {
    toggle.setAttribute('aria-pressed', String(visible));
    $('places-layer-label').textContent = t(visible ? 'places.layer.hide' : 'places.layer.show');
  }

  function setVisible(on) {
    visible = on;
    store(VISIBLE_KEY, String(on));
    renderToggle();
    renderLayer();
    if (on) loadLayer();
  }

  // ---- Couche de la carte -------------------------------------------------------------------

  function bboxParam() {
    const b = map.getBounds();
    const clamp = (v, max) => Math.max(-max, Math.min(max, v));
    return [clamp(b.getWest(), 180), clamp(b.getSouth(), 90), clamp(b.getEast(), 180), clamp(b.getNorth(), 90)].map((v) => v.toFixed(5)).join(',');
  }

  function scheduleLayer() {
    clearTimeout(layerTimer);
    if (!active || !visible) return;
    layerTimer = setTimeout(loadLayer, LAYER_DELAY_MS);
  }

  async function loadLayer() {
    if (!active || !visible) return;
    const bbox = bboxParam();
    const request = (layerRequest += 1);
    const [bivs, pois] = await Promise.all([api('GET', `/bivouacs?bbox=${bbox}`), api('GET', `/pois?bbox=${bbox}`)]);
    if (request !== layerRequest || !active) return; // une demande plus récente est partie
    if (bivs.status === 401 || pois.status === 401) return onUnauthorized();
    if (!bivs.ok || !pois.ok) return; // couche d'aide : sans elle, le reste continue
    layerItems = [...bivs.data.bivouacs, ...pois.data.pois];
    const truncated = bivs.data.truncated || pois.data.truncated;
    if (truncated && !truncatedShown) onMessage('places.truncated');
    truncatedShown = truncated;
    renderLayer();
  }

  function placeName(item) {
    return item.name || t(`places.unnamed.${item.kind}`);
  }

  function renderLayer() {
    layer.clearLayers();
    if (!active || !visible) return;
    const grouped = [];
    const size = isCoarsePointer() ? [34, 34] : [28, 28];
    // Fiche ouverte d'un contenu absent de la couche (celui d'un autre, ouvert par l'administrateur,
    // lot 11) : son marqueur est ajouté.
    const items = current && !layerItems.some((i) => i.id === current.data.id)
      ? [...layerItems, { ...current.data }]
      : layerItems;
    for (const item of items) {
      if (item.kind === 'bivouac' && hidden.has(item.id)) continue;
      const selected = current?.data.id === item.id;
      const icon = L.divIcon({
        className: `place-marker place-marker--${item.kind}${selected ? ' is-selected' : ''}`,
        html: kindIcon(item.kind, 18),
        iconSize: size,
      });
      // Fiche ouverte : son marqueur se glisse aussi (en plus du bouton « déplacer », choix de Gregory, 15/12/2026).
      const marker = L.marker([item.lat, item.lon], {
        icon, title: placeName(item), bubblingMouseEvents: false, zIndexOffset: selected ? 500 : 0,
        draggable: selected && !placing,
      });
      if (selected) {
        marker.on('dragend', () => {
          if (current?.data.id !== item.id) return;
          const point = toPoint(marker.getLatLng());
          savePlace({ lat: point.lat, lon: point.lon }, { moved: true });
        });
      }
      marker.on('click', (e) => {
        L.DomEvent.stop(e);
        if (placing) return;
        if (interceptor?.(item)) return;
        openPlace(item.kind, item.id, { center: false });
      });
      if (selected) marker.addTo(single);
      else grouped.push(marker);
    }
    if (clustered.addLayers) clustered.addLayers(grouped);
    else grouped.forEach((m) => m.addTo(clustered));
  }

  map.on('moveend', scheduleLayer);

  // ---- Liste « Mes bivouacs » ---------------------------------------------------------------

  const number = (value, digits = 0) => value.toLocaleString(getLanguage(), { maximumFractionDigits: digits });
  const meters = (value) => t('hikes.meters', { value: number(Math.round(value)) });

  async function loadList() {
    const [bivs, pois] = await Promise.all([api('GET', '/bivouacs'), api('GET', '/pois')]);
    if (bivs.status === 401 || pois.status === 401) return onUnauthorized();
    if (!bivs.ok || !pois.ok) {
      onMessage(errorKey(bivs.ok ? pois.code : bivs.code), 'error');
      return undefined;
    }
    listItems = [...bivs.data.bivouacs, ...pois.data.pois].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    renderList();
    return undefined;
  }

  function renderList() {
    const list = $('places-list');
    list.replaceChildren();
    $('places-filter').value = filter;
    const status = $('places-status');
    const items = (listItems ?? []).filter((item) => filter === 'all' || item.kind === filter);
    status.textContent = !listItems ? t('app.loading') : items.length ? '' : t(listItems.length ? 'places.emptyFilter' : 'places.empty');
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
      icon.innerHTML = kindIcon(item.kind, 16);
      icon.title = t(`places.kind.${item.kind}`);
      const body = document.createElement('span');
      body.className = 'place-card__body';
      const name = document.createElement('span');
      name.className = 'place-card__title';
      name.textContent = placeName(item);
      const meta = document.createElement('span');
      meta.className = 'place-card__meta';
      const parts = [];
      if (item.elevation !== null && item.elevation !== undefined) parts.push(meters(item.elevation));
      if (item.kind === 'bivouac') {
        const n = item.hikes?.length ?? 0;
        parts.push(n ? t(n === 1 ? 'places.usedBy.one' : 'places.usedBy.many', { n }) : t('places.usedBy.none'));
      }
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
    renderList();
  });

  // ---- Création : « + », type, toucher la carte ---------------------------------------------

  const kindsBox = $('place-kinds');
  for (const kind of KINDS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `icon-button place-kind place-marker--${kind}`;
    button.dataset.kind = kind;
    button.innerHTML = kindIcon(kind, 20);
    button.addEventListener('click', () => {
      kindsBox.hidden = true;
      startPlacing({ kind });
    });
    kindsBox.append(button);
  }

  function relabelKinds() {
    for (const button of kindsBox.querySelectorAll('button')) {
      const label = t(`places.new.${button.dataset.kind}`);
      button.title = label;
      button.setAttribute('aria-label', label);
    }
  }

  $('place-new').addEventListener('click', () => {
    if (placing) stopPlacing();
    kindsBox.hidden = !kindsBox.hidden;
    $('place-new').setAttribute('aria-expanded', String(!kindsBox.hidden));
  });

  // Choix d'une position sur la carte : nouveau bivouac / POI, ou déplacement (id).
  function startPlacing(target) {
    placing = target;
    $('place-hint-text').textContent = t(target.id ? 'places.moveHint' : `places.placeHint.${target.kind}`);
    $('place-hint').hidden = false;
    map.getContainer().classList.add('is-placing');
    onPlacing?.(true);
    renderLayer();
  }

  function stopPlacing() {
    placing = null;
    $('place-hint').hidden = true;
    map.getContainer().classList.remove('is-placing');
    onPlacing?.(false);
    renderLayer();
  }

  $('place-hint-close').addEventListener('click', () => stopPlacing());

  map.on('click', async (e) => {
    if (!placing) return;
    const target = placing;
    placedAt = Date.now();
    stopPlacing();
    const point = toPoint(e.latlng);
    if (target.id) return savePlace({ lat: point.lat, lon: point.lon }, { moved: true });
    const body = target.kind === 'bivouac' ? point : { type: target.kind, ...point };
    const res = await api('POST', `/${pathOf(target.kind)}`, body);
    if (res.status === 401) return onUnauthorized();
    if (!res.ok) return onMessage(errorKey(res.code), 'error');
    const data = res.data.bivouac ?? res.data.poi;
    showForm(target.kind, data);
    onShowPanel?.();
    refresh();
    return undefined;
  });

  // ---- Fiche --------------------------------------------------------------------------------

  const form = $('place-form');

  function errorKey(code) {
    const key = `error.${code}`;
    return t(key) === key ? 'error.UNKNOWN' : key;
  }

  function showError(key) {
    const box = form.querySelector('[data-role="error"]');
    box.dataset.key = key;
    box.textContent = t(key);
    box.hidden = false;
  }

  function clearError() {
    const box = form.querySelector('[data-role="error"]');
    box.hidden = true;
    delete box.dataset.key;
  }

  async function openPlace(kind, id, { center }) {
    const res = await api('GET', `/${pathOf(kind)}/${encodeURIComponent(id)}`);
    if (res.status === 401) return onUnauthorized();
    if (!res.ok) {
      onMessage(errorKey(res.code), 'error');
      refresh();
      return undefined;
    }
    const data = res.data.bivouac ?? res.data.poi;
    showForm(kind, data);
    onShowPanel?.();
    if (center) mapView.centerOn([data.lat, data.lon], Math.max(map.getZoom(), PLACE_ZOOM));
    return undefined;
  }

  function showForm(kind, data) {
    current = { kind, data };
    kindsBox.hidden = true;
    $('places-list-view').hidden = true;
    form.hidden = false;
    clearError();
    const isBivouac = kind === 'bivouac';
    $('place-form-icon').className = `place-card__icon place-marker--${data.kind}`;
    $('place-form-icon').innerHTML = kindIcon(data.kind, 18);
    $('place-form-title').textContent = t(`places.kind.${data.kind}`);
    for (const el of form.querySelectorAll('[data-for="bivouac"]')) el.hidden = !isBivouac;
    for (const el of form.querySelectorAll('[data-for="poi"]')) el.hidden = isBivouac;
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
    photos.show(kind, data);
    renderLayer();
  }

  function renderFormInfo() {
    if (!current) return;
    const { data } = current;
    // Altitude : calculée par BRouter, corrigeable à la main ; un déplacement la recalcule.
    form.elevation.value = data.elevation ?? '';
    const hikes = $('place-hikes');
    hikes.replaceChildren();
    const usedBy = data.hikes ?? [];
    $('place-hikes-title').textContent = usedBy.length ? t('places.hikes') : t('places.usedBy.none');
    for (const h of usedBy) {
      const li = document.createElement('li');
      li.textContent = h.title;
      hikes.append(li);
    }
  }

  function closeForm() {
    current = null;
    photos.clear();
    form.hidden = true;
    $('places-list-view').hidden = false;
    if (placing?.id) stopPlacing();
    renderLayer();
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
    const shown = current.data.elevation ?? null;
    const typed = elevation === '' ? null : Number(elevation);
    if (typed !== null && !Number.isFinite(typed)) return { error: 'error.INVALID_ELEVATION' };
    if (typed !== shown) body.elevation = typed;
    return body;
  }

  // Enregistre la fiche (ou seulement la position, moved). Un POI qui change de type reste un POI.
  async function savePlace(body, { moved = false } = {}) {
    if (!current) return;
    const { kind, data } = current;
    const res = await api('PATCH', `/${pathOf(kind)}/${encodeURIComponent(data.id)}`, body);
    if (res.status === 401) return onUnauthorized();
    if (!res.ok) {
      if (moved) renderLayer(); // le marqueur glissé revient à sa place
      return showError(errorKey(res.code));
    }
    const next = res.data.bivouac ?? res.data.poi;
    if (current?.data.id === data.id) {
      current = { kind, data: next };
      if (moved) renderFormInfo();
      else closeForm();
    }
    if (kind === 'bivouac') {
      if (moved) onBivouacChanged?.({ type: 'moved', id: next.id, lat: next.lat, lon: next.lon });
      else onBivouacChanged?.({ type: 'renamed', id: next.id, name: next.name });
    }
    refresh();
    return undefined;
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!current) return;
    clearError();
    const body = readForm();
    if (body.error) return showError(body.error);
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    return savePlace(body).finally(() => {
      button.disabled = false;
    });
  });

  $('place-back').addEventListener('click', () => closeForm());
  $('place-move').addEventListener('click', () => {
    if (current) startPlacing({ kind: current.kind, id: current.data.id });
  });

  // Suppression : confirmation qui nomme les randonnées qui utilisent le bivouac.
  const deleteDialog = $('place-delete-dialog');
  $('place-delete').addEventListener('click', () => {
    if (!current) return;
    const { data, kind } = current;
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
    deleteDialog.querySelector('[data-role="error"]').hidden = true;
    deleteDialog.showModal();
  });
  deleteDialog.querySelector('[data-action="cancel"]').addEventListener('click', () => deleteDialog.close());
  deleteDialog.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!current) return deleteDialog.close();
    const { kind, data } = current;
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
    if (kind === 'bivouac') onBivouacChanged?.({ type: 'deleted', id: data.id });
    refresh();
    return undefined;
  });

  // ---- Interface publique -------------------------------------------------------------------

  // Recharge la couche, et la liste si elle a déjà été affichée.
  function refresh() {
    loadLayer();
    if (listItems) loadList();
  }

  function relocalize() {
    renderToggle();
    relabelKinds();
    translatePage(form);
    if (listItems) renderList();
    renderFormInfo();
    photos.relocalize();
    renderLayer();
    if (placing) $('place-hint-text').textContent = t(placing.id ? 'places.moveHint' : `places.placeHint.${placing.kind}`);
  }

  renderToggle();
  relabelKinds();

  return {
    // Application affichée (connecté) ou quittée.
    start() {
      active = true;
      loadLayer();
    },
    reset() {
      active = false;
      clearTimeout(layerTimer);
      layerItems = [];
      listItems = null;
      hidden = new Set();
      current = null;
      photos.clear();
      if (placing) stopPlacing();
      form.hidden = true;
      kindsBox.hidden = true;
      $('places-list-view').hidden = false;
      layer.clearLayers();
    },
    // Vue « Mes bivouacs » montrée dans le panneau : liste chargée (ou rechargée).
    showList() {
      if (!current) {
        form.hidden = true;
        $('places-list-view').hidden = false;
      }
      renderList();
      loadList();
    },
    refresh,
    relocalize,
    // Lot 11 : fiche d'un bivouac ou d'un POI (celui d'un autre, depuis l'administration), carte centrée.
    open(kind, id) {
      return openPlace(kind, id, { center: true });
    },
    // Bivouacs dessinés par la randonnée ouverte (points de sa trace) : pas en double dans la couche.
    setHidden(ids) {
      const next = new Set(ids);
      if (next.size === hidden.size && [...next].every((id) => hidden.has(id))) return;
      hidden = next;
      renderLayer();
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
