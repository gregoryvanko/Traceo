// Place d'une position GPS sur une trace (lot C1-4, C-13), sans DOM, testé par node:test.
//
// - À plus de FAR_METERS de la trace, augmentés de la précision du GPS à ce moment (moins de fausses
//   alertes), on est « loin de la trace » (décision de Gregory, 23/12/2026) ; le point le plus proche
//   reste donné.
// - Une trace qui revient sur ses pas passe plusieurs fois au même endroit : on compare la nouvelle
//   position à la dernière mesurée pour savoir dans quel sens on marche, et on retient le passage que la
//   trace parcourt dans ce sens (demande de Gregory, 23/12/2026).
//   · Premier point, ou arrêt sur place : sens inconnu. On garde le passage le plus proche de la dernière
//     place connue ; à défaut, le premier.
//   · Le GPS bouge même à l'arrêt : le sens ne se lit qu'après START_METERS de déplacement.
//   · Une fois le sens connu, il faut reculer de TURN_METERS pour changer de passage : revenir un peu en
//     arrière ne fait pas sauter à l'autre bout de la randonnée.

const FAR_METERS = 20;
export const START_METERS = 30;
export const TURN_METERS = 100;
// Deux passages sont jugés équivalents quand leur écart à la position ne dépasse pas la précision du
// GPS, bornée : un GPS très précis reste décalé du sentier dessiné, un GPS très imprécis ne dit rien.
const MIN_TOLERANCE = 10;
const MAX_TOLERANCE = 30;
// À distance presque égale devant et derrière, le passage de devant l'emporte : au bout d'un
// aller-retour, on repart vers l'arrivée.
const FORWARD_BONUS = 60;

const METERS_PER_DEGREE = 111195;
const lonScale = (lat) => Math.cos((lat * Math.PI) / 180) * METERS_PER_DEGREE;
const lonDelta = (d) => (d > 180 ? d - 360 : d < -180 ? d + 360 : d);

// Endroits où la trace s'approche le plus de la position, dans l'ordre de la trace :
// [{ distance (m depuis le départ), offset (m jusqu'à la position), elevation (ou null), lat, lon }].
// points : ceux de buildProfile (track-stats.js). position : { lat, lon, accuracy }.
export function passages(points, position) {
  if (points.length < 2) return [];
  // Plan local centré sur la position, en mètres.
  const scale = lonScale(position.lat);
  const x = (p) => lonDelta(p.lon - position.lon) * scale;
  const y = (p) => (p.lat - position.lat) * METERS_PER_DEGREE;

  // Point le plus proche sur chaque portion entre deux points de la trace.
  const offsets = new Float64Array(points.length - 1);
  const ratios = new Float64Array(points.length - 1);
  let min = Infinity;
  let ax = x(points[0]);
  let ay = y(points[0]);
  for (let i = 0; i < offsets.length; i += 1) {
    const bx = x(points[i + 1]);
    const by = y(points[i + 1]);
    if (points[i + 1].jump) offsets[i] = Infinity; // saut (transport) : on n'y marche pas
    else {
      const dx = bx - ax;
      const dy = by - ay;
      const length2 = dx * dx + dy * dy;
      const ratio = length2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length2)) : 0;
      ratios[i] = ratio;
      offsets[i] = Math.hypot(ax + ratio * dx, ay + ratio * dy);
      min = Math.min(min, offsets[i]);
    }
    ax = bx;
    ay = by;
  }
  if (min === Infinity) return [];

  const limit = min + Math.min(MAX_TOLERANCE, Math.max(MIN_TOLERANCE, position.accuracy || 0));
  const found = [];
  for (let i = 0; i < offsets.length; i += 1) {
    if (offsets[i] > limit) continue;
    // Bout de portion : la portion voisine s'approche davantage, c'est elle qui compte.
    if (ratios[i] === 0 && i > 0 && offsets[i - 1] < offsets[i]) continue;
    if (ratios[i] === 1 && i + 1 < offsets.length && offsets[i + 1] < offsets[i]) continue;
    const a = points[i];
    const b = points[i + 1];
    const between = (from, to) => from + (to - from) * ratios[i];
    found.push({
      distance: between(a.distance, b.distance),
      offset: offsets[i],
      elevation: a.elevation !== null && b.elevation !== null ? between(a.elevation, b.elevation) : null,
      lat: between(a.lat, b.lat),
      lon: between(a.lon, b.lon),
    });
  }
  return found;
}

// Passage le plus proche de la dernière place ; à défaut, le premier. À coût égal, le plus près.
function closest(list, last) {
  const cost = ({ distance }) => {
    if (last === null) return distance;
    return distance >= last ? Math.max(0, distance - last - FORWARD_BONUS) : last - distance;
  };
  return list.reduce((best, p) => {
    const diff = cost(p) - cost(best);
    return diff < 0 || (diff === 0 && p.offset < best.offset) ? p : best;
  });
}

// Part parcourue, en % entier : 100 seulement quand il ne reste rien.
export const donePercent = (done, total) => (done >= total ? 100 : Math.min(99, Math.round((done / total) * 100)));

export const farLimit = (position) => FAR_METERS + (position.accuracy || 0);
const metersBetween = (a, b) => Math.hypot(lonDelta(b.lon - a.lon) * lonScale(a.lat), (b.lat - a.lat) * METERS_PER_DEGREE);

// Suit une personne le long de la trace. last : dernière place connue (m depuis le départ), ou null.
export function createTrackFollower(last = null) {
  let reference = null; // position de comparaison pour lire le sens : { position, list }
  let directionKnown = false;

  // Avancée depuis la position de comparaison si on est sur ce passage : positive dans le sens de la trace.
  const progress = (place) => {
    const deltas = reference.list.map((p) => place.distance - p.distance);
    return deltas.reduce((best, d) => (Math.abs(d) < Math.abs(best) ? d : best));
  };

  return {
    get distance() { return last; },
    // Nouvelle position → null (trace vide) ou le passage retenu, avec far et total (longueur de la trace).
    move(points, position) {
      const list = passages(points, position);
      if (!list.length) return null;
      const total = points[points.length - 1].distance;
      let place = closest(list, last);
      // Loin de la trace : la place n'est pas retenue, et le sens sera relu au retour.
      const limit = farLimit(position);
      if (place.offset > limit) {
        reference = null;
        return { ...place, far: true, total };
      }
      if (reference) {
        const moved = metersBetween(reference.position, position);
        const needed = Math.max(directionKnown ? TURN_METERS : START_METERS, 2 * (position.accuracy || 0));
        const forward = progress(place) > 0;
        if (moved >= needed) {
          if (!forward) {
            const ahead = list.filter((p) => p.offset <= limit && progress(p) > 0);
            if (ahead.length) place = closest(ahead, last);
          }
          directionKnown = true;
          reference = { position, list };
        } else if (directionKnown && forward) reference = { position, list }; // recul compté depuis le plus loin
      } else reference = { position, list };
      last = place.distance;
      return { ...place, far: false, total };
    },
  };
}
