// Groupe d'icônes commun aux randonnées (sous le zoom 12) et aux bivouacs et POI (demande de
// Gregory, 17/12/2026 : un seul groupe pour les deux sortes). Les icônes qui se chevaucheraient
// fusionnent en une icône qui donne le nombre de chaque sorte ; la toucher les écarte en éventail,
// et chacune se touche ensuite. Au-delà de FAN_MAX points, pas d'éventail : la carte zoome sur eux.
//
// Fusion calculée ici, sur la taille réelle des icônes (demande de Gregory, 23/12/2026). Le plugin
// Leaflet.markercluster, utilisé avant, regroupait à moins de 40 px de distance : trop peu pour une
// icône de groupe (jusqu'à une centaine de px de large), et trop pour deux icônes seules avec un rayon plus
// grand. Géométrie : marker-layout.js.
//
// Chaque marqueur ajouté porte options.group : 'hike' (randonnée), 'bivouac' ou 'poi'.

import { TRACES_MIN_ZOOM } from './hike-traces.js';
import { fanOffsets, mergeOverlapping, overlaps } from './marker-layout.js';
import { KIND_ICONS } from './places.js';

const L = window.L;

// À partir de ce zoom, plus de regroupement : chaque bivouac ou POI se touche directement (en
// édition, un bivouac touché s'ajoute à la trace) (validé par Gregory, 17/12/2026). Les icônes
// des randonnées, elles, ne s'affichent que sous le zoom 12.
export const CLUSTER_OFF_ZOOM = 15;

// Nombre maximal de points d'un éventail (demande de Gregory, 23/12/2026).
const FAN_MAX = 10;

// Ouverture et fermeture de l'éventail : les icônes partent de la pastille et y reviennent (demande
// de Gregory, 23/12/2026) ; durée à garder d'accord avec .marker-fan-moving du CSS. Aucune animation
// si le système demande de les réduire.
const FAN_MS = 200;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const isCoarsePointer = () => window.matchMedia('(pointer: coarse)').matches;
const svg = (body) => `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">${body}</svg>`;
// Randonnée et bivouac : même dessin que leur icône. POI, tous types confondus : un repère de lieu,
// distinct des icônes des types.
const HIKE_SVG = svg('<circle cx="6" cy="19" r="2.5" fill="currentColor"/><circle cx="18" cy="5" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/>'
  + '<path d="M8.5 19h8a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>');
const PLACE_SVG = svg('<path d="M12 21.5s-7-6.3-7-11.5a7 7 0 0 1 14 0c0 5.2-7 11.5-7 11.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.5" fill="currentColor"/>');

const GROUP_ICONS = { hike: HIKE_SVG, bivouac: svg(KIND_ICONS.bivouac), poi: PLACE_SVG };

// Sortes présentes, dans l'ordre d'affichage : [[sorte, nombre]], sans les nombres à zéro.
const countKinds = (markers) => Object.keys(GROUP_ICONS)
  .map((kind) => [kind, markers.filter((m) => m.options.group === kind).length])
  .filter(([, count]) => count);

// Taille de l'icône qui représente ces marqueurs. Pour un groupe, elle suit le CSS de .marker-group,
// une ligne par sorte : en largeur, bords et marges (20 px), pictogramme (17 px) et chiffres (9 px
// chacun, arrondi au-dessus) ; en hauteur, bords et marges (12 px), lignes (16 px) et espaces (2 px).
function iconSize(markers) {
  if (markers.length === 1) return markers[0].options.icon.options.iconSize;
  const counts = countKinds(markers).map(([, count]) => count);
  const height = 12 + 16 * counts.length + 2 * (counts.length - 1);
  return [37 + 9 * String(Math.max(...counts)).length, Math.max(height, isCoarsePointer() ? 34 : 28)];
}

// Icône d'un groupe : une seule pastille, avec le nombre et le pictogramme de chaque sorte présente,
// une par ligne (demande de Gregory, 23/12/2026, à la place d'une pastille par sorte).
function groupIcon(markers) {
  const html = countKinds(markers)
    .map(([kind, count]) => `<span class="marker-group__part marker-group__part--${kind}">${count}${GROUP_ICONS[kind]}</span>`)
    .join('');
  return L.divIcon({ className: 'marker-group', html, iconSize: iconSize(markers) });
}

