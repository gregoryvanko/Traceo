// Carte de l'application (lot 3) : Leaflet, chargé en script classique (variable globale L)
// depuis /vendor/leaflet, servi par Express à partir de node_modules (pas de build, pas de CDN).
//
// - A-01 : carte navigable, zoom, plein écran (repli sans l'API Fullscreen, ex. iPhone).
// - Vue reprise à l'ouverture (centre et zoom mémorisés dans le navigateur).
// - A-04 / H-25 : quatre fonds, OSM standard (défaut), OpenTopoMap, satellite (Esri World Imagery) et
//   « Randonnée », vectoriel (OpenFreeMap, lot C1-2), proposé aux connectés seulement (C-09) ; dernier
//   fond mémorisé dans le navigateur.
// - T-03 : attributions toujours visibles, propres à chaque fond.
// - A-03, C-10, C-11 : position GPS (position.js), suivie tant que l'application est visible. Montrée dès
//   l'ouverture si l'autorisation est déjà donnée, sans déplacer la carte ; sinon au premier appui sur
//   le bouton, qui centre la carte sur elle.
//
// Les textes des contrôles sont traduits ; la carte ne se reconstruit pas à chaque changement de
// langue : seuls les libellés sont mis à jour (relocalize).

import { createPositionWatch } from './position.js';
import { createVectorLayer, isVectorSupported } from './vector-layer.js';

const L = window.L;

const BASE_LAYER_KEY = 'traceo.baseLayer';
const VIEW_KEY = 'traceo.mapView';
// Vue du tout premier lancement : la Belgique. Ensuite, la dernière vue (centre et zoom) est
// reprise, mémorisée dans le navigateur (décision de Gregory, 14/12/2026).
const DEFAULT_VIEW = { center: [50.5, 4.6], zoom: 8 };
// Zoom après « ma position » ou un lieu ponctuel (sommet, refuge).
const POINT_ZOOM = 15;

const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

// Fonds de carte (A-04). Politique d'usage OSM : attribution visible, pas de pré-téléchargement.
// edgeColor : couleur dominante du fond, donnée à la barre d'état de l'application installée sur un
// iPhone ou un iPad (.status-strip de traceo.css) ; opaque.
export const BASE_LAYERS = Object.freeze({
  osm: {
    labelKey: 'map.layer.osm',
    edgeColor: '#f2efe9',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    options: { maxZoom: 19, attribution: `${OSM_ATTRIBUTION} contributors` },
  },
  topo: {
    labelKey: 'map.layer.topo',
    edgeColor: '#f2efe9',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    options: {
      subdomains: 'abc',
      maxZoom: 17,
      attribution: `${OSM_ATTRIBUTION} contributors, SRTM | &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC-BY-SA</a>)`,
    },
  },
  // Photo satellite seule, sans surcouche (décision de Gregory, 14/12/2026). Esri World Imagery,
  // utilisé sans compte ArcGIS : risque de blocage accepté, comme pour OpenTopoMap. Attribution
  // « Powered by Esri » + sources des images, exigée par Esri ; OSM reste cité (T-03 : les traces
  // routées viennent des données OSM). Au-delà du zoom 18, les tuiles sont
  // agrandies (certaines régions n'ont pas d'images plus fines).
  satellite: {
    labelKey: 'map.layer.satellite',
    edgeColor: '#13281a',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    options: {
      maxZoom: 19,
      maxNativeZoom: 18,
      attribution: `Powered by <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a> | Images : Esri, Maxar, Earthstar Geographics, and the GIS User Community | ${OSM_ATTRIBUTION} contributors`,
    },
  },
  // Lot C1-2 : dessiné par le navigateur (vector-layer.js), sans adresse ici.
  vector: { labelKey: 'map.layer.vector', edgeColor: '#ebe7df', membersOnly: true },
});
const DEFAULT_BASE_LAYER = 'osm';

const isAvailable = (id, member) => id !== 'vector' || (member && isVectorSupported());

// member : utilisateur connecté. Un visiteur qui avait choisi le fond « Randonnée » voit le fond par
// défaut ; son choix reste mémorisé pour sa prochaine connexion.
export function readBaseLayer({ member }) {
  try {
    const stored = localStorage.getItem(BASE_LAYER_KEY);
    return Object.hasOwn(BASE_LAYERS, stored) && isAvailable(stored, member) ? stored : DEFAULT_BASE_LAYER;
  } catch {
    return DEFAULT_BASE_LAYER;
  }
}

