// Randonnée ouverte et construction de la trace (lot 5).
//
// - Affichage de la trace : un trait par segment, d'aspect différent selon son état (calculé,
//   ligne droite choisie, en attente de calcul, aucun chemin trouvé).
// - A-26 : la trace ne se modifie qu'en mode « édition », activé par un bouton (tous appareils).
// - Édition avec le plugin Leaflet.Editable (décision de Gregory, 14/12/2026) : il fournit les
//   poignées déplaçables des points de passage (plus grandes au doigt), posées sur une ligne
//   « de contrôle » invisible qui relie les points. Le reste (ajout au clic, insertion sur la trace,
//   menus, modes, calcul) est du code Traceo autour du modèle public/js/track-model.js.
// - A-11 ajouter (toucher la carte), A-15 déplacer (glisser une poignée), A-16 insérer (tirer sur
//   la trace à la souris, ou la toucher puis « insérer »), A-17 supprimer et A-14 changer le mode
//   (toucher le point ou le segment : petit menu, A-23), A-19 inverser, A-20 boucler,
//   A-18 annuler / rétablir pendant la session, A-24 réticule au centre, affiché sur demande.
// - Routage : POST /api/route ; aucun chemin → segment en ligne droite signalé (A-21) ; BRouter
//   muet → lignes droites en attente, bouton « recalculer » (T-09).
// - A-72 : sauvegarde automatique (PUT /api/hikes/:id/track), le dernier enregistrement gagne.
// - Lot 7 (étapes, A-40 à A-45, décisions de Gregory du 15/12/2026) : une coupure d'étape est un
//   point de passage qui porte un arrêt (bivouac ou fin d'étape sans bivouac), choisi dans le menu
//   du point. Couche « mes bivouacs » de la zone visible (affichée par défaut, choix mémorisé) :
//   toucher un bivouac l'ajoute à la fin de la trace. Déplacer un bivouac le déplace pour toutes les
//   randonnées qui l'utilisent ; un bivouac d'autrui ne se déplace pas (sauf pour l'admin).
//   Un bivouac créé ici a une clé temporaire jusqu'à l'enregistrement qui le crée (keyMap).

import { api } from './api.js';
import * as Track from './track-model.js';
import { createProfile } from './profile.js';
import { createStagesPanel } from './stages-panel.js';
import { buildProfile } from './track-stats.js';
import { stagesWithStats } from './stages.js';

const L = window.L;
const $ = (id) => document.getElementById(id);

const SAVE_DELAY_MS = 800;
const SAVE_RETRY_MS = 5000;
const MAX_PARALLEL_ROUTES = 3;
const MODE_KEY = 'traceo.defaultSegmentMode';
// Profil affiché ou caché (lot 6) : choix mémorisé dans le navigateur, affiché par défaut.
const PROFILE_KEY = 'traceo.profileVisible';
// Couche « mes bivouacs » affichée ou cachée en édition (lot 7) : mémorisé, affichée par défaut.
const BIVOUAC_LAYER_KEY = 'traceo.bivouacLayerVisible';
const BIVOUAC_LAYER_DELAY_MS = 300;
// Distance (pixels) au-delà de laquelle un appui sur la trace devient un glisser (insertion).
const DRAG_THRESHOLD_PX = 6;

