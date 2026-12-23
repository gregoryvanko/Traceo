// Style du fond vectoriel « Randonnée » (lot C1-2) : tuiles OpenFreeMap (schéma OpenMapTiles), dessinées
// par protomaps-leaflet. Sentiers bien visibles, le reste en tons clairs. Base : le style de l'essai
// C1-0, jugé lisible par Gregory sur son iPhone (23/12/2026), avec en plus les sommets, les refuges, les
// frontières et les noms dans la langue de l'interface.

const fits = (geomType, classes) => (z, f) => f.geomType === geomType && (!classes || classes.includes(f.props.class));
const POINT = 1;
const LINE = 2;
const POLYGON = 3;

export const backgroundColor = '#f4f2ec';

// lib : protomaps-leaflet (variable globale protomapsL).
export function paintRules({ PolygonSymbolizer, LineSymbolizer, exp }) {
  const fill = (dataLayer, color, classes, minzoom = 0) => ({
    dataLayer,
    minzoom,
    symbolizer: new PolygonSymbolizer({ fill: color }),
    filter: fits(POLYGON, classes),
  });
  const line = (dataLayer, options, classes, minzoom = 0) => ({
    dataLayer,
    minzoom,
    symbolizer: new LineSymbolizer(options),
    // Un tunnel routier ou ferroviaire tromperait un marcheur ; un quai n'est pas un sentier.
    filter: (z, f) => fits(LINE, classes)(z, f) && f.props.subclass !== 'platform' && (f.props.brunnel !== 'tunnel' || f.props.class === 'path' || f.props.class === 'track'),
  });
  const size = (...stops) => exp(1.6, stops);
  // Route : un trait gris plus large dessous fait le bord.
  const road = (classes, color, minzoom, ...stops) => [
    line('transportation', { color: '#b9b3a8', width: (z) => size(...stops)(z) + 1.4 }, classes, minzoom),
    line('transportation', { color, width: size(...stops) }, classes, minzoom),
  ];
  return [
    fill('landuse', '#ebe7df', ['residential', 'suburb', 'neighbourhood', 'commercial', 'industrial', 'retail']),
    fill('landcover', '#e6efd3', ['grass', 'farmland']),
    fill('landcover', '#c5dfb3', ['wood']),
    fill('landcover', '#d5e6df', ['wetland']),
    fill('landcover', '#e4e0d8', ['rock', 'sand']),
    fill('landcover', '#ffffff', ['ice']),
    fill('water', '#a9d3ee'),
    line('waterway', { color: '#79b7e0', width: size([10, 0.5], [14, 1.2], [18, 5]) }),
    fill('building', '#d9d3c8', null, 14),
    {
      dataLayer: 'boundary',
      symbolizer: new LineSymbolizer({ color: '#9a8fa8', width: 0, dash: [6, 3], dashColor: '#9a8fa8', dashWidth: 1.2 }),
      filter: (z, f) => f.geomType === LINE && f.props.admin_level === 2 && f.props.maritime !== 1,
    },
    ...road(['minor', 'service'], '#ffffff', 13, [13, 0.6], [15, 2.5], [18, 11]),
    ...road(['tertiary', 'secondary'], '#ffffff', 11, [11, 0.8], [15, 4], [18, 14]),
    ...road(['primary', 'trunk'], '#fbe6a2', 8, [8, 0.6], [12, 2], [15, 5], [18, 16]),
    ...road(['motorway'], '#f3c178', 7, [7, 0.8], [12, 2.6], [15, 6], [18, 18]),
    line('transportation', { color: '#8d8d8d', width: size([10, 0.5], [15, 1.4], [18, 3]) }, ['rail'], 10),
    line('transportation', { color: '#a0622d', width: size([12, 0.6], [15, 1.6], [18, 3.5]) }, ['track'], 12),
    line('transportation', { color: '#8a4b1f', width: 0, dash: [4, 2], dashColor: '#8a4b1f', dashWidth: 1.4 }, ['path'], 13),
  ];
}

// Champs du nom, par ordre de préférence. En français, « Louvain » plutôt que « Leuven ».
export const nameFields = (lang) => [`name:${lang}`, 'name:latin', 'name'];

const nameOf = (props, lang) => nameFields(lang).map((field) => props[field]).find(Boolean) ?? '';