// onError(), onBack() : fond vectoriel injoignable, puis revenu.
// device : carte gardée sur l'appareil, pour le fond vectoriel.
export function createBaseLayer(id, { lang, onError, onBack, device }) {
  const { url, options } = BASE_LAYERS[id];
  return id === 'vector' ? createVectorLayer({ lang, onError, onBack, device }) : L.tileLayer(url, options);
}

function readView() {
  try {
    const view = JSON.parse(localStorage.getItem(VIEW_KEY));
    const [lat, lon] = view?.center ?? [];
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && Number.isInteger(view.zoom) && view.zoom >= 0 && view.zoom <= 19) return view;
  } catch {
    // Valeur absente ou illisible : vue par défaut.
  }
  return DEFAULT_VIEW;
}

function storeView(map) {
  try {
    const { lat, lng } = map.getCenter();
    localStorage.setItem(VIEW_KEY, JSON.stringify({ center: [Number(lat.toFixed(5)), Number(lng.toFixed(5))], zoom: map.getZoom() }));
  } catch {
    // Pas de mémorisation possible.
  }
}

function storeBaseLayer(id) {
  try {
    localStorage.setItem(BASE_LAYER_KEY, id);
  } catch {
    // Pas de mémorisation possible : le choix vaut pour la page en cours.
  }
}

// Boutons de la carte (zoom, position, plein écran, choix du fond) en bas à droite (demande de
// Gregory, 15/12/2026). Leaflet empile les contrôles d'un coin du bas dans l'ordre inverse de leur
// ajout ; l'ordre affiché est fixé par le CSS (classes map-control--…), pour qu'il ne change pas quand
// le choix du fond est reconstruit (changement de langue).
const CONTROLS_POSITION = 'bottomright';

// Bouton de carte simple (même aspect que les boutons de zoom de Leaflet).
function mapButton({ className, onClick }) {
  const Control = L.Control.extend({
    options: { position: CONTROLS_POSITION },
    onAdd() {
      const bar = L.DomUtil.create('div', `leaflet-bar map-control--${className.replace(/^map-button--/, '')}`);
      const button = L.DomUtil.create('a', `map-button ${className}`, bar);
      button.href = '#';
      button.setAttribute('role', 'button');
      L.DomEvent.disableClickPropagation(bar);
      L.DomEvent.on(button, 'click', (event) => {
        L.DomEvent.preventDefault(event);
        onClick();
      });
      this.button = button;
      return bar;
    },
    setLabel(text) {
      this.button.title = text;
      this.button.setAttribute('aria-label', text);
    },
  });
  return new Control();
}