const ICONS = {
  trash: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  insert: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  routed: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M4 20c5 0 2-7 8-7s3-7 8-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="4" cy="20" r="1.8" fill="currentColor"/><circle cx="20" cy="6" r="1.8" fill="currentColor"/></svg>',
  free: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M5 19 19 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="3 3"/><circle cx="4" cy="20" r="1.8" fill="currentColor"/><circle cx="20" cy="4" r="1.8" fill="currentColor"/></svg>',
  bivouac: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M2 20h20M12 4 3 20M12 4l9 16M12 13l-3 7M12 13l3 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  end: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6 21V4M6 4h11l-2.5 4L17 12H6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  plain: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>',
  recompute: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

function readProfileVisible() {
  try {
    return localStorage.getItem(PROFILE_KEY) !== 'false';
  } catch {
    return true;
  }
}

function readBivouacLayerVisible() {
  try {
    return localStorage.getItem(BIVOUAC_LAYER_KEY) !== 'false';
  } catch {
    return true;
  }
}

function readDefaultMode() {
  try {
    const value = localStorage.getItem(MODE_KEY);
    return Track.MODES.includes(value) ? value : 'routed';
  } catch {
    return 'routed';
  }
}

const isCoarsePointer = () => window.matchMedia('(pointer: coarse)').matches;
const toLatLngs = (coords) => coords.map(([lon, lat]) => [lat, lon]);
const toPoint = (latlng) => {
  const { lat, lng } = L.latLng(latlng).wrap();
  return { lat: Number(lat.toFixed(6)), lon: Number(lng.toFixed(6)) };
};

// mapView : carte (map.js). onSaved(hike) : la randonnée enregistrée (pour la liste).
// onClose() : retour à la liste. onUnauthorized() : jeton refusé. onMessage(key, kind) : message.
// onClearMessage(key) : retire le message du bandeau s'il est encore affiché.
// onAwaitMapPoint() : une nouvelle étape attend son premier point sur la carte.
// getLanguage() : langue active (format des nombres du profil).
export function setupTrackEditor({ mapView, t, getLanguage, onSaved, onClose, onUnauthorized, onMessage, onClearMessage, onFocusStage, onAwaitMapPoint }) {
  const { map } = mapView;
  // Plugin d'édition, sur la carte existante (équivalent de l'option « editable: true »).
  // Pas de « marqueurs du milieu » : l'insertion se fait sur la trace routée, pas sur la ligne de
  // contrôle (qui relie les points en ligne droite).
  const tools = new L.Editable(map, { skipMiddleMarkers: true });
  map.editTools = tools;
  tools.createVertexIcon = () => L.divIcon({
    className: 'track-vertex',
    iconSize: isCoarsePointer() ? [30, 30] : [16, 16],
  });

  const trackLayer = L.featureGroup().addTo(map);
  const endsLayer = L.layerGroup().addTo(map);
  // Lot 7 : couche « mes bivouacs » (édition) et étape mise en évidence.
  const bivouacLayer = L.layerGroup().addTo(map);
  const stageLayer = L.layerGroup().addTo(map);
  // Ligne de contrôle : invisible, elle porte les poignées de Leaflet.Editable.
  let control = null;
  let menu = null;
  let menuWasOpen = false;

  let hike = null; // { id, title }
  let history = null;
  let editing = false;
  let pendingStage = null; // { name, note } : nouvelle étape qui attend son premier point
  let defaultMode = readDefaultMode();
  // Lot 6 : profil altimétrique et chiffres dans la barre (A-30 à A-34).
  const profile = createProfile({
    map,
    t,
    getLanguage,
    elements: { stats: $('track-profile-stats'), chart: $('track-profile-chart'), empty: $('track-profile-empty') },
  });
  let profileVisible = readProfileVisible();
  // Lot 7 : étapes et bivouacs.
  let bivouacLayerVisible = readBivouacLayerVisible();
  let bivouacLayerTimer = null;
  let bivouacLayerRequest = 0;
  let layerBivouacs = []; // bivouacs de la zone visible (GET /api/bivouacs)
  const keyMap = new Map(); // clé temporaire (ou id supprimé puis recréé) → id du bivouac
  const bivouacInfo = new Map(); // id → { name, canMove, otherHikes }
  let tempCounter = 0;
  let stageList = [];
  const stagesPanel = createStagesPanel({
    t,
    getLanguage,
    onSelect: (index) => highlightStage(index),
    onEdit: (index, values) => editStage(index, values),
    onCreate: (meta) => startNewStage(meta),
  });
  // A-24 : réticule au centre, affiché sur demande, sur tous les appareils (décision de Gregory,
  // 14/12/2026) ; masqué à chaque ouverture d'une randonnée.
  let crosshair = false;

  // Calcul des segments routés.
  const routeCache = new Map(); // clé → { coordinates } | { notFound: true }
  const inFlight = new Set();
  let routingDown = false;

  // Sauvegarde.
  let saveTimer = null;
  let saving = null; // promesse en cours
  let dirty = false;
  let saveState = 'saved'; // saved | saving | failed
  let outageShown = false; // message de coupure affiché, à retirer quand l'enregistrement repasse

  const current = () => history.current;

  // ---- Bivouacs (lot 7) ---------------------------------------------------------------------

  // Identifiant connu d'une clé de bivouac (clé temporaire remplacée après l'enregistrement).
  function resolve(key) {
    let k = key;
    for (let i = 0; i < 10 && keyMap.has(k); i += 1) k = keyMap.get(k);
    return k;
  }
  const newKey = () => `new:${Date.now().toString(36)}${(tempCounter += 1)}`;
  const info = (key) => bivouacInfo.get(resolve(key)) ?? { name: '', canMove: true, otherHikes: 0 };

  function storeBivouacs(list) {
    for (const b of list ?? []) bivouacInfo.set(b.id, { name: b.name, canMove: b.canMove, otherHikes: b.otherHikes });
  }

  // ---- Rendu --------------------------------------------------------------------------------

  function segmentClass(seg) {
    if (seg.mode === Track.GAP) return 'track-seg track-seg--gap';
    if (seg.status === 'not_found') return 'track-seg track-seg--not-found';
    if (seg.status === 'pending') return 'track-seg track-seg--pending';
    return seg.mode === 'free' ? 'track-seg track-seg--free' : 'track-seg';
  }

  function renderTrack() {
    trackLayer.clearLayers();
    endsLayer.clearLayers();
    const { waypoints, segments } = current();
    segments.forEach((seg, index) => {
      // Saut entre deux étapes : pointillé en mode édition seulement (décision de Gregory, 15/12/2026).
      if (seg.mode === Track.GAP && !editing) return;
      const latlngs = toLatLngs(seg.coordinates);
      L.polyline(latlngs, { className: segmentClass(seg), interactive: false }).addTo(trackLayer);
      // Trait large et transparent pour toucher la trace facilement (A-24), en mode édition.
      if (editing) {
        const hit = L.polyline(latlngs, { className: 'track-hit', weight: isCoarsePointer() ? 28 : 16, opacity: 0, bubblingMouseEvents: false });
        // Un saut n'a pas de chemin : pas d'insertion de point en tirant dessus.
        if (seg.mode !== Track.GAP) hit.on('mousedown', (e) => onSegmentPress(e, index));
        hit.on('click', (e) => onSegmentClick(e, index));
        hit.addTo(trackLayer);
      }
    });
    if (!editing && waypoints.length) {
      // Hors édition : le départ, l'arrivée et les arrêts (bivouacs, fins d'étape, lot 7).
      const start = waypoints[0];
      const end = waypoints[waypoints.length - 1];
      L.circleMarker([start.lat, start.lon], { radius: 7, className: 'track-end track-end--start', interactive: false }).addTo(endsLayer);
      if (waypoints.length > 1) L.circleMarker([end.lat, end.lon], { radius: 7, className: 'track-end track-end--finish', interactive: false }).addTo(endsLayer);
      // Départ d'une étape après un saut : marqué comme le départ de la randonnée.
      segments.forEach((seg, i) => {
        const w = waypoints[i + 1];
        if (seg.mode === Track.GAP && w && !w.stop) L.circleMarker([w.lat, w.lon], { radius: 7, className: 'track-end track-end--start', interactive: false }).addTo(endsLayer);
      });
      waypoints.forEach((w) => {
        if (!w.stop) return;
        const icon = L.divIcon({ className: `track-stop track-stop--${w.stop}`, html: ICONS[w.stop], iconSize: [28, 28] });
        const title = w.stop === 'bivouac' ? info(w.bivouac).name || t('track.bivouacs.unnamed') : t('stages.end.end');
        L.marker([w.lat, w.lon], { icon, interactive: false, title, keyboard: false }).addTo(endsLayer);
      });
    }
    renderControl();
    renderToolbar();
    // Profil recalculé à chaque modification ; en édition, la trace sert à insérer des points
    // (lot 5), pas à survoler le profil.
    profile.setInteractive(!editing);
    profile.update(segments);
    renderStages();
    renderBivouacLayer();
  }

  // ---- Étapes (lot 7) -----------------------------------------------------------------------

  function renderStages() {
    const track = current();
    const prof = buildProfile(track.segments);
    stageList = stagesWithStats(track, prof).map((stage) => ({
      ...stage,
      bivouacName: stage.stop === 'bivouac' ? info(stage.bivouac).name : '',
      canRenameBivouac: stage.stop === 'bivouac' && info(stage.bivouac).canMove,
      points: prof.points,
    }));
    $('stages-hike').textContent = hike?.title ?? '';
    stagesPanel.update(stageList);
    // Coupures sur le profil, et l'étape choisie mise en évidence.
    const cuts = stageList.slice(0, -1).map((s) => prof.points[s.to]?.distance / 1000).filter(Number.isFinite);
    const sel = stageList[stagesPanel.selected];
    profile.setStages(cuts, sel ? { from: prof.points[sel.from]?.distance / 1000, to: prof.points[sel.to]?.distance / 1000 } : null);
    drawStageHighlight(sel);
  }

  function drawStageHighlight(stage) {
    stageLayer.clearLayers();
    if (!stage || stage.to <= stage.from) return null;
    const latlngs = stage.points.slice(stage.from, stage.to + 1).map((p) => [p.lat, p.lon]);
    return L.polyline(latlngs, { className: 'track-stage-highlight', interactive: false }).addTo(stageLayer);
  }

  // A-44 : l'étape choisie est mise en évidence sur la carte et le profil, et la carte la montre.
  function highlightStage(index) {
    const stage = index === null ? null : stageList[index];
    renderStages();
    const line = drawStageHighlight(stage);
    if (line) {
      const bar = $('track-toolbar').offsetHeight;
      map.fitBounds(line.getBounds(), { paddingTopLeft: [40, 40], paddingBottomRight: [40, 40 + bar], maxZoom: 15 });
    }
    onFocusStage?.(index);
  }

  // Nouvelle étape (demande de Gregory, 15/12/2026) : nom et note choisis d'abord ; le prochain point
  // ajouté à la fin (toucher la carte, réticule, un de mes bivouacs) est le DÉPART de l'étape, sans
  // chemin depuis la précédente (saut : la trace n'est pas continue). Le point qui termine la trace
  // devient une fin d'étape sans bivouac s'il n'a pas déjà un arrêt.
  function startNewStage(meta) {
    if (!hike || current().waypoints.length < 2) return;
    if (!editing) setEditing(true);
    pendingStage = meta;
    onMessage('stages.new.pending');
    onAwaitMapPoint?.();
  }

  function cancelNewStage() {
    if (!pendingStage) return;
    pendingStage = null;
    onClearMessage?.('stages.new.pending');
  }

  // Ajoute un point à la fin, en ouvrant la nouvelle étape s'il y en a une en attente.
  function appendPoint(point) {
    if (!pendingStage) return commit(Track.addPoint(current(), point, defaultMode));
    const meta = pendingStage;
    cancelNewStage();
    return commit(Track.addPointNewStage(current(), point, meta));
  }

  // A-43 : nom et note de l'étape (annulables) ; nom du bivouac enregistré à part (PATCH), car un
  // bivouac est partagé entre randonnées (décision de Gregory, 15/12/2026 : deux noms séparés).
  async function editStage(index, values) {
    const stage = stageList[index];
    if (!stage) return { ok: true };
    const meta = { name: values.name, note: values.note };
    if (meta.name !== stage.name || meta.note !== stage.note) commit(Track.setStageMeta(current(), index, meta));
    if (values.bivouacName === undefined || values.bivouacName === stage.bivouacName) return { ok: true };
    // Un bivouac pas encore créé l'est par l'enregistrement de la trace.
    if (!bivouacInfo.has(resolve(stage.bivouac))) {
      dirty = true;
      await save();
    }
    const id = resolve(stage.bivouac);
    const res = await api('PATCH', `/bivouacs/${encodeURIComponent(id)}`, { name: values.bivouacName });
    if (res.status === 401) {
      onUnauthorized();
      return { ok: false };
    }
    if (!res.ok) return { ok: false, code: res.code };
    const previous = bivouacInfo.get(id) ?? { canMove: true, otherHikes: 0 };
    bivouacInfo.set(id, { ...previous, name: res.data.bivouac.name });
    renderTrack();
    return { ok: true };
  }

  // ---- Couche « mes bivouacs » (lot 7) ------------------------------------------------------

  function scheduleBivouacLayer() {
    clearTimeout(bivouacLayerTimer);
    if (!editing || !bivouacLayerVisible || !hike) return;
    bivouacLayerTimer = setTimeout(loadBivouacLayer, BIVOUAC_LAYER_DELAY_MS);
  }

  async function loadBivouacLayer() {
    if (!editing || !bivouacLayerVisible || !hike) return;
    const b = map.getBounds();
    const clamp = (v, max) => Math.max(-max, Math.min(max, v));
    const bbox = [clamp(b.getWest(), 180), clamp(b.getSouth(), 90), clamp(b.getEast(), 180), clamp(b.getNorth(), 90)].map((v) => v.toFixed(5)).join(',');
    const request = (bivouacLayerRequest += 1);
    const res = await api('GET', `/bivouacs?bbox=${bbox}`);
    if (request !== bivouacLayerRequest) return; // une demande plus récente est partie
    if (res.status === 401) return onUnauthorized();
    if (!res.ok) return undefined; // couche d'aide : sans elle, l'édition continue
    layerBivouacs = res.data.bivouacs;
    if (res.data.truncated) onMessage('track.bivouacs.truncated');
    renderBivouacLayer();
    return undefined;
  }

  function renderBivouacLayer() {
    bivouacLayer.clearLayers();
    if (!editing || !bivouacLayerVisible || !history) return;
    // Un bivouac déjà dans la trace s'affiche comme point de la trace, pas dans la couche.
    const used = new Set(Track.bivouacKeys(current()).map(resolve));
    for (const b of layerBivouacs) {
      if (used.has(b.id)) continue;
      const name = b.name || t('track.bivouacs.unnamed');
      const icon = L.divIcon({ className: 'bivouac-marker', html: ICONS.bivouac, iconSize: isCoarsePointer() ? [36, 36] : [28, 28] });
      const marker = L.marker([b.lat, b.lon], { icon, title: `${name} – ${t('track.bivouacs.add')}`, bubblingMouseEvents: false });
      // Décision de Gregory (15/12/2026) : toucher un de mes bivouacs l'ajoute directement à la fin.
      marker.on('click', (e) => {
        L.DomEvent.stop(e);
        if (!bivouacInfo.has(b.id)) bivouacInfo.set(b.id, { name: b.name, canMove: true, otherHikes: 0 });
        appendPoint({ lat: b.lat, lon: b.lon, stop: 'bivouac', bivouac: b.id });
      });
      marker.addTo(bivouacLayer);
    }
  }

  map.on('moveend', scheduleBivouacLayer);

  function renderControl() {
    if (!editing) {
      if (control) {
        control.disableEdit();
        control.remove();
        control = null;
      }
      return;
    }
    const latlngs = current().waypoints.map((w) => [w.lat, w.lon]);
    if (!control) {
      control = L.polyline(latlngs, { opacity: 0, weight: 0, interactive: false }).addTo(map);
      control.enableEdit(map);
    } else {
      control.setLatLngs(latlngs);
      control.editor.reset();
    }
    // Départ, arrivée et arrêts (lot 7) reconnaissables parmi les poignées. Leaflet.Editable ne
    // crée que les poignées visibles, puis les autres au fil des déplacements (editable:vertex:new).
    control.getLatLngs().forEach((ll) => {
      if (ll.__vertex) styleVertex(ll.__vertex);
    });
  }

  // Un bivouac que l'utilisateur ne peut pas déplacer (celui d'un autre, sauf pour l'admin) est
  // verrouillé (décisions de Gregory, 15/12/2026).
  function styleVertex(v) {
    if (!history || !v._icon) return;
    const { waypoints } = current();
    const i = v.getIndex();
    const w = waypoints[i] ?? {};
    const last = waypoints.length - 1;
    v._icon.classList.toggle('track-vertex--start', i === 0 && !w.stop);
    v._icon.classList.toggle('track-vertex--finish', i === last && i > 0 && !w.stop);
    v._icon.classList.toggle('track-vertex--bivouac', w.stop === 'bivouac');
    v._icon.classList.toggle('track-vertex--end', w.stop === 'end');
    const locked = w.stop === 'bivouac' && !info(w.bivouac).canMove;
    v._icon.classList.toggle('track-vertex--locked', locked);
    if (locked) v.dragging?.disable();
  }

  map.on('editable:vertex:new', (e) => {
    if (e.layer !== control) return;
    // L'icône n'existe qu'une fois la poignée posée sur la carte.
    if (e.vertex._icon) styleVertex(e.vertex);
    else e.vertex.once('add', () => styleVertex(e.vertex));
  });

  function setButton(id, { hidden, disabled, label }) {
    const button = $(id);
    if (hidden !== undefined) button.hidden = hidden;
    if (disabled !== undefined) button.disabled = disabled;
    if (label) {
      button.setAttribute('aria-label', label);
      button.title = label;
    }
  }

  function renderToolbar() {
    $('track-title').textContent = hike?.title ?? '';
    $('track-toolbar').classList.toggle('is-editing', editing);
    $('track-toolbar').classList.toggle('has-profile', profileVisible);
    $('track-profile').hidden = !profileVisible;
    $('track-profile-toggle').setAttribute('aria-pressed', String(profileVisible));
    setButton('track-profile-toggle', { label: t(profileVisible ? 'profile.hide' : 'profile.show') });
    const edit = $('track-edit');
    edit.setAttribute('aria-pressed', String(editing));
    setButton('track-edit', { label: t(editing ? 'track.edit.stop' : 'track.edit.start') });
    $('track-edit-tools').hidden = !editing;
    $('track-crosshair').hidden = !(editing && crosshair);
    const toggle = $('track-crosshair-toggle');
    toggle.setAttribute('aria-pressed', String(crosshair));
    setButton('track-crosshair-toggle', { label: t(crosshair ? 'track.crosshair.hide' : 'track.crosshair.show') });
    if (!history) return;
    const track = current();
    setButton('track-undo', { disabled: !history.canUndo() });
    setButton('track-redo', { disabled: !history.canRedo() });
    setButton('track-reverse', { disabled: track.waypoints.length < 2 });
    setButton('track-loop', { disabled: !Track.canLoop(track) });
    setButton('track-add-center', { hidden: !crosshair });
    $('track-bivouacs-toggle').setAttribute('aria-pressed', String(bivouacLayerVisible));
    setButton('track-bivouacs-toggle', { label: t(bivouacLayerVisible ? 'track.bivouacs.hide' : 'track.bivouacs.show') });
    const stuck = Track.pendingSegments(track).some((p) => !inFlight.has(p.key));
    setButton('track-recompute', { hidden: !(routingDown && stuck) });
    const mode = $('track-mode');
    mode.innerHTML = ICONS[defaultMode];
    setButton('track-mode', { label: t(defaultMode === 'routed' ? 'track.mode.default.routed' : 'track.mode.default.free') });
    renderSaveState();
  }

  // Enregistré : rien. En attente (y compris entre deux essais après un échec) : une icône.
  // Les erreurs vont dans le bandeau du haut (onMessage), comme les autres (Gregory, 14/12/2026).
  function renderSaveState() {
    $('track-save').hidden = saveState === 'saved';
  }

  // ---- Modifications ------------------------------------------------------------------------

  // Action de l'utilisateur : nouvelle étape d'annulation, calcul, sauvegarde.
  function commit(next) {
    if (next === current()) return;
    closeMenu();
    history.push(next);
    afterChange();
  }

  function afterChange() {
    renderTrack();
    processRoutes();
    scheduleSave();
  }

  // ---- Calcul des segments (A-12, A-21, T-09) -----------------------------------------------

  function processRoutes() {
    let track = current();
    // Résultats déjà connus (après annuler / rétablir) : appliqués sans nouvel appel.
    for (const p of Track.pendingSegments(track)) {
      if (routeCache.has(p.key)) track = Track.applyRoute(track, p.key, routeCache.get(p.key));
    }
    if (track !== current()) {
      history.replace(track);
      renderTrack();
    }
    if (routingDown) return renderToolbar();
    for (const p of Track.pendingSegments(track)) {
      if (inFlight.size >= MAX_PARALLEL_ROUTES) break;
      if (!inFlight.has(p.key)) requestRoute(p);
    }
    return undefined;
  }

  async function requestRoute({ key, from, to }) {
    inFlight.add(key);
    const hikeId = hike.id;
    const res = await api('POST', '/route', { from, to });
    inFlight.delete(key);
    if (!hike || hike.id !== hikeId) return; // randonnée fermée entre-temps
    if (res.status === 401) return onUnauthorized();
    let result = null;
    if (res.ok && Array.isArray(res.data?.coordinates)) result = { coordinates: res.data.coordinates };
    else if (res.code === 'ROUTE_NOT_FOUND') {
      result = { notFound: true };
      onMessage('track.routeNotFound', 'error');
    } else {
      // BRouter muet, réseau coupé… (T-09) : les segments routés restent en ligne droite, en
      // attente ; ils seront recalculés à la demande (bouton « recalculer »).
      if (!routingDown) onMessage('track.routingDown', 'error');
      routingDown = true;
    }
    if (result) {
      routeCache.set(key, result);
      const next = Track.applyRoute(current(), key, result);
      if (next !== current()) {
        history.replace(next);
        renderTrack();
        scheduleSave();
      }
    }
    processRoutes();
    return undefined;
  }

  // ---- Sauvegarde automatique (A-72) --------------------------------------------------------

  function scheduleSave() {
    dirty = true;
    saveState = 'saving';
    renderSaveState();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, SAVE_DELAY_MS);
  }

  async function save() {
    clearTimeout(saveTimer);
    if (saving) {
      await saving;
      if (!dirty) return;
    }
    if (!dirty || !hike) return;
    dirty = false;
    const hikeId = hike.id;
    saving = api('PUT', `/hikes/${encodeURIComponent(hikeId)}/track`, Track.toPayload(current(), resolve));
    const res = await saving;
    saving = null;
    if (res.status === 401) return onUnauthorized();
    if (!res.ok) {
      // Nouvel essai plus tard ; la modification reste à enregistrer.
      dirty = true;
      saveState = 'failed';
      renderSaveState();
      if (res.code === 'HIKE_NOT_FOUND') return onMessage('error.HIKE_NOT_FOUND', 'error');
      // Trace refusée (trop grande, 400 ou 413) : réessayer ne servirait à rien ; la prochaine
      // modification (annuler, supprimer des points) relancera l'enregistrement.
      if (res.status === 400 || res.status === 413) return onMessage('track.tooLarge', 'error');
      // Coupure : message une seule fois pendant toute la coupure, pas à chaque nouvel essai.
      if (!outageShown) onMessage('track.save.failed', 'error');
      outageShown = true;
      saveTimer = setTimeout(save, SAVE_RETRY_MS);
      return undefined;
    }
    // Connexion revenue : le message de coupure disparaît tout seul (Gregory, 14/12/2026).
    if (outageShown) onClearMessage?.('track.save.failed');
    outageShown = false;
    // Lot 7 : bivouacs créés (clé → id) et état des bivouacs de la randonnée.
    if (hike?.id === hikeId) {
      for (const [key, id] of Object.entries(res.data.created ?? {})) keyMap.set(key, id);
      storeBivouacs(res.data.hike.bivouacs);
      renderTrack();
    }
    onSaved?.(res.data.hike);
    if (hike?.id === hikeId && !dirty) {
      saveState = 'saved';
      renderSaveState();
    }
    return undefined;
  }

  // ---- Menus (A-23) -------------------------------------------------------------------------

  function menuButton(icon, labelKey, onClick, extraClass = '') {
    const button = L.DomUtil.create('button', `icon-button track-menu__button ${extraClass}`);
    button.type = 'button';
    button.innerHTML = ICONS[icon];
    button.setAttribute('aria-label', t(labelKey));
    button.title = t(labelKey);
    L.DomEvent.on(button, 'click', (event) => {
      L.DomEvent.stop(event);
      onClick();
    });
    return button;
  }

  function openMenu(latlng, buttons) {
    closeMenu();
    const box = L.DomUtil.create('div', 'track-menu');
    box.append(...buttons);
    L.DomEvent.disableClickPropagation(box);
    menu = L.popup({ closeButton: false, className: 'track-popup', offset: [0, -6], autoPanPadding: [40, 40] })
      .setLatLng(latlng)
      .setContent(box)
      .openOn(map);
    box.querySelector('button')?.focus();
  }

  function closeMenu() {
    if (menu) map.closePopup(menu);
    menu = null;
  }

  function openPointMenu(index, latlng) {
    const buttons = [];
    // Changer le mode du segment qui arrive à ce point (A-14, plus facile à trouver que le menu du
    // segment, décision de Gregory). Le point de départ n'a pas de segment avant lui.
    if (index > 0) {
      const other = current().segments[index - 1].mode === 'routed' ? 'free' : 'routed';
      const key = other === 'routed' ? 'track.point.toRouted' : 'track.point.toFree';
      buttons.push(menuButton(other, key, () => commit(Track.setSegmentMode(current(), index - 1, other))));
    }
    // Lot 7 (A-41) : bivouac, fin d'étape sans bivouac ou point simple, sur tout point (décision
    // de Gregory, 15/12/2026). Le menu propose les deux autres états que l'état actuel.
    const stop = current().waypoints[index].stop ?? null;
    if (stop !== 'bivouac') buttons.push(menuButton('bivouac', 'track.point.toBivouac', () => commit(Track.setStop(current(), index, 'bivouac', newKey()))));
    if (stop !== 'end') buttons.push(menuButton('end', 'track.point.toEnd', () => commit(Track.setStop(current(), index, 'end'))));
    if (stop) buttons.push(menuButton('plain', 'track.point.toPlain', () => commit(Track.setStop(current(), index, null))));
    buttons.push(menuButton('trash', 'track.point.delete', () => commit(Track.removePoint(current(), index)), 'track-menu__button--danger'));
    openMenu(latlng, buttons);
  }

  // Lot 7 : seul le propriétaire d'un bivouac (ou l'admin) le déplace, et alors pour toutes les
  // randonnées qui l'utilisent, sans question (décision de Gregory, 15/12/2026).
  function moveWaypoint(index, point) {
    const w = current().waypoints[index];
    if (w?.stop === 'bivouac' && !info(w.bivouac).canMove) return renderTrack();
    return commit(Track.movePoint(current(), index, point));
  }

  function openSegmentMenu(index, latlng) {
    const seg = current().segments[index];
    if (seg.mode === Track.GAP) {
      // Saut entre deux étapes : on peut le remplacer par un chemin (les étapes restent coupées si
      // le point d'avant porte un arrêt).
      openMenu(latlng, [
        menuButton('routed', 'track.segment.gapToRouted', () => commit(Track.setSegmentMode(current(), index, 'routed'))),
        menuButton('free', 'track.segment.gapToFree', () => commit(Track.setSegmentMode(current(), index, 'free'))),
      ]);
      return;
    }
    const other = seg.mode === 'routed' ? 'free' : 'routed';
    const buttons = [
      menuButton('insert', 'track.segment.insert', () => commit(Track.insertPoint(current(), index, toPoint(latlng)))),
      menuButton(other, other === 'routed' ? 'track.segment.toRouted' : 'track.segment.toFree', () => commit(Track.setSegmentMode(current(), index, other))),
    ];
    openMenu(latlng, buttons);
  }

  // ---- Gestes sur la carte ------------------------------------------------------------------

  // A-11 : toucher la carte ajoute un point à la fin. Un toucher qui ferme un menu n'ajoute rien.
  map.on('preclick', () => {
    menuWasOpen = Boolean(menu && map.hasLayer(menu));
  });
  map.on('click', (e) => {
    if (!editing || !history || justDragged()) return;
    if (menuWasOpen) {
      menu = null;
      return;
    }
    appendPoint(toPoint(e.latlng));
  });

  // A-16 à la souris : appuyer sur la trace puis tirer insère un point là où on relâche. Un appui
  // sans glisser (ou un toucher) est un clic : il ouvre le menu du segment (onSegmentClick). Le menu
  // s'ouvre sur le clic et non au relâcher, car Leaflet ferme les menus juste avant chaque clic.
  let press = null; // { index, start: L.Point, latlng, moved, ghost }
  let dragInsertedAt = 0;

  function onSegmentPress(e, index) {
    if (!editing || e.originalEvent.button !== 0) return;
    L.DomEvent.preventDefault(e.originalEvent);
    press = { index, start: map.mouseEventToContainerPoint(e.originalEvent), latlng: e.latlng, moved: false, ghost: null };
    map.dragging.disable();
    L.DomEvent.on(document, 'mousemove', onPressMove);
    L.DomEvent.on(document, 'mouseup', onPressEnd);
  }

  function onPressMove(event) {
    if (!press) return;
    const point = map.mouseEventToContainerPoint(event);
    if (!press.moved && point.distanceTo(press.start) < DRAG_THRESHOLD_PX) return;
    press.moved = true;
    press.latlng = map.containerPointToLatLng(point);
    const { waypoints } = current();
    const guide = [[waypoints[press.index].lat, waypoints[press.index].lon], press.latlng, [waypoints[press.index + 1].lat, waypoints[press.index + 1].lon]];
    if (!press.ghost) press.ghost = L.polyline(guide, { className: 'track-guide', interactive: false }).addTo(map);
    else press.ghost.setLatLngs(guide);
  }

  function onPressEnd() {
    L.DomEvent.off(document, 'mousemove', onPressMove);
    L.DomEvent.off(document, 'mouseup', onPressEnd);
    map.dragging.enable();
    if (!press) return;
    const { index, latlng, moved, ghost } = press;
    press = null;
    ghost?.remove();
    if (!moved) return;
    // Le navigateur peut envoyer un clic après ce glisser : il ne doit ni ajouter un point ni
    // ouvrir de menu.
    dragInsertedAt = Date.now();
    commit(Track.insertPoint(current(), index, toPoint(latlng)));
  }

  const justDragged = () => Date.now() - dragInsertedAt < 400;

  function onSegmentClick(e, index) {
    if (!editing || justDragged()) return;
    openSegmentMenu(index, e.latlng);
  }

  // Poignées (Leaflet.Editable) : pendant le glisser, les segments voisins suivent en ligne droite ;
  // au relâcher, A-15. Un toucher ouvre le menu du point au lieu de l'action par défaut du plugin.
  let dragGuide = null;
  map.on('editable:vertex:drag', (e) => {
    if (e.layer !== control) return;
    const index = e.vertex.getIndex();
    const { waypoints } = current();
    const latlngs = [];
    if (index > 0) latlngs.push([waypoints[index - 1].lat, waypoints[index - 1].lon]);
    latlngs.push(e.vertex.getLatLng());
    if (index < waypoints.length - 1) latlngs.push([waypoints[index + 1].lat, waypoints[index + 1].lon]);
    if (!dragGuide) dragGuide = L.polyline(latlngs, { className: 'track-guide', interactive: false }).addTo(map);
    else dragGuide.setLatLngs(latlngs);
  });
  map.on('editable:vertex:dragend', (e) => {
    if (e.layer !== control) return;
    dragGuide?.remove();
    dragGuide = null;
    moveWaypoint(e.vertex.getIndex(), toPoint(e.vertex.getLatLng()));
  });
  map.on('editable:vertex:click', (e) => {
    if (e.layer !== control) return;
    e.cancel();
    openPointMenu(e.vertex.getIndex(), e.vertex.getLatLng());
  });

  // ---- Barre d'outils -----------------------------------------------------------------------

  function setEditing(on) {
    editing = on;
    if (!on) cancelNewStage();
    closeMenu();
    renderTrack();
    if (editing) loadBivouacLayer();
  }

  $('track-edit').addEventListener('click', () => setEditing(!editing));
  $('track-profile-toggle').addEventListener('click', () => {
    profileVisible = !profileVisible;
    try {
      localStorage.setItem(PROFILE_KEY, String(profileVisible));
    } catch {
      // Choix valable pour cette visite seulement.
    }
    renderToolbar();
    // Le graphique prend la largeur de la barre une fois visible.
    if (profileVisible) renderTrack();
  });
  $('track-close').addEventListener('click', () => close());
  $('track-bivouacs-toggle').addEventListener('click', () => {
    bivouacLayerVisible = !bivouacLayerVisible;
    try {
      localStorage.setItem(BIVOUAC_LAYER_KEY, String(bivouacLayerVisible));
    } catch {
      // Choix valable pour cette visite seulement.
    }
    renderToolbar();
    renderBivouacLayer();
    if (bivouacLayerVisible) loadBivouacLayer();
  });
  $('track-undo').addEventListener('click', () => {
    closeMenu();
    history.undo();
    afterChange();
  });
  $('track-redo').addEventListener('click', () => {
    closeMenu();
    history.redo();
    afterChange();
  });
  $('track-reverse').addEventListener('click', () => commit(Track.reverse(current())));
  $('track-loop').addEventListener('click', () => commit(Track.closeLoop(current(), defaultMode)));
  $('track-mode').addEventListener('click', () => {
    defaultMode = defaultMode === 'routed' ? 'free' : 'routed';
    try {
      localStorage.setItem(MODE_KEY, defaultMode);
    } catch {
      // Choix valable pour cette visite seulement.
    }
    renderToolbar();
  });
  $('track-recompute').addEventListener('click', () => {
    routingDown = false;
    processRoutes();
  });
  // A-24 : le réticule au centre aide à placer un point précisément ; ce bouton ajoute un point dessous.
  $('track-crosshair-toggle').addEventListener('click', () => {
    crosshair = !crosshair;
    renderToolbar();
  });
  $('track-add-center').addEventListener('click', () => appendPoint(toPoint(map.getCenter())));

  // Raccourcis clavier (ordinateur) : Ctrl/Cmd+Z annuler, Ctrl/Cmd+Maj+Z ou Ctrl+Y rétablir.
  document.addEventListener('keydown', (event) => {
    if (!editing || !history || !(event.ctrlKey || event.metaKey)) return;
    if (event.target.closest?.('input, textarea, select')) return;
    const key = event.key.toLowerCase();
    const redo = (key === 'z' && event.shiftKey) || key === 'y';
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    if (redo ? !history.canRedo() : !history.canUndo()) return;
    closeMenu();
    if (redo) history.redo();
    else history.undo();
    afterChange();
  });

  // ---- Ouvrir / fermer ----------------------------------------------------------------------

  function fit() {
    const bounds = trackLayer.getBounds();
    // La barre (et le profil qu'elle contient) couvre le bas de la carte : la trace se place au-dessus.
    const bar = $('track-toolbar').offsetHeight;
    if (bounds.isValid()) map.fitBounds(bounds, { paddingTopLeft: [40, 40], paddingBottomRight: [40, 40 + bar], maxZoom: 15 });
  }

  // Ferme la randonnée ouverte, après avoir enregistré ce qui restait à enregistrer.
  // discard : sans enregistrer (session expirée, randonnée supprimée).
  async function close({ silent = false, discard = false } = {}) {
    if (!hike) return;
    clearTimeout(saveTimer);
    if (discard) dirty = false;
    else await save();
    cancelNewStage();
    hike = null;
    history = null;
    editing = false;
    closeMenu();
    routeCache.clear();
    routingDown = false;
    trackLayer.clearLayers();
    endsLayer.clearLayers();
    bivouacLayer.clearLayers();
    stageLayer.clearLayers();
    layerBivouacs = [];
    keyMap.clear();
    bivouacInfo.clear();
    stageList = [];
    stagesPanel.clear();
    renderControl();
    profile.clear();
    $('track-toolbar').hidden = true;
    $('track-crosshair').hidden = true;
    crosshair = false;
    if (!silent) onClose?.();
  }

  return {
    // fullHike : forme complète renvoyée par GET /api/hikes/:id.
    async open(fullHike) {
      if (hike) await close({ silent: true });
      hike = { id: fullHike.id, title: fullHike.title };
      storeBivouacs(fullHike.bivouacs);
      // Lot 7 : un bivouac déplacé depuis une autre randonnée : le point de passage le rejoint, ses segments sont recalculés et la trace réenregistrée.
      let initial = Track.fromHike(fullHike);
      const positions = new Map((fullHike.bivouacs ?? []).map((b) => [b.id, b]));
      let snapped = false;
      initial.waypoints.forEach((w, i) => {
        const b = w.stop === 'bivouac' ? positions.get(w.bivouac) : null;
        if (b && (b.lat !== w.lat || b.lon !== w.lon)) {
          initial = Track.movePoint(initial, i, { lat: b.lat, lon: b.lon });
          snapped = true;
        }
      });
      history = Track.createHistory(initial);
      // Randonnée vide : directement en édition (exception à A-26, décision de Gregory, 14/12/2026).
      editing = fullHike.waypoints.length === 0;
      saveState = 'saved';
      dirty = false;
      $('track-toolbar').hidden = false;
      renderTrack();
      fit();
      processRoutes();
      if (snapped) scheduleSave();
      if (editing) loadBivouacLayer();
    },
    close,
    // Le titre a changé (renommer depuis la liste).
    rename(id, title) {
      if (hike?.id === id) {
        hike.title = title;
        renderToolbar();
      }
    },
    get openHikeId() {
      return hike?.id ?? null;
    },
    relocalize() {
      if (hike) {
        renderToolbar();
        profile.update(current().segments);
        renderStages();
      }
      if (menu) closeMenu();
    },
  };
}
