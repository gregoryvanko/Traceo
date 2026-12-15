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

import { api } from './api.js';
import * as Track from './track-model.js';
import { createProfile } from './profile.js';

const L = window.L;
const $ = (id) => document.getElementById(id);

const SAVE_DELAY_MS = 800;
const SAVE_RETRY_MS = 5000;
const MAX_PARALLEL_ROUTES = 3;
const MODE_KEY = 'traceo.defaultSegmentMode';
// Profil affiché ou caché (lot 6) : choix mémorisé dans le navigateur, affiché par défaut.
const PROFILE_KEY = 'traceo.profileVisible';
// Distance (pixels) au-delà de laquelle un appui sur la trace devient un glisser (insertion).
const DRAG_THRESHOLD_PX = 6;

const ICONS = {
  trash: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  insert: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  routed: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M4 20c5 0 2-7 8-7s3-7 8-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="4" cy="20" r="1.8" fill="currentColor"/><circle cx="20" cy="6" r="1.8" fill="currentColor"/></svg>',
  free: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M5 19 19 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="3 3"/><circle cx="4" cy="20" r="1.8" fill="currentColor"/><circle cx="20" cy="4" r="1.8" fill="currentColor"/></svg>',
  recompute: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

function readProfileVisible() {
  try {
    return localStorage.getItem(PROFILE_KEY) !== 'false';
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
// getLanguage() : langue active (format des nombres du profil).
export function setupTrackEditor({ mapView, t, getLanguage, onSaved, onClose, onUnauthorized, onMessage, onClearMessage }) {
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
  // Ligne de contrôle : invisible, elle porte les poignées de Leaflet.Editable.
  let control = null;
  let menu = null;
  let menuWasOpen = false;

  let hike = null; // { id, title }
  let history = null;
  let editing = false;
  let defaultMode = readDefaultMode();
  // Lot 6 : profil altimétrique et chiffres dans la barre (A-30 à A-34).
  const profile = createProfile({
    map,
    t,
    getLanguage,
    elements: { stats: $('track-profile-stats'), chart: $('track-profile-chart'), empty: $('track-profile-empty') },
  });
  let profileVisible = readProfileVisible();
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

  // ---- Rendu --------------------------------------------------------------------------------

  function segmentClass(seg) {
    if (seg.status === 'not_found') return 'track-seg track-seg--not-found';
    if (seg.status === 'pending') return 'track-seg track-seg--pending';
    return seg.mode === 'free' ? 'track-seg track-seg--free' : 'track-seg';
  }

  function renderTrack() {
    trackLayer.clearLayers();
    endsLayer.clearLayers();
    const { waypoints, segments } = current();
    segments.forEach((seg, index) => {
      const latlngs = toLatLngs(seg.coordinates);
      L.polyline(latlngs, { className: segmentClass(seg), interactive: false }).addTo(trackLayer);
      // Trait large et transparent pour toucher la trace facilement (A-24), en mode édition.
      if (editing) {
        const hit = L.polyline(latlngs, { className: 'track-hit', weight: isCoarsePointer() ? 28 : 16, opacity: 0, bubblingMouseEvents: false });
        hit.on('mousedown', (e) => onSegmentPress(e, index));
        hit.on('click', (e) => onSegmentClick(e, index));
        hit.addTo(trackLayer);
      }
    });
    if (!editing && waypoints.length) {
      // Hors édition : seulement le départ et l'arrivée.
      const start = waypoints[0];
      const end = waypoints[waypoints.length - 1];
      L.circleMarker([start.lat, start.lon], { radius: 7, className: 'track-end track-end--start', interactive: false }).addTo(endsLayer);
      if (waypoints.length > 1) L.circleMarker([end.lat, end.lon], { radius: 7, className: 'track-end track-end--finish', interactive: false }).addTo(endsLayer);
    }
    renderControl();
    renderToolbar();
    // Profil recalculé à chaque modification ; en édition, la trace sert à insérer des points
    // (lot 5), pas à survoler le profil.
    profile.setInteractive(!editing);
    profile.update(segments);
  }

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
    // Départ et arrivée reconnaissables parmi les poignées.
    const vertices = control.getLatLngs().map((ll) => ll.__vertex).filter(Boolean);
    vertices.forEach((v, i) => {
      v._icon?.classList.toggle('track-vertex--start', i === 0);
      v._icon?.classList.toggle('track-vertex--finish', i === vertices.length - 1 && i > 0);
    });
  }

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
    saving = api('PUT', `/hikes/${encodeURIComponent(hikeId)}/track`, Track.toPayload(current()));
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
    buttons.push(menuButton('trash', 'track.point.delete', () => commit(Track.removePoint(current(), index)), 'track-menu__button--danger'));
    openMenu(latlng, buttons);
  }

  function openSegmentMenu(index, latlng) {
    const seg = current().segments[index];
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
    commit(Track.addPoint(current(), toPoint(e.latlng), defaultMode));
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
    commit(Track.movePoint(current(), e.vertex.getIndex(), toPoint(e.vertex.getLatLng())));
  });
  map.on('editable:vertex:click', (e) => {
    if (e.layer !== control) return;
    e.cancel();
    openPointMenu(e.vertex.getIndex(), e.vertex.getLatLng());
  });

  // ---- Barre d'outils -----------------------------------------------------------------------

  function setEditing(on) {
    editing = on;
    closeMenu();
    renderTrack();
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
  $('track-add-center').addEventListener('click', () => commit(Track.addPoint(current(), toPoint(map.getCenter()), defaultMode)));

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
    hike = null;
    history = null;
    editing = false;
    closeMenu();
    routeCache.clear();
    routingDown = false;
    trackLayer.clearLayers();
    endsLayer.clearLayers();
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
      history = Track.createHistory(Track.fromHike(fullHike));
      // Randonnée vide : directement en édition (exception à A-26, décision de Gregory, 14/12/2026).
      editing = fullHike.waypoints.length === 0;
      saveState = 'saved';
      dirty = false;
      $('track-toolbar').hidden = false;
      renderTrack();
      fit();
      processRoutes();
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
      }
      if (menu) closeMenu();
    },
  };
}