// container : élément de la carte. t : fonction de traduction.
// onMessage(key, kind) : affiche un message à l'utilisateur (erreur de position…).
// getLanguage() : langue de l'interface (noms du fond vectoriel). isMember() : utilisateur connecté.
// onClearMessage(key) : retire ce message s'il est encore affiché.
// onPosition() : position GPS changée (position.current).
// covered() : pixels de la carte cachés par le panneau et les cartes flottantes, { left, right, bottom } ; la carte reste
// pleine largeur sous le panneau, et ce qu'elle centre doit tomber dans la partie visible.
export function createMap(container, { t, getLanguage, isMember, onMessage, onClearMessage, onPosition, covered = () => ({ left: 0, bottom: 0 }) }) {
  const initialView = readView();
  const map = L.map(container, { zoomControl: false, attributionControl: false }).setView(initialView.center, initialView.zoom);
  map.on('moveend', () => storeView(map));

  // T-03 : attribution toujours visible ; le préfixe Leaflet reste, sans drapeau.
  L.control.attribution({ prefix: '<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>' }).addTo(map);

  const zoom = L.control.zoom({ position: CONTROLS_POSITION }).addTo(map);

  // Fonds de carte.
  let device = null; // carte de la randonnée suivie, gardée sur l'appareil (lot C1-5)
  // Sans réseau, seule cette carte peut s'afficher.
  const isOffered = (id) => (device && !device.isOnline() ? id === 'vector' : isAvailable(id, isMember()));
  const layers = {};
  const layerOf = (id) => {
    layers[id] ??= createBaseLayer(id, {
      lang: getLanguage(),
      device,
      onError: () => onMessage('map.vector.unavailable', 'error'),
      onBack: () => onClearMessage('map.vector.unavailable'),
    });
    return layers[id];
  };
  const showEdgeColor = () => document.documentElement.style.setProperty('--map-edge-color', BASE_LAYERS[currentLayer].edgeColor);
  let currentLayer = readBaseLayer({ member: isMember() });
  layerOf(currentLayer).addTo(map);
  showEdgeColor();

  let layersControl = null;
  function buildLayersControl() {
    layersControl?.remove();
    const entries = {};
    for (const [id, def] of Object.entries(BASE_LAYERS)) {
      if (isOffered(id)) entries[t(def.labelKey)] = layerOf(id);
    }
    layersControl = L.control.layers(entries, null, { position: CONTROLS_POSITION, collapsed: true }).addTo(map);
  }
  // Connexion ou déconnexion : fonds proposés, et fond affiché, revus (C-09). Le choix du fond est retiré
  // d'abord : ce changement n'est pas un choix de l'utilisateur, il n'est pas mémorisé.
  function accessChanged() {
    showLayer(readBaseLayer({ member: isMember() }));
  }
  function showLayer(wanted) {
    layersControl?.remove();
    layersControl = null;
    if (wanted !== currentLayer || !map.hasLayer(layerOf(wanted))) {
      layerOf(currentLayer).remove();
      currentLayer = wanted;
      layerOf(wanted).addTo(map);
      showEdgeColor();
    }
    buildLayersControl();
  }
  // Randonnée suivie depuis l'appareil : sa carte s'affiche d'office, sans devenir le fond préféré ; null : le
  // fond préféré revient.
  function setDevice(next) {
    if (device === next) return;
    device = next;
    layersControl?.remove();
    layersControl = null;
    layers.vector?.remove();
    delete layers.vector;
    showLayer(device ? 'vector' : readBaseLayer({ member: isMember() }));
  }
  // Réseau perdu ou revenu.
  function connectionChanged() {
    if (device) showLayer(device.isOnline() ? currentLayer : 'vector');
  }
  map.on('baselayerchange', (event) => {
    const id = Object.keys(layers).find((key) => layers[key] === event.layer);
    if (id) {
      currentLayer = id;
      storeBaseLayer(id);
      showEdgeColor();
    }
  });

  // Position GPS : point et cercle de précision, au-dessus de la trace et des marqueurs, sans prendre
  // leur toucher.
  const pane = map.createPane('position');
  pane.style.zIndex = 620;
  pane.style.pointerEvents = 'none';
  const accuracyCircle = L.circle([0, 0], { radius: 0, pane: 'position', className: 'map-position-accuracy', interactive: false });
  const positionDot = L.circleMarker([0, 0], { radius: 8, pane: 'position', className: 'map-position', interactive: false });
  const positionLayer = L.layerGroup([accuracyCircle, positionDot]);
  let centerPending = false; // bouton touché, première position attendue

  const position = createPositionWatch({
    onChange() {
      const { current } = position;
      if (!current) positionLayer.remove();
      else {
        accuracyCircle.setLatLng([current.lat, current.lon]).setRadius(current.accuracy);
        positionDot.setLatLng([current.lat, current.lon]);
        if (!map.hasLayer(positionLayer)) positionLayer.addTo(map);
        // Plus de signal, ou retour à l'écran : grise jusqu'à la prochaine position.
        for (const layer of [accuracyCircle, positionDot]) layer.getElement()?.classList.toggle('is-stale', current.stale);
        if (centerPending && !current.stale) centerOnPosition();
      }
      onPosition?.();
    },
    onError(code) {
      // Coupure du signal en route : le point grisé le dit déjà. Message seulement si on attend.
      if (code !== 1 && !centerPending) return;
      centerPending = false;
      onMessage(code === 1 ? 'map.locate.denied' : 'map.locate.unavailable', 'error');
    },
  });

  function centerOnPosition() {
    centerPending = false;
    const { lat, lon, accuracy } = position.current;
    const latlng = L.latLng(lat, lon);
    // Zoom gardé s'il est déjà plus fort ; moins fort si la position est très imprécise.
    centerOn(latlng, Math.max(map.getZoom(), Math.min(POINT_ZOOM, map.getBoundsZoom(latlng.toBounds(accuracy * 2)))));
  }

  const locate = mapButton({
    className: 'map-button--locate',
    onClick() {
      if (position.current && !position.current.stale) return centerOnPosition();
      centerPending = true;
      return position.start();
    },
  });
  locate.addTo(map);

  // A-01 : plein écran. Vrai plein écran si le navigateur le permet ; sinon (Safari sur iPhone),
  // repli « maison » : l'en-tête et le panneau sont masqués (les barres de Safari restent).
  const fullscreenTarget = container.parentElement ?? container;
  const nativeFullscreen = Boolean(document.fullscreenEnabled);
  const isFullscreen = () => (nativeFullscreen ? Boolean(document.fullscreenElement) : document.body.classList.contains('map-maximized'));
  function fullscreenChanged() {
    fullscreen.button.classList.toggle('is-active', isFullscreen());
    relocalize();
    map.invalidateSize();
  }
  const fullscreen = mapButton({
    className: 'map-button--fullscreen',
    onClick: () => {
      if (nativeFullscreen) {
        (document.fullscreenElement ? document.exitFullscreen() : fullscreenTarget.requestFullscreen()).catch(() => {});
      } else {
        document.body.classList.toggle('map-maximized');
        fullscreenChanged();
      }
    },
  });
  fullscreen.addTo(map);
  if (nativeFullscreen) document.addEventListener('fullscreenchange', fullscreenChanged);

  function relocalize() {
    layers.vector?.setLanguage(getLanguage());
    buildLayersControl();
    for (const [el, key] of [[zoom._zoomInButton, 'map.zoomIn'], [zoom._zoomOutButton, 'map.zoomOut']]) {
      el.title = t(key);
      el.setAttribute('aria-label', t(key));
    }
    locate.setLabel(t('map.locate'));
    fullscreen.setLabel(t(isFullscreen() ? 'map.fullscreen.exit' : 'map.fullscreen'));
    container.setAttribute('aria-label', t('map.label'));
  }
  relocalize();

  // Zone visible pour l'API : « ouest,sud,est,nord ».
  function bboxParam() {
    const b = map.getBounds();
    const clamp = (v, max) => Math.max(-max, Math.min(max, v));
    return [clamp(b.getWest(), 180), clamp(b.getSouth(), 90), clamp(b.getEast(), 180), clamp(b.getNorth(), 90)].map((v) => v.toFixed(5)).join(',');
  }

  // Centre un point dans la partie visible de la carte (hors panneau).
  function centerOn(latlng, zoom) {
    const { left = 0, right = 0, bottom = 0 } = covered();
    map.setView(latlng, zoom, { animate: false });
    if (left || right || bottom) map.panBy([(right - left) / 2, bottom / 2], { animate: false });
  }

  // Zoome sur des points, cadrés dans la partie visible : toujours un niveau de plus au moins, et pas
  // au-delà de maxZoom sinon.
  function zoomInOn(latlngs, maxZoom) {
    const { left = 0, right = 0, bottom = 0 } = covered();
    const bounds = L.latLngBounds(latlngs);
    const margin = 40; // icônes entières, pas collées au bord
    // Carte presque toute recouverte : au moins 1 px de place, donc un seul niveau de plus.
    const size = map.getSize();
    const padding = L.point(Math.min(left + right + 2 * margin, size.x - 1), Math.min(bottom + 2 * margin, size.y - 1));
    const zoom = Math.max(map.getZoom() + 1, Math.min(map.getBoundsZoom(bounds, false, padding), maxZoom));
    const center = map.project(bounds.getCenter(), zoom).add([(right - left) / 2, bottom / 2]);
    map.setView(map.unproject(center, zoom), zoom);
  }

  // Lieu trouvé par la recherche (A-02) : un repère, et la carte cadrée dessus.
  let placeMarker = null;
  function showPlace(place) {
    placeMarker?.remove();
    placeMarker = L.circleMarker([place.lat, place.lon], { radius: 8, className: 'map-place', interactive: false }).addTo(map);
    if (place.bbox && place.bbox[0] !== place.bbox[2]) {
      const [west, south, east, north] = place.bbox;
      const { left = 0, right = 0, bottom = 0 } = covered();
      map.fitBounds([[south, west], [north, east]], { maxZoom: POINT_ZOOM, paddingTopLeft: [left, 0], paddingBottomRight: [right, bottom] });
    } else {
      centerOn([place.lat, place.lon], POINT_ZOOM);
    }
  }

  // Retire le repère de la recherche (champ vidé, déconnexion).
  function clearPlace() {
    placeMarker?.remove();
    placeMarker = null;
  }

  return {
    map,
    relocalize,
    accessChanged,
    setDevice,
    connectionChanged,
    showPlace,
    clearPlace,
    centerOn,
    zoomInOn,
    bboxParam,
    position,
    center() {
      const { lat, lng } = map.getCenter().wrap();
      return { lat, lon: lng };
    },
    // À appeler quand le conteneur change de taille (affichage de la vue, panneau…).
    refresh: () => map.invalidateSize(),
    // Sortie du plein écran « maison » (déconnexion…).
    exitFullscreen() {
      if (!nativeFullscreen && isFullscreen()) {
        document.body.classList.remove('map-maximized');
        fullscreenChanged();
      }
    },
    get baseLayer() {
      return currentLayer;
    },
  };
}
