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
//   du point. Couche « mes bivouacs » de la zone visible (lot 8 : toujours affichée, avec les POI,
//   gérée par places.js) : en édition, toucher un bivouac l'ajoute à la fin de la trace. Déplacer un bivouac le déplace pour toutes les
//   randonnées qui l'utilisent ; un bivouac d'autrui ne se déplace pas (sauf pour l'admin).
//   Un bivouac créé ici a une clé temporaire jusqu'à l'enregistrement qui le crée (keyMap).
// - Lot B2 (B-13, B-15) : la randonnée publique d'un autre s'ouvre en LECTURE (canEdit: false) : ni
//   crayon, ni calcul, ni enregistrement ; l'auteur est sous le titre, et la carte des étapes devient
//   sa fiche publique (auteur, date, description), comme pour toute randonnée publique. Une étoile
//   dans la barre la met en favori (B-41, demande de Gregory, 22/12/2026) ; sa fiche
//   l'exporte en GPX (B-22). Aucune copie.
// - Lot B7 : sans compte, même lecture ; le lien de partage (B-27) est sur la fiche d'une randonnée publique.
// - Lot C1-4 (C-20) : mode « suivre » : la même randonnée en lecture, seule sur la carte (main.js
//   cache le reste), avec ma position sur le profil (C-13). × quitte le mode, la randonnée reste ouverte.

import { ratingBadge } from './reviews.js';
import { textWithLogin } from './user-profile.js';
import { api } from './api.js';
import * as Track from './track-model.js';
import { createProfile } from './profile.js';
import { createStagesPanel } from './stages-panel.js';
import { buildProfile } from './track-stats.js';
import { stagesWithStats } from './stages.js';
import { createTrackFollower, donePercent } from './track-position.js';
import { writeFollowDistance } from './follow-memory.js';

const L = window.L;
const $ = (id) => document.getElementById(id);

const SAVE_DELAY_MS = 800;
const SAVE_RETRY_MS = 5000;
const MAX_PARALLEL_ROUTES = 3;
const MODE_KEY = 'traceo.defaultSegmentMode';
// Distance (pixels) au-delà de laquelle un appui sur la trace devient un glisser (insertion).
const DRAG_THRESHOLD_PX = 6;

// Libellés des menus qui changent le mode d'un segment.
const MODE_KEYS = {
  point: { routed: 'track.point.toRouted', free: 'track.point.toFree', jump: 'track.point.toJump' },
  segment: { routed: 'track.segment.toRouted', free: 'track.segment.toFree', jump: 'track.segment.toJump' },
};

