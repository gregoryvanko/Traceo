// Style minimal de l'essai pour les tuiles OpenFreeMap (schéma OpenMapTiles), dessinées par
// protomaps-leaflet : sentiers bien visibles, le reste en tons clairs.
/* global protomapsL */
const { PolygonSymbolizer, LineSymbolizer, CenteredTextSymbolizer, LineLabelSymbolizer, exp } = protomapsL;

const fill = (dataLayer, color, classes) => ({
  dataLayer,
  symbolizer: new PolygonSymbolizer({ fill: color }),
  filter: (z, f) => f.geomType === 3 && (!classes || classes.includes(f.props.class)),
});
const line = (dataLayer, options, classes, minzoom = 0) => ({
  dataLayer,
  minzoom,
  symbolizer: new LineSymbolizer(options),
  filter: (z, f) => f.geomType === 2 && (!classes || classes.includes(f.props.class)),
});
const size = (...stops) => exp(1.6, stops);
const road = (classes, color, minzoom, ...stops) => [
  line('transportation', { color: '#b9b3a8', width: (z) => size(...stops)(z) + 1.4 }, classes, minzoom),
  line('transportation', { color, width: size(...stops) }, classes, minzoom),
];

export const backgroundColor = '#f4f2ec';

export const paintRules = [
  fill('landuse', '#ebe7df', ['residential', 'suburb', 'neighbourhood', 'commercial', 'industrial', 'retail']),
  fill('landcover', '#e6efd3', ['grass', 'farmland']),
  fill('landcover', '#c5dfb3', ['wood']),
  fill('landcover', '#d5e6df', ['wetland']),
  fill('landcover', '#e4e0d8', ['rock', 'sand']),
  fill('landcover', '#ffffff', ['ice']),
  fill('water', '#a9d3ee'),
  line('waterway', { color: '#79b7e0', width: size([10, 0.5], [14, 1.2], [18, 5]) }),
  { ...fill('building', '#d9d3c8'), minzoom: 14 },
  ...road(['minor', 'service'], '#ffffff', 13, [13, 0.6], [15, 2.5], [18, 11]),
  ...road(['tertiary', 'secondary'], '#ffffff', 11, [11, 0.8], [15, 4], [18, 14]),
  ...road(['primary', 'trunk'], '#fbe6a2', 8, [8, 0.6], [12, 2], [15, 5], [18, 16]),
  ...road(['motorway'], '#f3c178', 7, [7, 0.8], [12, 2.6], [15, 6], [18, 18]),
  line('transportation', { color: '#8d8d8d', width: size([10, 0.5], [15, 1.4], [18, 3]) }, ['rail'], 10),
  line('transportation', { color: '#a0622d', width: size([12, 0.6], [15, 1.6], [18, 3.5]) }, ['track'], 12),
  line('transportation', { color: '#8a4b1f', width: 0, dash: [4, 2], dashColor: '#8a4b1f', dashWidth: 1.4 }, ['path'], 13),
];

const names = ['name:fr', 'name:latin', 'name'];
const place = (classes, font, minzoom, maxzoom) => ({
  dataLayer: 'place',
  minzoom,
  maxzoom,
  symbolizer: new CenteredTextSymbolizer({ labelProps: names, fill: '#222', stroke: '#fff', width: 2.5, font }),
  filter: (z, f) => classes.includes(f.props.class),
});

export const labelRules = [
  place(['city', 'town'], '600 15px sans-serif', 7, 16),
  place(['village'], '600 13px sans-serif', 11, 17),
  place(['hamlet', 'suburb', 'neighbourhood', 'isolated_dwelling'], '500 11px sans-serif', 14, 19),
  {
    dataLayer: 'water_name',
    minzoom: 13,
    symbolizer: new CenteredTextSymbolizer({ labelProps: names, fill: '#2b6f9e', stroke: '#fff', width: 2, font: 'italic 500 11px sans-serif' }),
    filter: (z, f) => f.geomType === 1,
  },
  {
    dataLayer: 'transportation_name',
    minzoom: 15,
    symbolizer: new LineLabelSymbolizer({ labelProps: names, fill: '#444', stroke: '#fff', width: 2, font: '500 11px sans-serif' }),
    filter: (z, f) => f.geomType === 2,
  },
];
