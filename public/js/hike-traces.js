// Traces des randonnées de la zone visible (demande de Gregory, 15/12/2026).
//
// Décisions de Gregory (15/12/2026) :
//   - à partir du zoom 12, la carte montre les traces des randonnées dont une partie passe dans la
//     zone visible : les siennes, celles de tous pour l'administrateur ;
//   - toucher une trace OUVRE la randonnée (barre du bas complète) et la centre, sans changer le zoom
//     (demande de Gregory, 23/12/2026 ; avant, la carte ne bougeait pas) ;
//   - zoomer ne sélectionne AUCUNE trace et ne touche pas au panneau : l'ouverture automatique de
//     la première trace apparue (15/12/2026) est retirée (demande de Gregory, 18/12/2026) ;
//   - les autres traces restent visibles et touchables quand une randonnée est ouverte.
// Validé par Gregory (15/12/2026) : traces en violet vif (noir translucide d'abord,
// jugé trop discret) sous la trace ouverte (bleue),
// bleues au survol, titre en info-bulle ; en édition, elles restent visibles mais ne se touchent
// plus (le toucher ajoute un point, comme ailleurs sur la carte).
//
// Sous le zoom 12, une ICÔNE au point de départ de chaque randonnée signale qu'il y a quelque chose
// à cet endroit (demande de Gregory, 17/12/2026) ; elle disparaît dès que la trace s'affiche.
// Icône au DÉPART (décision de Gregory, 17/12/2026). Les icônes proches se regroupent, avec les
// bivouacs et POI, en une icône qui donne le nombre de chaque sorte ; la toucher les écarte en
// éventail, et chacune se touche ensuite (décisions de Gregory, 17/12/2026 ; marker-groups.js).
// Validé par Gregory (17/12/2026) : icône violette (couleur des traces) ; toucher l'icône ouvre la randonnée, centrée sans
// changer le zoom comme une trace (demande de Gregory, 23/12/2026, qui remplace le cadrage en entier), sauf choisie dans
// un éventail : cadrée en entier (demande de Gregory, 23/12/2026) ; pas d'icône pour
// la randonnée ouverte (sa trace est déjà dessinée) ; en édition, visibles mais non touchables.
//
// À partir du zoom 12, chaque trace montre aussi son DÉPART et son ARRIVÉE (demande de Gregory,
// 18/12/2026) : deux pastilles, verte au départ et noire à l'arrivée (couleurs de la randonnée
// ouverte), ou UNE seule pastille, mi-verte mi-noire, quand les deux sont à moins de
// SAME_PLACE_METERS (boucle). Plus petites que celles de la randonnée ouverte, et non touchables
// (le toucher passe à la trace).

//
// Lot B2 (B-15, décision de Gregory, 18/12/2026) : les randonnées PUBLIQUES des autres s'affichent
// aussi, en bleu-gris (traces et icônes) ; les toucher ouvre leur fiche publique, en lecture. Le filtre
// « Créés par moi » du panneau les cache.

import { api } from './api.js';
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

