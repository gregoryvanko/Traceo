// Carte de l'application (lot 3) : Leaflet, chargé en script classique (variable globale L)
// depuis /vendor/leaflet, servi par Express à partir de node_modules (pas de build, pas de CDN).
//
// - A-01 : carte navigable, zoom, plein écran (repli sans l'API Fullscreen, ex. iPhone).
// - Vue reprise à l'ouverture (centre et zoom mémorisés dans le navigateur).
// - A-04 / H-25 : trois fonds, OSM standard (défaut), OpenTopoMap et satellite (Esri World
//   Imagery) ; dernier fond mémorisé dans le navigateur.
// - T-03 : attributions toujours visibles, propres à chaque fond.
// - A-03 : centrer sur ma position, sur demande, après autorisation du navigateur.
//
// Les textes des contrôles sont traduits ; la carte ne se reconstruit pas à chaque changement de
// langue : seuls les libellés sont mis à jour (relocalize).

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
export const BASE_LAYERS = Object.freeze({
  osm: {
    labelKey: 'map.layer.osm',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    options: { maxZoom: 19, attribution: `${OSM_ATTRIBUTION} contributors` },
  },
  topo: {
    labelKey: 'map.layer.topo',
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
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    options: {
      maxZoom: 19,
      maxNativeZoom: 18,
      attribution: `Powered by <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a> | Images : Esri, Maxar, Earthstar Geographics, and the GIS User Community | ${OSM_ATTRIBUTION} contributors`,
    },
  },
});
const DEFAULT_BASE_LAYER = 'osm';

function readBaseLayer() {
  try {
    const stored = localStorage.getItem(BASE_LAYER_KEY);
    return stored in BASE_LAYERS ? stored : DEFAULT_BASE_LAYER;
  } catch {
    return DEFAULT_BASE_LAYER;
  }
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

// Bouton de carte simple (même aspect que les boutons de zoom de Leaflet). html : icône SVG
// (facultative ; sinon l'icône vient du CSS).
function mapButton({ className, onClick, html }) {
  const Control = L.Control.extend({
    options: { position: 'topright' },
    onAdd() {
      const bar = L.DomUtil.create('div', 'leaflet-bar');
      const button = L.DomUtil.create('a', `map-button ${className}`, bar);
      button.href = '#';
      button.setAttribute('role', 'button');
      if (html) button.innerHTML = html;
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
// covered() : pixels de la carte cachés par le panneau flottant, { left, bottom } ; la carte reste
// pleine largeur sous le panneau, et ce qu'elle centre doit tomber dans la partie visible.
export function createMap(container, { t, onMessage, covered = () => ({ left: 0, bottom: 0 }) }) {
  const initialView = readView();
  const map = L.map(container, { zoomControl: false, attributionControl: false }).setView(initialView.center, initialView.zoom);
  map.on('moveend', () => storeView(map));

  // T-03 : attribution toujours visible ; le préfixe Leaflet reste, sans drapeau.
  L.control.attribution({ prefix: '<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>' }).addTo(map);

  const zoom = L.control.zoom({ position: 'topright' }).addTo(map);

  // Fonds de carte.
  const layers = {};
  for (const [id, def] of Object.entries(BASE_LAYERS)) layers[id] = L.tileLayer(def.url, def.options);
  let currentLayer = readBaseLayer();
  layers[currentLayer].addTo(map);

  let layersControl = null;
  const extraButtons = []; // boutons ajoutés par addButton, toujours sous le sélecteur de fonds
  function buildLayersControl() {
    layersControl?.remove();
    const entries = {};
    for (const [id, def] of Object.entries(BASE_LAYERS)) entries[t(def.labelKey)] = layers[id];
    layersControl = L.control.layers(entries, null, { position: 'topright', collapsed: true }).addTo(map);
    for (const button of extraButtons) {
      const wasHidden = button.getContainer()?.hidden;
      button.remove().addTo(map);
      button.getContainer().hidden = Boolean(wasHidden);
    }
  }
  map.on('baselayerchange', (event) => {
    const id = Object.keys(layers).find((key) => layers[key] === event.layer);
    if (id) {
      currentLayer = id;
      storeBaseLayer(id);
    }
  });

  // A-03 : centrer sur ma position (demande d'autorisation par le navigateur au premier appui).
  let positionLayer = null;
  const locate = mapButton({ className: 'map-button--locate', onClick: () => map.locate({ enableHighAccuracy: true, timeout: 15000 }) });
  locate.addTo(map);
  map.on('locationfound', (event) => {
    centerOn(event.latlng, Math.min(POINT_ZOOM, map.getBoundsZoom(event.bounds)));
    positionLayer?.remove();
    positionLayer = L.layerGroup([
      L.circle(event.latlng, { radius: event.accuracy, className: 'map-position-accuracy', interactive: false }),
      L.circleMarker(event.latlng, { radius: 7, className: 'map-position', interactive: false }),
    ]).addTo(map);
  });
  map.on('locationerror', (event) => {
    // code 1 : autorisation refusée ; 2 : position indisponible ; 3 : délai dépassé.
    onMessage(event.code === 1 ? 'map.locate.denied' : 'map.locate.unavailable', 'error');
  });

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

  // Centre un point dans la partie visible de la carte (hors panneau).
  function centerOn(latlng, zoom) {
    const { left, bottom } = covered();
    map.setView(latlng, zoom, { animate: false });
    if (left || bottom) map.panBy([-left / 2, bottom / 2], { animate: false });
  }

  // Lieu trouvé par la recherche (A-02) : un repère, et la carte cadrée dessus.
  let placeMarker = null;
  function showPlace(place) {
    placeMarker?.remove();
    placeMarker = L.circleMarker([place.lat, place.lon], { radius: 8, className: 'map-place', interactive: false }).addTo(map);
    if (place.bbox && place.bbox[0] !== place.bbox[2]) {
      const [west, south, east, north] = place.bbox;
      const { left, bottom } = covered();
      map.fitBounds([[south, west], [north, east]], { maxZoom: POINT_ZOOM, paddingTopLeft: [left, 0], paddingBottomRight: [0, bottom] });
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
    showPlace,
    clearPlace,
    centerOn,
    // Bouton supplémentaire, sous les autres (lot 8 : afficher / cacher mes bivouacs et POI).
    addButton(options) {
      const button = mapButton(options).addTo(map);
      extraButtons.push(button);
      return button;
    },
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
