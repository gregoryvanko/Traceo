// Traces des randonnées de la zone visible (demande de Gregory, 15/12/2026).
//
// Décisions de Gregory (15/12/2026) :
//   - à partir du zoom 12, la carte montre les traces des randonnées dont une partie passe dans la
//     zone visible : les siennes, celles de tous pour l'administrateur ;
//   - toucher une trace OUVRE la randonnée (barre du bas complète), sans recadrer la carte ;
//   - en arrivant au zoom 12, la PREMIÈRE trace APPARUE À L'ÉCRAN s'ouvre toute seule (ex æquo :
//     la plus ancienne créée), une seule fois : après ×, rien ne se rouvre avant de repasser sous
//     le zoom 12 ; rien ne s'ouvre pendant l'édition ;
//   - les autres traces restent visibles et touchables quand une randonnée est ouverte.
// Validé par Gregory (15/12/2026) : traces en violet vif (noir translucide d'abord,
// jugé trop discret) sous la trace ouverte (bleue),
// bleues au survol, titre en info-bulle ; en édition, elles restent visibles mais ne se touchent
// plus (le toucher ajoute un point, comme ailleurs sur la carte). L'ouverture automatique referme
// le panneau comme une ouverture depuis la liste, sauf qu'elle attend tant que « Mes bivouacs et
// POI » est affiché.
// Au lancement de l'application, rien ne s'ouvre tout seul, même si la carte reprend une vue au
// zoom 12 ou plus : l'ouverture automatique attend le passage du zoom 12 (décision de Gregory,
// 15/12/2026 ; « Mes randonnées » reste l'écran d'arrivée, LP-12).
//
// Sous le zoom 12, une ICÔNE au point de départ de chaque randonnée signale qu'il y a quelque chose
// à cet endroit (demande de Gregory, 17/12/2026) ; elle disparaît dès que la trace s'affiche.
// Icône au DÉPART (décision de Gregory, 17/12/2026). Les icônes proches se regroupent, avec les
// bivouacs et POI, en une icône qui donne le nombre de chaque sorte ; la toucher les écarte en
// éventail, et chacune se touche ensuite (décisions de Gregory, 17/12/2026 ; marker-groups.js).
// Validé par Gregory (17/12/2026) : icône violette (couleur des traces) ; toucher l'icône ouvre la randonnée cadrée en entier, comme depuis la liste ; pas d'icône pour
// la randonnée ouverte (sa trace est déjà dessinée) ; en édition, visibles mais non touchables.
//
// À partir du zoom 12, chaque trace montre aussi son DÉPART et son ARRIVÉE (demande de Gregory,
// 18/12/2026) : deux pastilles, verte au départ et noire à l'arrivée (couleurs de la randonnée
// ouverte), ou UNE seule pastille, mi-verte mi-noire, quand les deux sont à moins de
// SAME_PLACE_METERS (boucle). Plus petites que celles de la randonnée ouverte, et non touchables
// (le toucher passe à la trace).

import { api } from './api.js';
import { replaceMarkers } from './marker-groups.js';
import { haversine } from './track-stats.js';

const L = window.L;

export const TRACES_MIN_ZOOM = 12;
const LOAD_DELAY_MS = 300;
const PANE = 'hikeTraces';
const MARKER_SIZE = 28;
// Départ et arrivée plus proches que cette distance : une seule pastille (boucle).
export const SAME_PLACE_METERS = 50;
const END_SIZE = 12;
// Chemin entre deux points (départ, arrivée) : icône des randonnées sous le zoom 12.
const MARKER_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">'
  + '<circle cx="6" cy="19" r="2.5" fill="currentColor"/><circle cx="18" cy="5" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/>'
  + '<path d="M8.5 19h8a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

const isCoarsePointer = () => window.matchMedia('(pointer: coarse)').matches;

