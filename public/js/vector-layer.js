// Fond vectoriel « Randonnée » dans Leaflet (lot C1-2) : tuiles d'OpenFreeMap (vector-source.js), dessinées
// par protomaps-leaflet (variable globale protomapsL, /vendor/protomaps-leaflet) avec le style de
// vector-style.js.

import { api } from './api.js';
import { createVectorSource } from './vector-source.js';
import { backgroundColor, labelRules, paintRules } from './vector-style.js';

// Dernier zoom des données : au-delà, elles sont agrandies en restant nettes.
const MAX_DATA_ZOOM = 14;

// T-03 : mentions demandées par la source. À revoir si VECTOR_TILES_URL désigne une autre source.
const ATTRIBUTION = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> '
  + '<a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a> '
  + 'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

export const isVectorSupported = () => Boolean(window.protomapsL);

export async function getSourceUrl() {
  const res = await api('GET', '/map');
  if (!res.ok) throw new Error(res.code);
  return res.data.vector.url;
}

// Calque Leaflet, avec setLanguage(lang) pour les noms de lieux. onError() : fond indisponible ;
// onBack() : revenu. device : carte gardée sur l'appareil (vector-source.js).
export function createVectorLayer({ lang, onError, onBack, device }) {
  const lib = window.protomapsL;
  const source = createVectorSource({ getSourceUrl, device, onError, onBack });
  const layer = lib.leafletLayer({
    url: source,
    maxDataZoom: MAX_DATA_ZOOM,
    // Données du même zoom que la carte (par défaut, le zoom précédent) : sinon la plupart des sentiers
    // manquent encore au zoom 14.
    levelDiff: 0,
    paintRules: paintRules(lib),
    labelRules: labelRules(lib, lang),
    backgroundColor,
    lang,
    maxZoom: 19,
    attribution: ATTRIBUTION,
  });
  layer.setLanguage = (next) => {
    if (next === layer.lang) return;
    layer.lang = next;
    layer.labelRules = labelRules(lib, next);
    layer.clearLayout();
    if (layer._map) layer.redraw();
  };
  // Réseau revenu : les tuiles manquantes sont redemandées.
  const retry = () => { if (source.failed) layer.redraw(); };
  layer.on('add', () => window.addEventListener('online', retry));
  layer.on('remove', () => window.removeEventListener('online', retry));
  return layer;
}