// mapView : carte (map.js). onOpen(id, { fanned }) : ouvrir la randonnée, centrée sans changer le zoom, ou
// cadrée en entier si son icône était écartée en éventail (fanned). onUnauthorized() :
// jeton refusé. onMessage(key) : message global. isBusy() : vrai si un toucher de la carte sert à
// autre chose (placer un bivouac ou un POI).
// markerGroup : groupe d'icônes commun (marker-groups.js).
// onLimitOver() : la limite des appels d'un visiteur (429), signalée par onMessage, est passée.
// onItems() : randonnées de la zone rechargées (liste du panneau « Sur la carte », 19/12/2026).
export function setupHikeTraces({ mapView, markerGroup, onOpen, onUnauthorized, onMessage, onLimitOver, onItems, isBusy = () => false }) {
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
      markerGroup.replace(markerObjects, []);
      markerObjects = [];
    },
  };

  let active = false; // utilisateur connecté, application affichée
  let items = []; // [{ id, title, line }] de la zone visible
  let markers = []; // [{ id, title, point }] sous le zoom 12
  let openId = null;
  let editing = false;
  let following = false; // mode « suivre » (C-20) : aucune autre randonnée sur la carte
  let timer = null;
  let request = 0;
  let truncatedShown = false;
  let limited = false; // dernière demande refusée par la limite des visiteurs (429)
  let shown = true; // filtre du panneau « Sur la carte » : randonnées montrées sur la carte
  let ranges = {}; // étapes, distance, D+ : paramètres « min,max » de l'API
  let mineOnly = false; // « Créés par moi » : seulement les miennes
  const matches = (hike) => shown && (!mineOnly || hike.mine);
  const otherClass = (hike, base) => (hike.mine ? '' : ` ${base}--other`);

  // Filtré par le serveur : la limite du nombre de randonnées ne compte que celles qui correspondent.
  const query = (extra = {}) => new URLSearchParams({ bbox: mapView.bboxParam(), ...ranges, ...extra });

  function clear() {
    items = [];
    layer.clearLayers();
    onItems?.();
  }

  function clearMarkers() {
    markers = [];
    markerLayer.clearLayers();
    onItems?.();
  }

  function schedule() {
    clearTimeout(timer);
    if (!active || following) return;
    // Sous le seuil : plus de traces, les icônes de départ à la place. Celles des traces déjà là sont
    // montrées aussitôt : rien ne disparaît si la réponse tarde ou manque (visiteur à la limite des
    // appels, demande de Gregory, 23/12/2026).
    if (map.getZoom() < TRACES_MIN_ZOOM) {
      request += 1;
      if (items.length) {
        markers = items.filter((hike) => hike.line?.length).map(({ line, ...hike }) => ({ ...hike, point: line[0] }));
        clear();
        renderMarkers();
      }
      timer = setTimeout(loadMarkers, LOAD_DELAY_MS);
      return;
    }
    // Au-dessus : les icônes restent jusqu'à l'arrivée des traces.
    request += 1;
    timer = setTimeout(load, LOAD_DELAY_MS);
  }

  // Limite des appels d'un visiteur atteinte : ce qui est affiché reste, et la zone se recharge seule
  // dès que le serveur l'accepte.
  function waitForLimit(res) {
    limited = true;
    onMessage(`error.${res.code}`, 'error');
    clearTimeout(timer);
    timer = setTimeout(schedule, res.retryAfter);
  }

  function limitOver() {
    if (limited) onLimitOver?.();
    limited = false;
  }

  async function loadMarkers() {
    if (!active || map.getZoom() >= TRACES_MIN_ZOOM) return;
    const current = (request += 1);
    const res = await api('GET', `/hikes?${query({ markers: '1' })}`);
    if (current !== request || !active) return;
    if (res.status === 401) return onUnauthorized();
    if (res.status === 429) return waitForLimit(res);
    if (!res.ok) return;
    limitOver();
    markers = res.data.hikes;
    renderMarkers();
    onItems?.();
  }

  function renderMarkers() {
    markerLayer.clearLayers();
    // En édition, icônes et groupes laissent passer le toucher vers la carte (ajout d'un point).
    map.getContainer().classList.toggle('hike-markers-inert', editing);
    if (!active || !shown) return;
    const list = [];
    for (const hike of markers) {
      if (!matches(hike)) continue;
      if (hike.id === openId) continue; // sa trace est dessinée par l'éditeur
      const icon = L.divIcon({ className: `hike-marker${otherClass(hike, 'hike-marker')}`, html: MARKER_SVG, iconSize: [MARKER_SIZE, MARKER_SIZE] });
      const [lon, lat] = hike.point;
      // En édition, le toucher sert à ajouter un point : l'icône ne le prend pas.
      const marker = L.marker([lat, lon], { group: 'hike', icon, interactive: !editing, keyboard: !editing, title: editing ? '' : hike.title, bubblingMouseEvents: true });
      if (!editing) {
        marker.on('click', (e) => {
          if (isBusy()) return; // le toucher continue vers la carte (placer un bivouac ou un POI)
          L.DomEvent.stop(e);
          onOpen(hike.id, { fanned: markerGroup.isFanned(marker) });
        });
      }
      list.push(marker);
    }
    markerGroup.replace([], list);
    markerObjects = list;
  }

  async function load() {
    if (!active || map.getZoom() < TRACES_MIN_ZOOM) return;
    const current = (request += 1);
    const res = await api('GET', `/hikes?${query()}`);
    if (current !== request || !active) return; // une demande plus récente est partie
    if (res.status === 401) return onUnauthorized();
    if (res.status === 429) return waitForLimit(res);
    if (!res.ok) return; // couche d'aide : sans elle, le reste continue
    limitOver();
    items = res.data.hikes;
    clearMarkers();
    if (res.data.truncated && !truncatedShown) onMessage('traces.truncated');
    truncatedShown = res.data.truncated;
    render();
    onItems?.();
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
    if (!active || !shown) return;
    for (const hike of items) {
      if (!matches(hike)) continue;
      if (hike.id === openId) continue; // dessinée par l'éditeur
      const latlngs = hike.line.map(([lon, lat]) => [lat, lon]);
      const line = L.polyline(latlngs, { pane: PANE, renderer, className: `hike-trace${otherClass(hike, 'hike-trace')}`, interactive: false });
      line.addTo(layer);
      addEnds(hike.line);
      if (editing) continue;
      // Trait large et transparent pour toucher la trace facilement.
      const hit = L.polyline(latlngs, { pane: PANE, renderer, className: 'hike-trace-hit', weight: isCoarsePointer() ? 24 : 14, opacity: 0 });
      // Un élément, jamais une chaîne : Leaflet lit une chaîne comme du HTML.
      const label = document.createElement('span');
      label.textContent = hike.title;
      hit.bindTooltip(label, { sticky: true, direction: 'top', className: 'hike-trace-tooltip' });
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
      schedule();
    },
    reset() {
      active = false;
      clearTimeout(timer);
      request += 1;
      openId = null;
      editing = false;
      following = false;
      truncatedShown = false;
      limited = false;
      clear();
      clearMarkers();
    },
    // Randonnée ouverte (ou null), modes édition et « suivre », dits par l'éditeur.
    setState({ openId: id, editing: on, following: alone = false }) {
      const closed = openId && !id;
      if (id === openId && on === editing && alone === following) return;
      const followChanged = alone !== following;
      openId = id;
      editing = on;
      following = alone;
      if (followChanged) {
        request += 1; // réponse encore attendue : ignorée
        clear();
        clearMarkers();
        schedule();
        return;
      }
      // Fermée : sa trace a pu changer, la zone est rechargée.
      if (closed) schedule();
      else {
        render();
        renderMarkers();
      }
    },
    // Filtre du panneau « Sur la carte » (19/12/2026) : traces et icônes montrées ou cachées.
    // mineOnly : seulement les miennes.
    setShown(on, { mineOnly: own = false } = {}) {
      if (on === shown && own === mineOnly) return;
      shown = on;
      mineOnly = own;
      render();
      renderMarkers();
    },
    // Filtres étapes, distance, D+ du panneau (Gregory, 22/12/2026) : la zone est rechargée.
    setRanges(params) {
      ranges = params;
      schedule();
    },
    // Randonnées de la zone (traces, ou icônes de départ sous le zoom 12), celle qui est
    // ouverte comprise (demande de Gregory, 23/12/2026).
    list() {
      const source = items.length ? items : markers; // jamais les deux à la fois
      return source.map(({ id, title, mine, author, distance, ascent, stageCount }) => ({ id, title, mine, author, distance, ascent, stageCount }));
    },
    // Une randonnée a changé (créée, renommée, supprimée) : la zone est rechargée.
    refresh() {
      schedule();
    },
  };
}
