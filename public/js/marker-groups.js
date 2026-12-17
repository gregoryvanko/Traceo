// Groupe d'icônes commun aux randonnées (sous le zoom 12) et aux bivouacs et POI (demande de
// Gregory, 17/12/2026 : un seul groupe, pour que le nombre de randonnées et celui des bivouacs
// et POI ne se superposent plus). Les icônes proches se regroupent en une icône qui donne le
// nombre de chaque sorte ; la toucher les écarte en éventail, et chacune se touche ensuite.
// Plugin Leaflet.markercluster ; sans lui (non chargé), les icônes restent séparées.
//
// Chaque marqueur ajouté porte options.group : 'hike' (randonnée) ou 'place' (bivouac ou POI).

const L = window.L;

// À partir de ce zoom, plus de regroupement : chaque bivouac ou POI se touche directement (en
// édition, un bivouac touché s'ajoute à la trace) (validé par Gregory, 17/12/2026). Les icônes
// des randonnées, elles, ne s'affichent que sous le zoom 12.
export const CLUSTER_OFF_ZOOM = 15;

const isCoarsePointer = () => window.matchMedia('(pointer: coarse)').matches;
const svg = (body) => `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">${body}</svg>`;
// Randonnée : même dessin que son icône. Bivouacs et POI : un repère de lieu, distinct de la tente
// du bivouac et des icônes des types de POI (demande de Gregory, 17/12/2026).
const HIKE_SVG = svg('<circle cx="6" cy="19" r="2.5" fill="currentColor"/><circle cx="18" cy="5" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/>'
  + '<path d="M8.5 19h8a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>');
const PLACE_SVG = svg('<path d="M12 21.5s-7-6.3-7-11.5a7 7 0 0 1 14 0c0 5.2-7 11.5-7 11.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.5" fill="currentColor"/>');

// Icône d'un groupe : une pastille par sorte présente (violette pour les randonnées, blanche à
// bord noir pour les bivouacs et POI), chacune avec son nombre et son pictogramme.
function groupIcon(cluster) {
  let hikes = 0;
  let places = 0;
  for (const marker of cluster.getAllChildMarkers()) {
    if (marker.options.group === 'hike') hikes += 1;
    else places += 1;
  }
  const parts = [];
  if (hikes) parts.push(`<span class="marker-group__part marker-group__part--hike">${hikes}${HIKE_SVG}</span>`);
  if (places) parts.push(`<span class="marker-group__part marker-group__part--place">${places}${PLACE_SVG}</span>`);
  const height = isCoarsePointer() ? 34 : 28;
  // Largeur approximative (Leaflet centre l'icône sur sa taille) : chiffres + pictogramme par pastille.
  const width = [hikes, places].filter(Boolean).reduce((w, n) => w + 26 + 8 * String(n).length, 0) + 4;
  return L.divIcon({ className: 'marker-group', html: parts.join(''), iconSize: [width, height] });
}

// isBusy() : vrai si un toucher de la carte sert à autre chose (placer un bivouac ou un POI) ;
// le groupe ne s'écarte pas.
export function createMarkerGroup(map, { isBusy = () => false } = {}) {
  if (!L.markerClusterGroup) return L.layerGroup().addTo(map);
  const group = L.markerClusterGroup({
    zoomToBoundsOnClick: false, // toucher un groupe l'écarte, sans zoomer
    showCoverageOnHover: false,
    spiderfyOnMaxZoom: false,
    disableClusteringAtZoom: CLUSTER_OFF_ZOOM,
    maxClusterRadius: 40,
    spiderLegPolylineOptions: { weight: 2, color: '#111111', opacity: 0.5 },
    spiderfyDistanceMultiplier: isCoarsePointer() ? 1.8 : 1.4,
    iconCreateFunction: groupIcon,
  }).addTo(map);
  group.on('clusterclick', (e) => {
    if (isBusy()) return;
    e.layer.spiderfy();
  });
  return group;
}

// Remplace les marqueurs d'une couche (previous) par d'autres (next) dans le groupe commun.
export function replaceMarkers(group, previous, next) {
  if (group.removeLayers) {
    group.removeLayers(previous);
    group.addLayers(next);
  } else {
    previous.forEach((m) => group.removeLayer(m));
    next.forEach((m) => m.addTo(group));
  }
}