// isBusy() : vrai si un toucher de la carte sert à autre chose (placer un bivouac ou un POI) ;
// le groupe ne s'écarte pas. zoomInOn(latlngs, maxZoom) : zoome sur des points (map.js).
export function createMarkerGroup(map, { zoomInOn, isBusy = () => false }) {
  const markers = new Set();
  const layer = L.layerGroup().addTo(map);
  let shown = []; // icônes affichées : { x, y, width, height, points: [{ marker }], icon }
  let fan = null; // éventail ouvert : { item, markers, positions, legs, hidden, timer }
  let closing = null; // fermeture animée en cours : { fan, timer }
  let scheduled = false;

  // Fait glisser des marqueurs vers une position. La transition ne vaut que le temps du mouvement :
  // au repos, rien ne s'ajoute au placement de Leaflet.
  function slide(list, latlngOf) {
    for (const marker of list) {
      const el = marker.getElement();
      void el?.offsetWidth; // position de départ prise en compte avant la transition
      el?.classList.add('marker-fan-moving');
      marker.setLatLng(latlngOf(marker));
    }
  }

  // Fin de l'éventail : chaque marqueur retrouve sa vraie position, hors de la carte.
  function removeFan({ item, markers: list, positions, legs, hidden }) {
    for (const marker of list) {
      layer.removeLayer(marker);
      marker.setLatLng(positions.get(marker)).setZIndexOffset(0);
    }
    layer.removeLayer(legs);
    hidden.forEach((other) => layer.addLayer(other.icon));
    item.icon.setOpacity(1);
  }

  // Termine aussitôt une fermeture animée en cours.
  function finishClosing() {
    if (!closing) return;
    clearTimeout(closing.timer);
    const { fan: closed } = closing;
    closing = null;
    removeFan(closed);
  }

  function closeFan({ animate = false } = {}) {
    finishClosing();
    if (!fan) return;
    const closed = fan;
    fan = null;
    clearTimeout(closed.timer);
    if (!animate || reducedMotion()) {
      removeFan(closed);
      return;
    }
    layer.removeLayer(closed.legs);
    slide(closed.markers, () => closed.item.icon.getLatLng());
    closing = { fan: closed, timer: setTimeout(finishClosing, FAN_MS) };
  }

  function openFan(item) {
    closeFan();
    const list = item.points.map((p) => p.marker);
    const size = Math.max(...list.map((m) => iconSize([m])[0]));
    const spots = fanOffsets(list.length, size).map(([dx, dy]) => ({ x: item.x + dx, y: item.y + dy, width: size, height: size }));
    const legs = L.layerGroup().addTo(layer);
    const positions = new Map();
    const targets = new Map();
    const animate = !reducedMotion();
    list.forEach((marker, i) => {
      positions.set(marker, marker.getLatLng());
      const latlng = map.unproject([spots[i].x, spots[i].y]);
      L.polyline([item.icon.getLatLng(), latlng], { weight: 2, color: '#111111', opacity: 0.5, interactive: false, className: 'marker-fan-leg' }).addTo(legs);
      targets.set(marker, latlng);
      marker.setLatLng(animate ? item.icon.getLatLng() : latlng).setZIndexOffset(1000000);
      layer.addLayer(marker);
      marker.getElement()?.classList.add('marker-fan'); // couleurs de la pastille (CSS)
    });
    // Les icônes voisines que l'éventail recouvrirait s'effacent le temps qu'il est ouvert.
    const hidden = shown.filter((other) => other !== item && spots.some((spot) => overlaps(spot, other)));
    hidden.forEach((other) => layer.removeLayer(other.icon));
    item.icon.setOpacity(0.3);
    fan = { item, markers: new Set(list), positions, legs, hidden, timer: null };
    if (!animate) return;
    slide(list, (marker) => targets.get(marker));
    fan.timer = setTimeout(() => list.forEach((m) => m.getElement()?.classList.remove('marker-fan-moving')), FAN_MS);
  }

  // Groupe trop nombreux pour un éventail. Avec des randonnées, pas plus loin que le zoom où leurs
  // traces remplacent leurs icônes ; sinon, jusqu'à celui où plus rien n'est regroupé. Aucun groupe
  // ne reste donc bloqué, même si ses points sont trop proches pour que le zoom les sépare avant.
  function zoomInOnGroup(item) {
    const list = item.points.map((p) => p.marker);
    const hasHikes = list.some((m) => m.options.group === 'hike');
    zoomInOn(list.map((m) => m.getLatLng()), hasHikes ? TRACES_MIN_ZOOM : CLUSTER_OFF_ZOOM);
  }

  function render() {
    closeFan();
    layer.clearLayers();
    const zoom = map.getZoom();
    const points = [...markers].map((marker) => {
      const { x, y } = map.project(marker.getLatLng(), zoom);
      return { x, y, marker };
    });
    const sizeOf = (members) => iconSize(members.map((p) => p.marker));
    shown = zoom >= CLUSTER_OFF_ZOOM
      ? points.map((p) => ({ x: p.x, y: p.y, width: sizeOf([p])[0], height: sizeOf([p])[1], points: [p] }))
      : mergeOverlapping(points, sizeOf);
    for (const item of shown) {
      if (item.points.length === 1) {
        item.icon = item.points[0].marker;
      } else {
        item.icon = L.marker(map.unproject([item.x, item.y], zoom), { icon: groupIcon(item.points.map((p) => p.marker)) });
        item.icon.on('click', () => {
          if (isBusy()) return;
          if (item.points.length > FAN_MAX) zoomInOnGroup(item);
          else if (fan?.item === item) closeFan({ animate: true });
          else openFan(item);
        });
      }
      layer.addLayer(item.icon);
    }
  }

  // Retraits et ajouts d'un même rechargement : un seul calcul.
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      render();
    });
  }

  map.on('click', () => closeFan({ animate: true }));
  map.on('zoomstart', () => closeFan()); // le zoom a sa propre animation
  map.on('zoomend', render);

  return {
    // Remplace les marqueurs d'une couche (previous) par d'autres (next).
    replace(previous, next) {
      if (!previous.length && !next.length) return;
      previous.forEach((marker) => markers.delete(marker));
      next.forEach((marker) => markers.add(marker));
      schedule();
    },
    // Marqueur écarté en éventail : le toucher zoome dessus (demande de Gregory, 23/12/2026).
    isFanned: (marker) => fan?.markers.has(marker) ?? false,
  };
}