// mapView : carte (map.js). onOpen(id, { fit }) : ouvrir la randonnée, sans recadrer sauf fit. onUnauthorized() :
// jeton refusé. onMessage(key) : message global. isBusy() : vrai si un toucher de la carte sert à
// autre chose (placer un bivouac ou un POI).
// markerGroup : groupe d'icônes commun (marker-groups.js).
// holdAutoOpen() : vrai si l'ouverture automatique doit attendre (« Mes bivouacs et POI » affiché).
export function setupHikeTraces({ mapView, markerGroup, onOpen, onUnauthorized, onMessage, isBusy = () => false, holdAutoOpen = () => false }) {
  const { map } = mapView;
  // Sous la trace ouverte (overlayPane, 400) et les marqueurs, au-dessus des fonds.
  map.createPane(PANE).style.zIndex = 390;
  const renderer = L.svg({ pane: PANE, padding: 0.5 });
  const layer = L.layerGroup().addTo(map);
  // Icônes dans le groupe commun aux bivouacs et POI (marker-groups.js) : on n'y retire que les
  // siennes.
  let markerObjects = [];
  const markerLayer = {
    clearLayers() {
      replaceMarkers(markerGroup, markerObjects, []);
      markerObjects = [];
    },
  };

  let active = false; // utilisateur connecté, application affichée
  let items = []; // [{ id, title, line }] de la zone visible
  let markers = []; // [{ id, title, point }] sous le zoom 12
  const seen = new Map(); // id → rang d'apparition à l'écran (« la première apparue »)
  let seenCounter = 0;
  let openId = null;
  let editing = false;
  let armed = true; // ouverture automatique possible (réarmée sous le zoom 12)
  let timer = null;
  let request = 0;
  let truncatedShown = false;

  function bboxParam() {
    const b = map.getBounds();
    const clamp = (v, max) => Math.max(-max, Math.min(max, v));
    return [clamp(b.getWest(), 180), clamp(b.getSouth(), 90), clamp(b.getEast(), 180), clamp(b.getNorth(), 90)].map((v) => v.toFixed(5)).join(',');
  }

  function clear() {
    items = [];
    seen.clear();
    layer.clearLayers();
  }

  function clearMarkers() {
    markers = [];
    markerLayer.clearLayers();
  }

  function schedule() {
    clearTimeout(timer);
    if (!active) return;
    // Sous le seuil : plus rien d'affiché, et l'ouverture automatique est réarmée.
    if (map.getZoom() < TRACES_MIN_ZOOM) {
      request += 1;
      clear();
      armed = true;
      timer = setTimeout(loadMarkers, LOAD_DELAY_MS);
      return;
    }
    clearMarkers();
    timer = setTimeout(load, LOAD_DELAY_MS);
  }

  async function loadMarkers() {
    if (!active || map.getZoom() >= TRACES_MIN_ZOOM) return;
    const current = (request += 1);
    const res = await api('GET', `/hikes?bbox=${bboxParam()}&markers=1`);
    if (current !== request || !active) return;
    if (res.status === 401) return onUnauthorized();
    if (!res.ok) return;
    markers = res.data.hikes;
    renderMarkers();
  }

  function renderMarkers() {
    markerLayer.clearLayers();
    // En édition, icônes et groupes laissent passer le toucher vers la carte (ajout d'un point).
    map.getContainer().classList.toggle('hike-markers-inert', editing);
    if (!active) return;
    const list = [];
    const icon = L.divIcon({ className: 'hike-marker', html: MARKER_SVG, iconSize: [MARKER_SIZE, MARKER_SIZE] });
    for (const hike of markers) {
      if (hike.id === openId) continue; // sa trace est dessinée par l'éditeur
      const [lon, lat] = hike.point;
      // En édition, le toucher sert à ajouter un point : l'icône ne le prend pas.
      const marker = L.marker([lat, lon], { group: 'hike', icon, interactive: !editing, keyboard: !editing, title: editing ? '' : hike.title, bubblingMouseEvents: true });
      if (!editing) {
        marker.on('click', (e) => {
          if (isBusy()) return; // le toucher continue vers la carte (placer un bivouac ou un POI)
          L.DomEvent.stop(e);
          onOpen(hike.id, { fit: true });
        });
      }
      list.push(marker);
    }
    replaceMarkers(markerGroup, [], list);
    markerObjects = list;
  }

  async function load() {
    if (!active || map.getZoom() < TRACES_MIN_ZOOM) return;
    const current = (request += 1);
    const res = await api('GET', `/hikes?bbox=${bboxParam()}`);
    if (current !== request || !active) return; // une demande plus récente est partie
    if (res.status === 401) return onUnauthorized();
    if (!res.ok) return; // couche d'aide : sans elle, le reste continue
    items = res.data.hikes;
    // Rang d'apparition : les nouvelles à la suite, dans l'ordre de la réponse (plus anciennes
    // créées d'abord) ; une trace sortie de l'écran puis revenue compte comme nouvelle.
    const ids = new Set(items.map((h) => h.id));
    for (const id of [...seen.keys()]) if (!ids.has(id)) seen.delete(id);
    for (const h of items) if (!seen.has(h.id)) seen.set(h.id, (seenCounter += 1));
    if (res.data.truncated && !truncatedShown) onMessage('traces.truncated');
    truncatedShown = res.data.truncated;
    render();
    autoOpen();
  }

  function autoOpen() {
    // Retenue (Mes bivouacs et POI affiché) : reste armée, et partira au prochain déplacement.
    if (!armed || openId || editing || isBusy() || holdAutoOpen() || items.length === 0) return;
    armed = false;
    const first = items.reduce((a, b) => (seen.get(b.id) < seen.get(a.id) ? b : a));
    onOpen(first.id);
  }

  // Départ et arrivée d'une trace ([lon, lat]) : deux pastilles, ou une seule pour une boucle.
  // Marqueurs non touchables (le toucher passe à la trace), dans la couche des traces.
  function addEnds(points) {
    if (!points?.length) return;
    const start = points[0];
    const end = points[points.length - 1];
    const dot = ([lon, lat], kind) => L.marker([lat, lon], {
      pane: PANE,
      icon: L.divIcon({ className: `hike-trace-end hike-trace-end--${kind}`, iconSize: [END_SIZE, END_SIZE] }),
      interactive: false,
      keyboard: false,
      // Au-dessus des traits de la même couche (sinon l'ordre suit la latitude et peut passer dessous).
      zIndexOffset: 100000,
    }).addTo(layer);
    if (haversine(start, end) < SAME_PLACE_METERS) return dot(start, 'loop');
    dot(start, 'start');
    dot(end, 'finish');
  }

  function render() {
    layer.clearLayers();
    if (!active) return;
    for (const hike of items) {
      if (hike.id === openId) continue; // dessinée par l'éditeur
      const latlngs = hike.line.map(([lon, lat]) => [lat, lon]);
      const line = L.polyline(latlngs, { pane: PANE, renderer, className: 'hike-trace', interactive: false });
      line.addTo(layer);
      addEnds(hike.line);
      if (editing) continue;
      // Trait large et transparent pour toucher la trace facilement.
      const hit = L.polyline(latlngs, { pane: PANE, renderer, className: 'hike-trace-hit', weight: isCoarsePointer() ? 24 : 14, opacity: 0 });
      hit.bindTooltip(hike.title, { sticky: true, direction: 'top', className: 'hike-trace-tooltip' });
      hit.on('mouseover', () => line.getElement()?.classList.add('is-hover'));
      hit.on('mouseout', () => line.getElement()?.classList.remove('is-hover'));
      hit.on('click', (e) => {
        if (isBusy()) return; // le toucher continue vers la carte (placer un bivouac ou un POI)
        L.DomEvent.stop(e);
        if (hike.id !== openId) onOpen(hike.id);
      });
      hit.addTo(layer);
    }
  }

  map.on('moveend', schedule);

  return {
    start() {
      active = true;
      armed = map.getZoom() < TRACES_MIN_ZOOM;
      schedule();
    },
    reset() {
      active = false;
      clearTimeout(timer);
      request += 1;
      openId = null;
      editing = false;
      truncatedShown = false;
      clear();
      clearMarkers();
    },
    // Randonnée ouverte (ou null) et mode édition, dits par l'éditeur.
    setState({ openId: id, editing: on }) {
      const closed = openId && !id;
      if (id) armed = false; // une randonnée ouverte, même depuis la liste, désarme l'ouverture auto
      if (id === openId && on === editing) return;
      openId = id;
      editing = on;
      // Fermée : sa trace a pu changer, la zone est rechargée.
      if (closed) schedule();
      else {
        render();
        renderMarkers();
      }
    },
    // Une randonnée a changé (créée, renommée, supprimée) : la zone est rechargée.
    refresh() {
      schedule();
    },
  };
}
