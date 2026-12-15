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

import { api } from './api.js';

const L = window.L;

export const TRACES_MIN_ZOOM = 12;
const LOAD_DELAY_MS = 300;
const PANE = 'hikeTraces';

const isCoarsePointer = () => window.matchMedia('(pointer: coarse)').matches;

// mapView : carte (map.js). onOpen(id) : ouvrir la randonnée sans recadrer. onUnauthorized() :
// jeton refusé. onMessage(key) : message global. isBusy() : vrai si un toucher de la carte sert à
// autre chose (placer un bivouac ou un POI).
// holdAutoOpen() : vrai si l'ouverture automatique doit attendre (« Mes bivouacs et POI » affiché).
export function setupHikeTraces({ mapView, onOpen, onUnauthorized, onMessage, isBusy = () => false, holdAutoOpen = () => false }) {
  const { map } = mapView;
  // Sous la trace ouverte (overlayPane, 400) et les marqueurs, au-dessus des fonds.
  map.createPane(PANE).style.zIndex = 390;
  const renderer = L.svg({ pane: PANE, padding: 0.5 });
  const layer = L.layerGroup().addTo(map);

  let active = false; // utilisateur connecté, application affichée
  let items = []; // [{ id, title, line }] de la zone visible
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

  function schedule() {
    clearTimeout(timer);
    if (!active) return;
    // Sous le seuil : plus rien d'affiché, et l'ouverture automatique est réarmée.
    if (map.getZoom() < TRACES_MIN_ZOOM) {
      request += 1;
      clear();
      armed = true;
      return;
    }
    timer = setTimeout(load, LOAD_DELAY_MS);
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

  function render() {
    layer.clearLayers();
    if (!active) return;
    for (const hike of items) {
      if (hike.id === openId) continue; // dessinée par l'éditeur
      const latlngs = hike.line.map(([lon, lat]) => [lat, lon]);
      const line = L.polyline(latlngs, { pane: PANE, renderer, className: 'hike-trace', interactive: false });
      line.addTo(layer);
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
      else render();
    },
    // Une randonnée a changé (créée, renommée, supprimée) : la zone est rechargée.
    refresh() {
      schedule();
    },
  };
}