// « Mont Blanc 4807 m », sans coupure avant « m » : altitude donnée par OpenStreetMap, en mètres, si elle est connue.
export function peakLabel(props, lang) {
  const ele = Number(props.ele);
  const known = props.ele !== undefined && props.ele !== '' && Number.isFinite(ele);
  return [nameOf(props, lang), known ? `${Math.round(ele)}\u00a0m` : ''].filter(Boolean).join(' ');
}

// Petit dessin (sommet, refuge) avec son nom dessous ; placé seulement s'il reste de la place.
const MARK_RADIUS = 5;
function markSymbolizer({ GroupSymbolizer, OffsetTextSymbolizer }, { color, path, label }) {
  const mark = {
    place(layout, geom) {
      const { x, y } = geom[0][0];
      return [{
        anchor: geom[0][0],
        bboxes: [{ minX: x - MARK_RADIUS, minY: y - MARK_RADIUS, maxX: x + MARK_RADIUS, maxY: y + MARK_RADIUS }],
        draw(ctx) {
          ctx.globalAlpha = 1;
          ctx.beginPath();
          path.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
          ctx.closePath();
          ctx.lineJoin = 'round';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.fillStyle = color;
          ctx.fill();
        },
      }];
    },
  };
  const group = new GroupSymbolizer([mark, new OffsetTextSymbolizer({
    labelProps: ['label'], fill: color, stroke: '#fff', width: 2.5, font: '600 11px sans-serif', offsetY: MARK_RADIUS + 2, justify: 2, placements: [5], lineHeight: 1.2,
  })]);
  return { place: (layout, geom, f) => group.place(layout, geom, { ...f, props: { ...f.props, label: label(f.props) } }) };
}

const TRIANGLE = [[0, -5], [5, 4], [-5, 4]];
const HOUSE = [[0, -5], [5, -1], [4, -1], [4, 4], [-4, 4], [-4, -1], [-5, -1]];

export function labelRules(lib, lang) {
  const { CenteredTextSymbolizer, LineLabelSymbolizer } = lib;
  const labelProps = nameFields(lang);
  const place = (classes, font, minzoom, maxzoom) => ({
    dataLayer: 'place',
    minzoom,
    maxzoom,
    symbolizer: new CenteredTextSymbolizer({ labelProps, fill: '#222', stroke: '#fff', width: 2.5, font }),
    filter: fits(POINT, classes),
  });
  const peak = markSymbolizer(lib, { color: '#5b3a1e', path: TRIANGLE, label: (props) => peakLabel(props, lang) });
  const peaks = (minzoom, maxzoom, rank) => ({
    dataLayer: 'mountain_peak',
    minzoom,
    maxzoom,
    symbolizer: peak,
    filter: (z, f) => f.geomType === POINT && ['peak', 'volcano'].includes(f.props.class) && f.props.rank <= rank && Boolean(nameOf(f.props, lang)),
    sort: (a, b) => a.rank - b.rank || (b.ele ?? 0) - (a.ele ?? 0),
  });
  return [
    place(['country'], '600 14px sans-serif', 3, 7),
    place(['city'], '600 13px sans-serif', 5, 6),
    place(['city', 'town'], '600 15px sans-serif', 7, 16),
    place(['village'], '600 13px sans-serif', 11, 17),
    // Les sommets principaux seulement tant que la carte montre une grande région.
    peaks(11, 12, 1),
    peaks(13, 19, 6),
    {
      dataLayer: 'poi',
      minzoom: 14, // absents des tuiles moins détaillées
      symbolizer: markSymbolizer(lib, { color: '#1d4ed8', path: HOUSE, label: (props) => nameOf(props, lang) }),
      filter: (z, f) => f.geomType === POINT && ['alpine_hut', 'wilderness_hut'].includes(f.props.subclass) && Boolean(nameOf(f.props, lang)),
    },
    place(['hamlet', 'suburb', 'neighbourhood', 'isolated_dwelling'], '500 11px sans-serif', 14, 19),
    {
      dataLayer: 'water_name',
      minzoom: 13,
      symbolizer: new CenteredTextSymbolizer({ labelProps, fill: '#2b6f9e', stroke: '#fff', width: 2, font: 'italic 500 11px sans-serif' }),
      filter: fits(POINT),
    },
    {
      dataLayer: 'transportation_name',
      minzoom: 15,
      symbolizer: new LineLabelSymbolizer({ labelProps, fill: '#444', stroke: '#fff', width: 2, font: '500 11px sans-serif' }),
      filter: fits(LINE),
    },
  ];
}