export const ICONS = {
  // Saut (transport…) : deux points reliés par des tirets et une flèche en arc.
  jump: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M5 17C7 7 17 7 19 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="4 3"/><path d="m16 14.5 3 2.5 1.5-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="5" cy="19" r="1.8" fill="currentColor"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  insert: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  routed: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M4 20c5 0 2-7 8-7s3-7 8-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="4" cy="20" r="1.8" fill="currentColor"/><circle cx="20" cy="6" r="1.8" fill="currentColor"/></svg>',
  free: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M5 19 19 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="4" cy="20" r="1.8" fill="currentColor"/><circle cx="20" cy="4" r="1.8" fill="currentColor"/></svg>',
  bivouac: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M2 20h20M12 4 3 20M12 4l9 16M12 13l-3 7M12 13l3 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  end: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6 21V4M6 4h11l-2.5 4L17 12H6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  plain: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>',
  recompute: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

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
// onHikeAction(action, hike) : dialogue « publish », « unpublish » ou « rename » (titre et description) de la randonnée ouverte.
// onClose() : retour à la liste. onUnauthorized() : jeton refusé. onMessage(key, kind) : message.
// onClearMessage(key) : retire le message du bandeau s'il est encore affiché.
// getLanguage() : langue active (format des nombres du profil).
// onOpenProfile(login) : pseudo de l'auteur touché (B-40). onShare({ kind, id, title }) : lien de partage (B-27).
// onOffline({ id, title }) : la garder sur l'appareil (lot C1-5). beforeFollow({ id, title }) : proposer de
// l'enregistrer, faux pour ne pas suivre (Q19). beforeStop() : faux si main.js a déjà fermé la randonnée suivie.
// canFollow() : vrai avec un compte (H-C8). onStateChange({ openId, editing, following, distance }).
// places : bivouacs et POI de la carte (lot 8, places.js) ; l'éditeur y prend le toucher d'un
// bivouac en édition et y cache les bivouacs déjà dessinés par la trace.
export function setupTrackEditor({ mapView, t, getLanguage, onSaved, onExport, onHikeAction, onClose, onStateChange, onUnauthorized, onMessage, onClearMessage, onFocusStage, onOpenProfile, onShare, onOffline, beforeFollow, beforeStop, canFollow = () => false, places, reviews, covered = () => ({ left: 0, bottom: 0 }) }) {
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
  // Lot 7 : étape mise en évidence.
  const stageLayer = L.layerGroup().addTo(map);
  // Ligne de contrôle : invisible, elle porte les poignées de Leaflet.Editable.
  let control = null;
  let menu = null;
  let menuWasOpen = false;

  let hike = null; // { id, title, owner, mine, canEdit, favorite, author, description, visibility, publishedAt }
  let history = null;
  let editing = false;
  let following = false; // mode « suivre » (C-20)
  let follower = createTrackFollower(); // ma place sur la trace (C-13)
  let placed = null; // { position, place } : dernière position placée
  const farLine = L.polyline([], { pane: 'position', className: 'track-far-line', interactive: false });
  let trackPoints = []; // points du profil
  let defaultMode = readDefaultMode();
  // Lot 6 : profil altimétrique et chiffres dans la barre (A-30 à A-34).
  const profile = createProfile({
    map,
    t,
    getLanguage,
    elements: { stats: $('track-profile-stats'), chart: $('track-profile-chart'), empty: $('track-profile-empty') },
  });
  // Profil caché à chaque randonnée ouverte ; les chiffres restent visibles (demandes de Gregory, 23/12/2026).
  let profileVisible = false;
  // Lot 7 : étapes et bivouacs.
  const keyMap = new Map(); // clé temporaire (ou id supprimé puis recréé) → id du bivouac
  const bivouacInfo = new Map(); // id → { name, canMove, otherHikes }
  let tempCounter = 0;
  let bivouacSignature = ''; // bivouacs de la randonnée au dernier enregistrement (lot 8)
  let stageList = [];
  const stagesPanel = createStagesPanel({
    t,
    getLanguage,
    onSelect: (index) => highlightStage(index),
    onEdit: (index, values) => editStage(index, values),
    onDelete: (index) => commit(Track.removeStage(current(), index)),
    onOpenBivouac: (key) => places?.open('bivouac', resolve(key), { center: false }),
  });
  const readOnly = () => following || hike?.canEdit === false;
  const publicFields = ({ description, visibility, publishedAt }) => ({ description, visibility, publishedAt });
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
    if (seg.status === 'not_found') return 'track-seg track-seg--not-found';
    if (seg.status === 'pending') return 'track-seg track-seg--pending';
    // Seul le saut (transport, hors distance et D+) est en tirets ; un segment libre, ligne droite
    // comprise, est en trait plein comme une trace routée (demandes de Gregory, 18/12/2026).
    if (seg.mode === 'jump') return 'track-seg track-seg--jump';
    return 'track-seg';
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
      // Hors édition : le départ, l'arrivée et les arrêts (bivouacs, fins d'étape, lot 7).
      const start = waypoints[0];
      const end = waypoints[waypoints.length - 1];
      // Boucle fermée (« Boucler », A-20 : l'arrivée est exactement le départ) : une seule pastille
      // mi-verte mi-noire ; sinon deux, même proches (décision de Gregory, 18/12/2026).
      const closed = waypoints.length > 1 && !Track.canLoop(current());
      if (closed) {
        const icon = L.divIcon({ className: 'track-end-loop', iconSize: [18, 18] });
        L.marker([start.lat, start.lon], { icon, pane: 'overlayPane', interactive: false, keyboard: false }).addTo(endsLayer);
      } else {
        L.circleMarker([start.lat, start.lon], { radius: 7, className: 'track-end track-end--start', interactive: false }).addTo(endsLayer);
        if (waypoints.length > 1) L.circleMarker([end.lat, end.lon], { radius: 7, className: 'track-end track-end--finish', interactive: false }).addTo(endsLayer);
      }
      waypoints.forEach((w) => {
        if (!w.stop) return;
        const icon = L.divIcon({ className: `track-stop track-stop--${w.stop}`, html: ICONS[w.stop], iconSize: [28, 28] });
        const title = w.stop === 'bivouac' ? info(w.bivouac).name || t('track.bivouacs.unnamed') : t('stages.end.end');
        // Toucher un bivouac de la randonnée ouverte ouvre sa fiche (lot B2, B-13) ; pas encore créé
        // (clé temporaire), il ne se touche pas.
        const id = w.stop === 'bivouac' ? resolve(w.bivouac) : null;
        const interactive = Boolean(id && bivouacInfo.has(id));
        const marker = L.marker([w.lat, w.lon], { icon, interactive, title, keyboard: interactive, bubblingMouseEvents: true }).addTo(endsLayer);
        if (interactive) {
          marker.on('click', (e) => {
            if (places?.takesMapClick()) return; // le toucher continue vers la carte (placer un point)
            L.DomEvent.stop(e);
            places?.open('bivouac', id, { center: false });
          });
        }
      });
    }
    renderControl();
    renderToolbar();
    // Profil recalculé à chaque modification ; en édition, la trace sert à insérer des points
    // (lot 5), pas à survoler le profil.
    profile.setInteractive(!editing);
    profile.update(segments);
    renderStages();
    // Lot 8 : les bivouacs de la trace ne sont pas dessinés une deuxième fois par la couche.
    places?.setHidden(Track.bivouacKeys(current()).map(resolve));
  }

  // ---- Étapes (lot 7) -----------------------------------------------------------------------

  function renderStages() {
    const track = current();
    const prof = buildProfile(track.segments);
    stageList = stagesWithStats(track, prof).map((stage) => ({
      ...stage,
      bivouacName: stage.stop === 'bivouac' ? info(stage.bivouac).name : '',
      // Toute la communauté modifie la fiche d'un bivouac (décision de Gregory, 18/12/2026).
      canRenameBivouac: stage.stop === 'bivouac',
      points: prof.points,
    }));
    renderSheetHead();
    stagesPanel.update(stageList, { readOnly: readOnly() });
    // Coupures sur le profil, et l'étape choisie mise en évidence.
    const cuts = stageList.slice(0, -1).map((s) => prof.points[s.to]?.distance / 1000).filter(Number.isFinite);
    const sel = stageList[stagesPanel.selected];
    profile.setStages(cuts, sel ? { from: prof.points[sel.from]?.distance / 1000, to: prof.points[sel.to]?.distance / 1000 } : null);
    drawStageHighlight(sel);
    trackPoints = prof.points;
    renderPlace();
  }

  // Ma place sur la trace, en mode « suivre » (C-13) : km parcourus et restants dans la barre, point sur
  // le profil ; loin de la trace, ligne rouge pointillée jusqu'au point le plus proche (demandes de
  // Gregory, 23/12/2026).
  function renderPlace() {
    const position = following ? mapView.position.current : null;
    // La trace ne change pas pendant le suivi : une même position n'est comptée qu'une fois.
    if (!position) placed = null;
    else if (placed?.position !== position) placed = { position, place: follower.move(trackPoints, position) };
    const place = placed?.place;
    const onTrack = Boolean(place) && !place.far;
    if (onTrack) writeFollowDistance(hike.id, place.distance);
    profile.setPlace(onTrack ? place : null);
    if (place) {
      // En dixièmes de km, arrondis avant la soustraction : parcourus + restants = longueur affichée.
      const tenths = (meters) => Math.round(meters / 100);
      const km = (value) => (value / 10).toLocaleString(getLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      const done = tenths(place.distance);
      const total = tenths(place.total);
      $('track-done').textContent = t('follow.done', { value: km(done) });
      $('track-left').textContent = t('follow.left', { value: km(total - done) });
      const percent = donePercent(done, total);
      $('track-ring-done').setAttribute('stroke-dasharray', percent === 100 ? 'none' : `${percent} 100`);
      $('track-ring-value').textContent = `${percent}%`;
      const label = t('follow.percent', { value: percent });
      $('track-ring').setAttribute('aria-label', label);
      $('track-ring').title = label;
    }
    $('track-progress').hidden = !place;
    $('track-ring').hidden = !place;
    const text = !following || onTrack ? '' : t(place ? 'follow.far' : 'follow.noPosition');
    if ($('track-place').textContent !== text) $('track-place').textContent = text;
    $('track-place').hidden = !text;
    if (place?.far) {
      farLine.setLatLngs([[position.lat, position.lon], [place.lat, place.lon]]);
      if (!map.hasLayer(farLine)) farLine.addTo(map).bringToBack(); // sous le point de ma position
    } else farLine.remove();
  }

  // Fiche d'une randonnée publique (B-13, B-06), en tête de la carte des étapes : auteur, date de
  // publication, description. La même pour son auteur, qui voit ainsi ce que voient les autres.
  // Texte avec le pseudo de l'auteur, à toucher pour son profil (B-40), ou « utilisateur supprimé ».
  function authorNodes(key, deletedKey, params = {}) {
    const login = hike?.author?.login;
    return login ? textWithLogin(key, login, params, { t, onOpenProfile: following ? null : onOpenProfile }) : [t(deletedKey, params)];
  }
  // Avis (lot B5) : en bas de la carte des étapes, avec un rappel de la note en tête, qui y mène.
  const reviewSection = reviews.createSection($('hike-reviews'), {
    onSummary: (summary) => {
      const badge = ratingBadge(summary, { t, getLanguage });
      $('hike-sheet-rating').replaceChildren(...(badge ? [badge] : []));
      $('hike-sheet-rating').hidden = !badge;
    },
  });
  $('hike-sheet-rating').addEventListener('click', () => $('hike-reviews').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  function renderReviews() {
    if (hike?.visibility === 'public' && !following) reviewSection.show('hike', hike.id);
    else {
      reviewSection.clear();
      $('hike-sheet-rating').hidden = true;
    }
  }
  function renderSheetHead() {
    $('stages-hike').textContent = hike?.title ?? '';
    const isPublic = hike?.visibility === 'public';
    // Description : pour toute randonnée, privée comprise (demande de Gregory, 23/12/2026) ; auteur et
    // date de publication : publique seulement.
    const description = hike?.description ?? '';
    $('hike-sheet').hidden = !isPublic && !description;
    $('hike-sheet-author').hidden = !isPublic;
    $('hike-sheet-description').textContent = description;
    $('hike-sheet-description').hidden = !description;
    if (isPublic) {
      const date = new Date(hike.publishedAt).toLocaleDateString(getLanguage(), { day: '2-digit', month: '2-digit', year: 'numeric' });
      $('hike-sheet-author').replaceChildren(...authorNodes('hikes.publishedBy', 'hikes.publishedByDeleted', { date }));
    }
    // Ce qui sert à modifier n'a pas de sens en lecture.
    $('stages-details').hidden = readOnly();
    $('stages-import').hidden = readOnly();
    // En suivi, l'export reste aussi pour les miennes : les listes ne sont plus accessibles (Q17).
    $('stages-export').hidden = !following && (hike?.mine !== false || !isPublic);
    $('stages-share').hidden = !isPublic || following;
    // Q2 : les miennes et les publiques, avec un compte.
    $('stages-offline').hidden = following || !canFollow() || !(history && current().segments.length) || (hike?.mine === false && !isPublic);
    $('stages-help-button').hidden = readOnly();
    if (readOnly()) $('stages-help').hidden = true;
    // Aucune action : pas de ligne vide sous le titre.
    $('stages-actions').hidden = [...$('stages-actions').children].every((el) => el.hidden);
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
    // D'abord (téléphone : le tiroir se referme), pour cadrer l'étape dans ce qui reste visible.
    onFocusStage?.(index);
    if (line) map.fitBounds(line.getBounds(), fitOptions());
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
    places?.refresh();
    return { ok: true };
  }

  // ---- Couche « mes bivouacs » (lots 7 et 8) -----------------------------------------------

  // Décision de Gregory (15/12/2026) : en édition, toucher un de mes bivouacs l'ajoute directement à
  // la fin de la trace. Hors édition (ou pour un POI), la couche ouvre sa fiche.
  // Bivouacs communautaires (décision de Gregory, 18/12/2026) : tout bivouac communautaire s'ajoute,
  // son point verrouillé sauf pour son créateur pendant 24 h et l'administrateur ; un bivouac encore
  // dans ses 24 h seulement s'il est au propriétaire de la randonnée (l'administrateur voit ceux de
  // tous : celui d'un autre ouvre sa fiche).
  places?.setInterceptor((item) => {
    if (!editing || !history || item.kind !== 'bivouac') return false;
    if (item.pending && item.creator?.id && hike?.owner && item.creator.id !== hike.owner) return false;
    // Droit de déplacer : connu après l'enregistrement (fiche de la randonnée) ; d'ici là, verrouillé
    // s'il est communautaire.
    if (!bivouacInfo.has(item.id)) bivouacInfo.set(item.id, { name: item.name, canMove: Boolean(item.pending), otherHikes: 0 });
    commit(Track.addPoint(current(), { lat: item.lat, lon: item.lon, stop: 'bivouac', bivouac: item.id }, defaultMode));
    return true;
  });

  // Lot 8 : un bivouac modifié depuis « Mes bivouacs » alors que la randonnée est ouverte.
  function bivouacChanged(change) {
    if (!history) return;
    const indexes = current().waypoints
      .map((w, i) => (w.stop === 'bivouac' && resolve(w.bivouac) === change.id ? i : -1))
      .filter((i) => i >= 0);
    if (change.type === 'renamed') {
      const previous = bivouacInfo.get(change.id);
      if (previous) bivouacInfo.set(change.id, { ...previous, name: change.name });
      renderTrack();
      return;
    }
    if (!indexes.length) return;
    // En lecture, rien n'est enregistré d'ici : la randonnée est relue, telle que le serveur l'a changée.
    if (readOnly()) {
      reload();
      return;
    }
    let next = current();
    for (const i of indexes) {
      // Déplacé : le point suit (segments recalculés) ; supprimé : fin d'étape sans bivouac, comme
      // le serveur l'a fait (décision de Gregory, 15/12/2026).
      next = change.type === 'moved' ? Track.movePoint(next, i, { lat: change.lat, lon: change.lon }) : Track.setStop(next, i, 'end');
    }
    commit(next);
  }

  async function reload() {
    const { id } = hike;
    const res = await api('GET', `/hikes/${encodeURIComponent(id)}`);
    if (res.ok && hike?.id === id) open(res.data.hike, { fit: false, discard: true, keepProfile: true, follow: following, distance: follower.distance });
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

  $('stages-export').addEventListener('click', async () => {
    if (!hike) return;
    const source = { id: hike.id, title: hike.title };
    if (dirty) await save(); // administrateur : l'export part de la trace à jour
    onExport?.(source);
  });
  $('stages-offline').addEventListener('click', async () => {
    if (!hike) return;
    const { id, title } = hike;
    await flush(); // ce qui est emporté est ce qui est affiché
    if (hike?.id !== id) return;
    if (dirty) onMessage('track.save.failed', 'error');
    else onOffline({ id, title });
  });
  $('stages-share').addEventListener('click', () => {
    if (hike) onShare({ kind: 'hike', id: hike.id, title: hike.title });
  });
  // Publier ou rendre privée depuis la barre (demande de Gregory, 23/12/2026) : mêmes dialogues que le
  // menu ⋯. La trace en attente est enregistrée d'abord : ce qui devient public est ce qui est affiché.
  $('track-visibility').addEventListener('click', async () => {
    if (!hike) return;
    const { id } = hike;
    const action = hike.visibility === 'public' ? 'unpublish' : 'publish';
    $('track-visibility').disabled = true;
    await flush();
    $('track-visibility').disabled = false;
    if (hike?.id !== id) return;
    // Enregistrement en échec (message déjà affiché) : on ne publie pas une version dépassée. Rendre
    // privée reste possible, c'est même la sortie d'une randonnée publique vidée de sa trace.
    if (dirty && action === 'publish') {
      if (saveState === 'failed') onMessage('track.publish.unsaved', 'error');
      return;
    }
    onHikeAction(action, hike);
  });
  // Titre et description (demande de Gregory, 23/12/2026) : même dialogue que « Renommer » du menu ⋯.
  for (const id of ['track-details', 'stages-details']) {
    $(id).addEventListener('click', () => {
      if (hike) onHikeAction('rename', hike);
    });
  }
  $('track-favorite').addEventListener('click', async () => {
    if (!hike) return;
    const { id, favorite } = hike;
    $('track-favorite').disabled = true;
    const res = await api(favorite ? 'DELETE' : 'PUT', `/hikes/${encodeURIComponent(id)}/favorite`);
    $('track-favorite').disabled = false;
    if (res.status === 401) {
      onUnauthorized();
      return;
    }
    if (!res.ok) {
      const key = `error.${res.code}`;
      onMessage(t(key) === key ? 'error.UNKNOWN' : key, 'error');
      return;
    }
    favoriteChanged(id, !favorite);
  });
  function favoriteChanged(id, favorite) {
    if (hike?.id !== id) return;
    hike = { ...hike, favorite };
    renderToolbar();
  }

  function renderToolbar() {
    $('track-title').textContent = hike?.title ?? '';
    $('track-edit').hidden = readOnly();
    $('track-following').hidden = !following;
    setButton('track-close', { label: t(following ? 'follow.stop' : 'track.close') });
    setButton('track-follow', { hidden: following || editing || !canFollow() || !(history && current().segments.length) });
    setButton('track-favorite', { hidden: following || hike?.mine !== false || hike.visibility !== 'public', label: t(hike?.favorite ? 'favorites.remove' : 'favorites.add') });
    $('track-favorite').setAttribute('aria-pressed', String(Boolean(hike?.favorite)));
    const isPublic = hike?.visibility === 'public';
    // L'administrateur rend privée la randonnée d'un autre, mais ne la publie pas (B-02).
    setButton('track-visibility', {
      hidden: !editing || (hike?.mine === false && !isPublic),
      label: t(isPublic ? 'track.visibility.public' : 'track.visibility.private'),
    });
    $('track-visibility').classList.toggle('is-public', isPublic);
    setButton('track-stages-toggle', { label: t(isPublic && !following ? 'hikes.sheet.show' : 'stages.show') });
    $('track-toolbar').classList.toggle('is-editing', editing);
    // Curseur en croix sur la carte pendant l'édition de la trace (demande de Gregory, 19/12/2026).
    map.getContainer().classList.toggle('is-track-editing', editing);
    $('track-toolbar').classList.toggle('has-profile', profileVisible);
    $('track-profile').hidden = !profileVisible;
    // Chiffres dès qu'il y a une trace ; randonnée vide : rien, sauf profil ouvert.
    $('track-info').hidden = !profileVisible && !(history && current().segments.length);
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
    if (next === current() || readOnly()) return;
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
    if (readOnly()) return undefined; // un segment à calculer reste en attente, l'auteur le calculera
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
      if (readOnly()) return undefined; // suivi commencé entre-temps : appliqué en le quittant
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
    if (readOnly()) return;
    dirty = true;
    saveState = 'saving';
    renderSaveState();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, SAVE_DELAY_MS);
  }

  // Enregistre tout de suite ce qui reste à enregistrer (avant l'ajout d'un GPX côté serveur, ou
  // avant de publier).
  async function flush() {
    if (hike && dirty) await save();
    else if (saving) await saving;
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
      // Randonnée publique vidée de sa trace (Gregory, 22/12/2026) : la dernière version enregistrée
      // reste ; la prochaine modification qui redonne une trace sera enregistrée.
      if (res.code === 'PUBLISH_WITHOUT_TRACK') return onMessage('track.publicEmpty', 'error');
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
    onClearMessage?.('track.publicEmpty');
    // Lot 7 : bivouacs créés (clé → id) et état des bivouacs de la randonnée.
    if (hike?.id === hikeId) {
      for (const [key, id] of Object.entries(res.data.created ?? {})) keyMap.set(key, id);
      storeBivouacs(res.data.hike.bivouacs);
      renderTrack();
      snapToBivouacs(res.data.hike.bivouacs);
    }
    // Lot 8 : bivouacs créés, déplacés ou supprimés → couche et liste « Mes bivouacs » à jour.
    const signature = JSON.stringify((res.data.hike.bivouacs ?? []).map((b) => [b.id, b.lat, b.lon, b.name]));
    if (signature !== bivouacSignature) {
      bivouacSignature = signature;
      places?.refresh();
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
      // Saut compris (Gregory, 18/12/2026) : par exemple le segment qui commence une étape.
      for (const other of Track.SEGMENT_MODES.filter((m) => m !== current().segments[index - 1].mode)) {
        buttons.push(menuButton(other, MODE_KEYS.point[other], () => commit(Track.setSegmentMode(current(), index - 1, other))));
      }
    }
    // Lot 7 (A-41) : bivouac, fin d'étape sans bivouac ou point simple, sur tout point (décision
    // de Gregory, 15/12/2026). Le menu propose les deux autres états que l'état actuel.
    const stop = current().waypoints[index].stop ?? null;
    if (stop !== 'bivouac') buttons.push(menuButton('bivouac', 'track.point.toBivouac', () => toBivouac(index)));
    if (stop !== 'end') buttons.push(menuButton('end', 'track.point.toEnd', () => commit(Track.setStop(current(), index, 'end'))));
    if (stop) buttons.push(menuButton('plain', 'track.point.toPlain', () => commit(Track.setStop(current(), index, null))));
    buttons.push(menuButton('trash', 'track.point.delete', () => commit(Track.removePoint(current(), index)), 'track-menu__button--danger'));
    openMenu(latlng, buttons);
  }

  // Convertir un point en bivouac ouvre une fiche vide (décisions de Gregory, 18/12/2026) : le nom
  // est obligatoire et rien n'est créé avant « Enregistrer » ; fermer la fiche annule (N4). Créé, le
  // bivouac devient l'arrêt du point. Un bivouac existant à moins de 50 m est repris à la place, même
  // encore caché d'un autre (N7) : le point le rejoint après l'enregistrement.
  function toBivouac(index) {
    const w = current().waypoints[index];
    if (!w || !places) return;
    const hikeId = hike?.id;
    places.createForTrack({ lat: w.lat, lon: w.lon }, (bivouac) => {
      if (!history || hike?.id !== hikeId) return;
      // Le point a pu changer de rang pendant que la fiche était ouverte : retrouvé par sa position.
      const at = current().waypoints.findIndex((p) => p.lat === w.lat && p.lon === w.lon && p.stop !== 'bivouac');
      if (at < 0) return;
      bivouacInfo.set(bivouac.id, { name: bivouac.name, canMove: Boolean(bivouac.canMove), otherHikes: 0 });
      commit(Track.setStop(current(), at, 'bivouac', bivouac.id));
    });
  }

  // Après l'enregistrement : un point de bivouac rejoint la position de son bivouac quand le serveur
  // en a repris un existant (moins de 50 m) ou n'a pas pu le déplacer (bivouac verrouillé).
  function snapToBivouacs(bivouacs) {
    const positions = new Map((bivouacs ?? []).map((b) => [b.id, b]));
    let next = current();
    next.waypoints.forEach((w, i) => {
      if (w.stop !== 'bivouac') return;
      const b = positions.get(resolve(w.bivouac));
      if (b && (b.lat !== w.lat || b.lon !== w.lon)) next = Track.movePoint(next, i, { lat: b.lat, lon: b.lon });
    });
    if (next !== current()) commit(next);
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
    const buttons = [
      menuButton('insert', 'track.segment.insert', () => commit(Track.insertPoint(current(), index, toPoint(latlng)))),
      ...Track.SEGMENT_MODES.filter((m) => m !== seg.mode).map((other) => menuButton(other, MODE_KEYS.segment[other], () => commit(Track.setSegmentMode(current(), index, other)))),
    ];
    openMenu(latlng, buttons);
  }

  // ---- Gestes sur la carte ------------------------------------------------------------------

  // A-11 : toucher la carte ajoute un point à la fin. Un toucher qui ferme un menu n'ajoute rien.
  map.on('preclick', () => {
    menuWasOpen = Boolean(menu && map.hasLayer(menu));
  });
  map.on('click', (e) => {
    // Lot 8 : un toucher qui place un bivouac isolé ou un POI n'ajoute pas de point.
    if (!editing || !history || justDragged() || places?.takesMapClick()) return;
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
    moveWaypoint(e.vertex.getIndex(), toPoint(e.vertex.getLatLng()));
  });
  map.on('editable:vertex:click', (e) => {
    if (e.layer !== control) return;
    e.cancel();
    openPointMenu(e.vertex.getIndex(), e.vertex.getLatLng());
  });

  // ---- Barre d'outils -----------------------------------------------------------------------

  function setEditing(on) {
    editing = on && !readOnly();
    closeMenu();
    renderTrack();
    notifyState();
  }

  // Randonnée ouverte et mode édition, pour les traces de la zone visible (hike-traces.js).
  function notifyState() {
    onStateChange?.({ openId: hike?.id ?? null, editing, following, distance: follower.distance });
  }

  // ---- Suivre (lot C1-4, C-20) --------------------------------------------------------------

  $('track-follow').addEventListener('click', async () => {
    if (!hike || !canFollow()) return;
    const { id } = hike;
    $('track-follow').disabled = true;
    await flush(); // en échec (réseau perdu), l'enregistrement est retenté pendant le suivi
    const goOn = dirty || (hike?.id === id && (await beforeFollow({ id, title: hike.title })));
    $('track-follow').disabled = false;
    if (!goOn || hike?.id !== id || editing) return;
    closeMenu();
    following = true;
    follower = createTrackFollower();
    placed = null;
    renderTrack();
    renderReviews();
    notifyState();
  });

  function stopFollowing() {
    following = false;
    follower = createTrackFollower();
    renderTrack();
    renderReviews();
    notifyState();
    // Segments restés à calculer pendant le suivi.
    if (!readOnly() && Track.pendingSegments(current()).length) {
      processRoutes();
      scheduleSave();
    }
  }

  $('track-edit').addEventListener('click', () => setEditing(!editing));
  $('track-profile-toggle').addEventListener('click', () => {
    profileVisible = !profileVisible;
    renderToolbar();
    // Le graphique prend la largeur de la barre une fois visible.
    if (profileVisible) renderTrack();
  });
  $('track-close').addEventListener('click', async () => {
    if (!following) close();
    else if (await beforeStop()) stopFollowing();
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

  // La barre (et le profil qu'elle contient) couvre le bas de la carte, le panneau flottant sa
  // gauche (ordinateur, iPad) ou son bas (tiroir du téléphone) : la trace se place dans le reste.
  function fitOptions() {
    const bar = $('track-toolbar').offsetHeight;
    const { left = 0, right = 0, bottom = 0 } = covered();
    return { paddingTopLeft: [40 + left, 40], paddingBottomRight: [40 + right, 40 + Math.max(bar, bottom)], maxZoom: 15 };
  }

  function fit() {
    const bounds = trackLayer.getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, fitOptions());
  }

  // Centre la trace dans la partie visible de la carte, sans changer le zoom ; plus grande que cette
  // partie, elle est cadrée en entier (zoom arrière) (demandes de Gregory, 23/12/2026).
  function center() {
    const bounds = trackLayer.getBounds();
    if (!bounds.isValid()) return;
    const { paddingTopLeft: [left, top], paddingBottomRight: [right, bottom] } = fitOptions();
    const size = map.getSize();
    const box = L.bounds([map.latLngToContainerPoint(bounds.getNorthWest()), map.latLngToContainerPoint(bounds.getSouthEast())]);
    if (box.getSize().x > size.x - left - right || box.getSize().y > size.y - top - bottom) {
      fit();
      return;
    }
    map.panBy(box.getCenter().subtract([(left + size.x - right) / 2, (top + size.y - bottom) / 2]));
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
    following = false;
    follower = createTrackFollower();
    placed = null;
    trackPoints = [];
    farLine.remove();
    $('track-progress').hidden = true;
    closeMenu();
    routeCache.clear();
    routingDown = false;
    trackLayer.clearLayers();
    endsLayer.clearLayers();
    stageLayer.clearLayers();
    places?.setHidden([]);
    keyMap.clear();
    bivouacInfo.clear();
    stageList = [];
    stagesPanel.clear();
    renderReviews();
    renderControl();
    profile.clear();
    $('track-toolbar').hidden = true;
    $('track-crosshair').hidden = true;
    crosshair = false;
    map.getContainer().classList.remove('is-track-editing');
    notifyState();
    if (!silent) onClose?.();
  }

  // fullHike : forme complète renvoyée par GET /api/hikes/:id. fit: 'center' : la carte est centrée
  // sur la trace, sans zoom sauf si elle dépasse de l'écran (randonnée touchée sur la carte, demande de Gregory,
  // 23/12/2026) ; false : la carte ne bouge pas (randonnée rechargée).
  // keepEditing : garder le mode courant (randonnée rechargée après l'ajout d'un GPX en étape).
  // keepProfile : garder le profil affiché ou caché (même randonnée rechargée) ; sinon il est caché.
  // discard : la trace ouverte est remplacée sans enregistrer ce qui restait.
  // follow : ouverte en mode « suivre » (reprise au lancement) ; distance : dernière place connue.
  async function open(fullHike, { follow = false, distance = null, fit: fitMap = true, keepEditing = false, keepProfile = keepEditing, discard = false } = {}) {
    const wasEditing = editing;
    if (hike) await close({ silent: true, discard });
    hike = {
      id: fullHike.id,
      title: fullHike.title,
      owner: fullHike.owner,
      mine: fullHike.mine,
      canEdit: fullHike.canEdit,
      favorite: fullHike.favorite,
      author: fullHike.author,
      ...publicFields(fullHike),
    };
    following = follow && canFollow() && fullHike.segments?.length > 0;
    follower = createTrackFollower(following ? distance : null);
    placed = null;
    storeBivouacs(fullHike.bivouacs);
    bivouacSignature = JSON.stringify((fullHike.bivouacs ?? []).map((b) => [b.id, b.lat, b.lon, b.name]));
    // Lot 7 : un bivouac déplacé depuis une autre randonnée : le point de passage le rejoint, ses segments sont recalculés et la trace réenregistrée.
    let initial = Track.fromHike(fullHike);
    const positions = new Map((fullHike.bivouacs ?? []).map((b) => [b.id, b]));
    let snapped = false;
    initial.waypoints.forEach((w, i) => {
      const b = !readOnly() && w.stop === 'bivouac' ? positions.get(w.bivouac) : null;
      if (b && (b.lat !== w.lat || b.lon !== w.lon)) {
        initial = Track.movePoint(initial, i, { lat: b.lat, lon: b.lon });
        snapped = true;
      }
    });
    // Point hors sentier enregistré sans ligne droite (avant cette règle) : relié, puis réenregistré.
    const linked = readOnly() ? initial : Track.linkPoints(initial);
    if (linked !== initial) {
      initial = linked;
      snapped = true;
    }
    history = Track.createHistory(initial);
    // Randonnée vide : directement en édition (exception à A-26, décision de Gregory, 14/12/2026).
    editing = !readOnly() && ((keepEditing && wasEditing) || fullHike.waypoints.length === 0);
    if (!keepProfile) profileVisible = false;
    saveState = 'saved';
    dirty = false;
    $('track-toolbar').hidden = false;
    renderTrack();
    renderReviews();
    if (fitMap === 'center') center();
    else if (fitMap) fit();
    notifyState();
    processRoutes();
    if (snapped) scheduleSave();
  }

  return {
    open,
    close,
    flush,
    // Rien à enregistrer (avant de recharger la page).
    isSaved: () => !hike || (!dirty && !saving),
    // Recadre la trace ouverte dans la partie visible de la carte (panneau des étapes ouvert).
    fit() {
      if (hike) fit();
    },
    // Titre, description ou visibilité changés (menu ⋯ des listes) : barre et fiche à jour.
    changed(saved) {
      if (hike?.id !== saved.id) return;
      hike = { ...hike, title: saved.title, ...publicFields(saved) };
      renderToolbar();
      renderSheetHead();
      renderReviews();
      // Trace vidée, refusée tant que la randonnée était publique : enregistrable maintenant.
      if (dirty && saved.visibility === 'private') {
        onClearMessage?.('track.publicEmpty');
        scheduleSave();
      }
    },
    bivouacChanged,
    // Position GPS changée.
    positionChanged() {
      if (following) renderPlace();
    },
    // Favori ajouté ou retiré depuis « Mes enregistrements ».
    favoriteChanged,
    get openHikeId() {
      return hike?.id ?? null;
    },
    relocalize() {
      if (hike) {
        renderToolbar();
        profile.update(current().segments);
        renderStages();
        reviewSection.relocalize();
      }
      if (menu) closeMenu();
    },
  };
}
