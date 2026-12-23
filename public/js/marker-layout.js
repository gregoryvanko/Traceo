// Géométrie des icônes de la carte, en pixels (pur, sans DOM ni Leaflet, testé par node:test) :
// fusion des icônes qui se chevauchent et positions de l'éventail. Affichage : marker-groups.js.

// Espace minimal gardé entre deux icônes : plus proches, elles fusionnent.
export const GAP = 4;

// Deux icônes centrées sur leur position ({ x, y, width, height }) se chevauchent-elles ?
export function overlaps(a, b, gap = GAP) {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + gap
    && Math.abs(a.y - b.y) < (a.height + b.height) / 2 + gap;
}

// Fusionne les points ({ x, y, … }) dont les icônes se chevaucheraient, jusqu'à ce qu'aucune icône
// n'en touche une autre. sizeOf(points) → [largeur, hauteur] de l'icône qui les représente : celle
// d'un groupe est plus large que celle d'un point seul, une fusion peut donc en entraîner une autre.
// Renvoie [{ x, y, width, height, points }], (x, y) étant le centre moyen des points.
export function mergeOverlapping(points, sizeOf) {
  const box = (members) => {
    const [width, height] = sizeOf(members);
    const mean = (key) => members.reduce((sum, p) => sum + p[key], 0) / members.length;
    return { x: mean('x'), y: mean('y'), width, height, points: members };
  };
  const placed = [];
  // Ordre fixe : le résultat ne dépend pas de l'ordre de chargement des randonnées et des points.
  for (const point of [...points].sort((a, b) => a.x - b.x || a.y - b.y)) {
    let group = box([point]);
    let hit = placed.findIndex((other) => overlaps(group, other));
    while (hit !== -1) {
      const [other] = placed.splice(hit, 1);
      group = box([...other.points, ...group.points]);
      hit = placed.findIndex((o) => overlaps(group, o));
    }
    placed.push(group);
  }
  return placed;
}

const MIN_RADIUS = 50;
const CIRCLE_MAX = 8;

// Décalages [x, y] de count icônes de côté size écartées autour de leur groupe : en cercle jusqu'à
// 8, en spirale au-delà. Elles ne se chevauchent pas entre elles.
export function fanOffsets(count, size) {
  const step = size + 10;
  if (count <= CIRCLE_MAX) {
    const radius = Math.max(MIN_RADIUS, count > 1 ? step / (2 * Math.sin(Math.PI / count)) : 0);
    return Array.from({ length: count }, (_, i) => {
      const angle = (2 * Math.PI * i) / count - Math.PI / 2;
      return [radius * Math.cos(angle), radius * Math.sin(angle)];
    });
  }
  const offsets = [];
  let turned = 0;
  for (let i = 0; i < count; i += 1) {
    const radius = MIN_RADIUS + (step * turned) / (2 * Math.PI);
    offsets.push([radius * Math.cos(turned - Math.PI / 2), radius * Math.sin(turned - Math.PI / 2)]);
    turned += (step * 1.1) / radius;
  }
  return offsets;
}
