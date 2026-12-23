// Profil altimétrique et statistiques de la randonnée ouverte (lot 6), avec Chart.js.
//
// - A-30, A-31, A-34 : distance, D+, D-, altitudes min et max (calcul : track-stats.js, le même
//   que celui du serveur).
// - A-32 : profil lié à la carte. Survoler ou toucher le profil place un rond sur la trace ;
//   survoler ou toucher la trace (hors mode édition) place le curseur du profil au point le plus
//   proche.
// - A-35 : une trace sans aucune altitude n'a pas de profil (message à la place du graphique).

import { buildProfile, profileStats } from './track-stats.js';

const L = window.L;
// Au-delà, le graphique ne reçoit qu'un point sur n (la trace peut en compter 100 000) : le dessin
// reste fluide et la précision suffit à l'écran. Les statistiques utilisent tous les points.
const MAX_CHART_POINTS = 1500;
const BLUE = '#1a56db';
const POSITION_BLUE = '#1e88e5'; // comme sur la carte (.map-position)

// map : carte Leaflet. elements : { stats, chart (conteneur du <canvas>), empty } (éléments du DOM).
// t, getLanguage : traductions et langue active.
export function createProfile({ map, elements, t, getLanguage }) {
  const canvas = document.createElement('canvas');
  elements.chart.appendChild(canvas);

  let chart = null;
  let samples = []; // points du profil envoyés au graphique
  let interactive = true;
  const marker = L.circleMarker([0, 0], { radius: 8, className: 'profile-marker', interactive: false, pane: 'markerPane' });
  // Trait invisible et large sur la trace, pour la survoler ou la toucher (A-32).
  let hitLine = null;

  const number = (value, digits = 0) => value.toLocaleString(getLanguage(), { maximumFractionDigits: digits });
  const km = (meters) => t('hikes.km', { value: number(meters / 1000, 1) });
  const meters = (value) => t('hikes.meters', { value: number(Math.round(value)) });

  function renderStats(stats, hasElevation) {
    const set = (name, text) => {
      elements.stats.querySelector(`[data-field="${name}"]`).textContent = text;
    };
    set('distance', km(stats.distance));
    set('ascent', hasElevation ? meters(stats.ascent) : '–');
    set('descent', hasElevation ? meters(stats.descent) : '–');
    set('range', hasElevation ? t('profile.rangeValue', { min: number(stats.minElevation), max: number(stats.maxElevation) }) : '–');
  }

  // Lot 7 : coupures d'étape (traits verticaux) et étape mise en évidence (bande), en km.
  let stageCuts = [];
  let stageBand = null;
  const stagesPlugin = {
    id: 'traceoStages',
    beforeDatasetsDraw(c) {
      const { top, bottom } = c.chartArea;
      const x = c.scales.x;
      const ctx = c.ctx;
      ctx.save();
      if (stageBand && Number.isFinite(stageBand.from) && Number.isFinite(stageBand.to)) {
        ctx.fillStyle = 'rgba(26, 86, 219, 0.18)';
        const left = x.getPixelForValue(stageBand.from);
        ctx.fillRect(left, top, x.getPixelForValue(stageBand.to) - left, bottom - top);
      }
      ctx.strokeStyle = '#111111';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1;
      for (const km of stageCuts) {
        const px = x.getPixelForValue(km);
        ctx.beginPath();
        ctx.moveTo(px, top);
        ctx.lineTo(px, bottom);
        ctx.stroke();
      }
      ctx.restore();
    },
  };

  // Curseur vertical à l'endroit survolé.
  const cursorPlugin = {
    id: 'traceoCursor',
    afterDatasetsDraw(c) {
      const active = c.getActiveElements();
      if (!active.length) return;
      const { x } = active[0].element;
      const { top, bottom } = c.chartArea;
      const ctx = c.ctx;
      ctx.save();
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
      ctx.restore();
    },
  };

  // Lot C1-4 (C-13) : ma position, en mode « suivre » : { distance, elevation }, ou null.
  let place = null;
  const placePlugin = {
    id: 'traceoPosition',
    afterDatasetsDraw(c) {
      if (!place || place.elevation === null) return;
      const x = c.scales.x.getPixelForValue(place.distance / 1000);
      const y = c.scales.y.getPixelForValue(place.elevation);
      const ctx = c.ctx;
      ctx.save();
      ctx.strokeStyle = POSITION_BLUE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, c.chartArea.top);
      ctx.lineTo(x, c.chartArea.bottom);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, 2 * Math.PI);
      ctx.fillStyle = POSITION_BLUE;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    },
  };

  function showMarker(index) {
    const p = samples[index];
    if (!p) return;
    marker.setLatLng([p.lat, p.lon]);
    if (!map.hasLayer(marker)) marker.addTo(map);
  }

  function hideMarker() {
    marker.remove();
  }

  function createChart() {
    const compact = () => elements.chart.clientWidth < 500;
    chart = new window.Chart(canvas, {
      type: 'line',
      data: { datasets: [{ data: [], borderColor: BLUE, borderWidth: 2, backgroundColor: 'rgba(26, 86, 219, 0.15)', fill: 'start', pointRadius: 0, pointHoverRadius: 5, pointHoverBackgroundColor: BLUE, pointHoverBorderColor: '#ffffff', pointHoverBorderWidth: 2, tension: 0 }] },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        parsing: false,
        normalized: true,
        interaction: { mode: 'index', intersect: false },
        events: ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove'],
        onHover: (event, active) => {
          if (active.length) showMarker(active[0].index);
          else hideMarker();
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            displayColors: false,
            backgroundColor: '#111111',
            callbacks: {
              title: (items) => km(items[0].parsed.x * 1000),
              label: (item) => meters(item.parsed.y),
            },
          },
        },
        scales: {
          x: {
            type: 'linear',
            bounds: 'data',
            grid: { display: false },
            // Chart.js garde une graduation après la fin de la trace (4 km pour 3,5 km) et lui réserve
            // de la place : le graphique s'arrêtait avant le bord droit.
            afterBuildTicks: (axis) => {
              axis.ticks = axis.ticks.filter((tick) => tick.value <= axis.max);
            },
            ticks: {
              maxRotation: 0,
              includeBounds: false,
              maxTicksLimit: compact() ? 5 : 8,
              color: '#555555',
              // Seulement les graduations « rondes » (pas la borne de fin, souvent 21,12 km).
              callback: (value, i, ticks) => {
                const step = ticks.length > 1 ? ticks[1].value - ticks[0].value : 1;
                return Math.abs(value / step - Math.round(value / step)) < 1e-6 ? km(value * 1000) : '';
              },
            },
          },
          y: {
            grid: { color: '#eeeeee' },
            ticks: { maxTicksLimit: compact() ? 3 : 4, color: '#555555', callback: (value) => meters(value) },
          },
        },
      },
      plugins: [stagesPlugin, placePlugin, cursorPlugin],
    });
    // Le doigt ou la souris quitte le profil : le rond disparaît de la carte.
    canvas.addEventListener('mouseleave', hideMarker);
  }

  function sample(points) {
    if (points.length <= MAX_CHART_POINTS) return points;
    const step = Math.ceil(points.length / MAX_CHART_POINTS);
    const out = points.filter((_, i) => i % step === 0);
    if (out[out.length - 1] !== points[points.length - 1]) out.push(points[points.length - 1]);
    return out;
  }

  // Point du profil le plus proche d'une position de la carte (A-32, carte → profil).
  function nearestIndex(latlng) {
    const target = map.latLngToLayerPoint(latlng);
    let best = -1;
    let bestDistance = Infinity;
    samples.forEach((p, i) => {
      const d = target.distanceTo(map.latLngToLayerPoint([p.lat, p.lon]));
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    });
    return best;
  }

  function activate(index) {
    if (!chart || index < 0) return;
    const element = chart.getDatasetMeta(0).data[index];
    if (!element) return;
    chart.setActiveElements([{ datasetIndex: 0, index }]);
    chart.tooltip.setActiveElements([{ datasetIndex: 0, index }], { x: element.x, y: element.y });
    chart.update('none');
    showMarker(index);
  }

  function deactivate() {
    if (!chart) return;
    chart.setActiveElements([]);
    chart.tooltip.setActiveElements([], { x: 0, y: 0 });
    chart.update('none');
    hideMarker();
  }

  function renderHitLine(points) {
    hitLine?.remove();
    hitLine = null;
    if (!interactive || points.length < 2) return;
    hitLine = L.polyline(points.map((p) => [p.lat, p.lon]), { className: 'profile-hit', weight: 20, opacity: 0, bubblingMouseEvents: false });
    hitLine.on('mousemove click', (e) => activate(nearestIndex(e.latlng)));
    hitLine.on('mouseout', deactivate);
    hitLine.addTo(map);
  }

  return {
    // segments : ceux de la trace affichée (mis à jour à chaque modification).
    update(segments) {
      const profile = buildProfile(segments);
      renderStats(profileStats(profile), profile.hasElevation);
      const hasChart = profile.hasElevation && profile.points.length > 1;
      elements.chart.hidden = !hasChart;
      elements.empty.hidden = hasChart || profile.points.length < 2;
      samples = hasChart ? sample(profile.points) : [];
      hideMarker();
      renderHitLine(samples);
      if (!hasChart) return;
      if (!chart) createChart();
      chart.data.datasets[0].data = samples.map((p) => ({ x: p.distance / 1000, y: p.elevation }));
      chart.update('none');
    },
    // Mode édition : la trace sert à insérer des points (lot 5), pas à survoler le profil.
    setInteractive(value) {
      interactive = value;
      renderHitLine(samples);
    },
    // Lot 7 : cuts = kilomètres des coupures d'étape ; band = { from, to } (km) de l'étape mise en
    // évidence, ou null.
    setStages(cuts, band) {
      stageCuts = cuts;
      stageBand = band;
      chart?.update('none');
    },
    // Ma position sur la trace (lot C1-4), ou null.
    setPlace(value) {
      if (!place && !value) return;
      place = value;
      chart?.update('none');
    },
    // Langue changée : graduations et bulles retraduites.
    refresh() {
      chart?.update('none');
    },
    clear() {
      hideMarker();
      hitLine?.remove();
      hitLine = null;
      samples = [];
      place = null;
      chart?.destroy();
      chart = null;
    },
  };
}
