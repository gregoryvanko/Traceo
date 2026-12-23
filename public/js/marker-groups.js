// Groupe d'icônes commun aux randonnées (sous le zoom 12) et aux bivouacs et POI (demande de
// Gregory, 17/12/2026 : un seul groupe pour les deux sortes). Les icônes qui se chevaucheraient
// fusionnent en une icône qui donne le nombre de chaque sorte ; la toucher les écarte en éventail,
// et chacune se touche ensuite.
//
// Fusion calculée ici, sur la taille réelle des icônes (demande de Gregory, 23/12/2026). Le plugin
// Leaflet.markercluster, utilisé avant, regroupait à moins de 40 px de distance : trop peu pour une
// icône de groupe (jusqu'à une centaine de px de large), et trop pour deux icônes seules avec un rayon plus
// grand. Géométrie : marker-layout.js.
//
// Chaque marqueur ajouté porte options.group : 'hike' (randonnée), 'bivouac' ou 'poi'.

import { fanOffsets, mergeOverlapping, overlaps } from './marker-layout.js';
import { KIND_ICONS } from './places.js';

const L = window.L;

// À partir de ce zoom, plus de regroupement : chaque bivouac ou POI se touche directement (en
// édition, un bivouac touché s'ajoute à la trace) (validé par Gregory, 17/12/2026). Les icônes
// des randonnées, elles, ne s'affichent que sous le zoom 12.
export const CLUSTER_OFF_ZOOM = 15;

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

// Taille de l'icône qui représente ces marqueurs. Pour un groupe, elle suit le CSS de .marker-group :
// bords et marges (20 px), puis par sorte pictogramme (17 px), chiffres (9 px chacun, arrondi
// au-dessus) et espace entre deux sortes (8 px).
function iconSize(markers) {
  if (markers.length === 1) return markers[0].options.icon.options.iconSize;
  const widths = countKinds(markers).map(([, count]) => 17 + 9 * String(count).length);
  return [widths.reduce((sum, w) => sum + w, 20 + 8 * (widths.length - 1)), isCoarsePointer() ? 34 : 28];
}

// Icône d'un groupe : une seule pastille, avec le nombre et le pictogramme de chaque sorte présente
// (demande de Gregory, 23/12/2026, à la place d'une pastille par sorte).
function groupIcon(markers) {
  const html = countKinds(markers)
    .map(([kind, count]) => `<span class="marker-group__part marker-group__part--${kind}">${count}${GROUP_ICONS[kind]}</span>`)
    .join('');
  return L.divIcon({ className: 'marker-group', html, iconSize: iconSize(markers) });
}

// isBusy() : vrai si un toucher de la carte sert à autre chose (placer un bivouac ou un POI) ;
// le groupe ne s'écarte pas.
export function createMarkerGroup(map, { isBusy = () => false } = {}) {
  const markers = new Set();
  const layer = L.layerGroup().addTo(map);
  let shown = []; // icônes affichées : { x, y, width, height, points: [{ marker }], icon }
  let fan = null; // éventail ouvert : { item, markers, positions, legs, hidden }
  let scheduled = false;

  function closeFan() {
    if (!fan) return;
    const { item, hidden } = fan;
    for (const marker of fan.markers) {
      layer.removeLayer(marker);
      marker.setLatLng(fan.positions.get(marker)).setZIndexOffset(0);
    }
    layer.removeLayer(fan.legs);
    hidden.forEach((other) => layer.addLayer(other.icon));
    item.icon.setOpacity(1);
    fan = null;
  }

  function openFan(item) {
    closeFan();
    const list = item.points.map((p) => p.marker);
    const size = Math.max(...list.map((m) => iconSize([m])[0]));
    const spots = fanOffsets(list.length, size).map(([dx, dy]) => ({ x: item.x + dx, y: item.y + dy, width: size, height: size }));
    const legs = L.layerGroup().addTo(layer);
    const positions = new Map();
    list.forEach((marker, i) => {
      positions.set(marker, marker.getLatLng());
      const latlng = map.unproject([spots[i].x, spots[i].y]);
      L.polyline([item.icon.getLatLng(), latlng], { weight: 2, color: '#111111', opacity: 0.5, interactive: false }).addTo(legs);
      marker.setLatLng(latlng).setZIndexOffset(1000000);
      layer.addLayer(marker);
    });
    // Les icônes voisines que l'éventail recouvrirait s'effacent le temps qu'il est ouvert.
    const hidden = shown.filter((other) => other !== item && spots.some((spot) => overlaps(spot, other)));
    hidden.forEach((other) => layer.removeLayer(other.icon));
    item.icon.setOpacity(0.3);
    fan = { item, markers: new Set(list), positions, legs, hidden };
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
          if (fan?.item === item) closeFan();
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

  map.on('zoomstart click', closeFan);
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
