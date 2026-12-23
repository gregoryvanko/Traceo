// Petite carte d'une demande de déplacement (ADM-14, demande de Gregory, 23/12/2026) : l'administrateur
// voit la position actuelle et la position proposée d'un bivouac ou d'un POI avant d'accepter.
// Même fond que la grande carte ; zoom par les boutons (ou deux doigts). La molette et, sur écran
// tactile, un seul doigt font défiler la liste des demandes, pas la carte.

import { createBaseLayer, readBaseLayer } from './map.js';

const L = window.L;
const MARKER_SIZE = 30;
const MAX_ZOOM = 17; // au-delà, plus assez de repères autour des deux points

// from, to : { lat, lon } ; kind : type du point (couleur) ; iconHtml : son icône ; lang : langue de l'interface. Renvoie la carte Leaflet.
export function createMoveMap(container, { from, to, kind, iconHtml, t, lang }) {
  const map = L.map(container, { zoomControl: false, attributionControl: false, scrollWheelZoom: false, dragging: !L.Browser.mobile });
  const points = [[from.lat, from.lon], [to.lat, to.lon]];
  // Marge : marqueurs et étiquettes restent dans la carte, à gauche des boutons de zoom.
  map.fitBounds(points, { paddingTopLeft: [70, 52], paddingBottomRight: [110, 52], maxZoom: MAX_ZOOM, animate: false });
  L.control.attribution({ prefix: false }).addTo(map);
  L.control.zoom({ position: 'topright', zoomInTitle: t('map.zoomIn'), zoomOutTitle: t('map.zoomOut') }).addTo(map);
  // Fond indisponible : la petite carte garde ses deux points, sans message.
  createBaseLayer(readBaseLayer({ member: true }), { lang, onError: () => {} }).addTo(map);

  L.polyline(points, { className: 'move-map__line', interactive: false }).addTo(map);
  // Étiquettes au-dessus du point le plus au nord, sous l'autre : elles ne se recouvrent jamais.
  const northFirst = from.lat >= to.lat;
  const add = (point, className, labelKey, onTop, zIndexOffset) => {
    const icon = L.divIcon({ className: `place-marker place-marker--${kind} ${className}`, html: iconHtml, iconSize: [MARKER_SIZE, MARKER_SIZE] });
    L.marker([point.lat, point.lon], { icon, interactive: false, keyboard: false, zIndexOffset })
      .bindTooltip(t(labelKey), { permanent: true, direction: onTop ? 'top' : 'bottom', offset: [0, (onTop ? -1 : 1) * (MARKER_SIZE / 2)] })
      .addTo(map);
  };
  add(from, 'move-map__from', 'admin.requests.position.current', northFirst, 0);
  add(to, 'is-selected', 'admin.requests.position.proposed', !northFirst, 500);
  return map;
}
