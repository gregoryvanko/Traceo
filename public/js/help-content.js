// Contenu des aides (T-17, demande de Gregory, 24/12/2026). Pur, sans DOM : lu aussi par le serveur (HELP_IDS) et
// par les tests (chaque clé existe dans les deux langues).
//
// Une aide = des sections ; une section numérotée (steps) décrit des étapes. Chaque ligne a deux textes :
// help.<aide>.<ligne>.title et help.<aide>.<ligne>.text. member : ligne masquée sans compte.
// icon (help.js) : '#id' = icône de ce bouton de l'interface ; 'track:x', 'kind:x', 'hike', 'menu', 'group',
// 'locate', 'fullscreen', 'layers', 'pending', 'near' = dessins qui ne sont pas dans un bouton du HTML.
// Une fonction ajoutée ou retirée de ces écrans se répercute ici.

export const HELP = Object.freeze({
  map: {
    icon: 'layers',
    sections: [
      {
        id: 'buttons',
        rows: [
          { id: 'panel', icon: '#panel-toggle' },
          { id: 'search', icon: '#search-form [type="submit"]' },
          { id: 'locate', icon: 'locate' },
          { id: 'fullscreen', icon: 'fullscreen' },
          { id: 'layers', icon: 'layers' },
        ],
      },
      {
        id: 'menu',
        rows: [
          { id: 'menu', icon: 'menu' },
          { id: 'create', icon: '#create-toggle' },
          { id: 'records', icon: '#records-toggle', member: true },
          { id: 'find', icon: '#find-toggle' },
          { id: 'account', icon: '#account-toggle', member: true },
          { id: 'help', icon: '#help-toggle' },
        ],
      },
      {
        id: 'hike',
        rows: [
          { id: 'hike', icon: 'hike' },
          { id: 'stages', icon: '#track-stages-toggle' },
          { id: 'profile', icon: '#track-profile-toggle' },
          { id: 'follow', icon: '#track-follow', member: true },
          { id: 'edit', icon: '#track-edit', member: true },
        ],
      },
      {
        id: 'place',
        rows: [
          { id: 'place', icon: 'kind:bivouac' },
          { id: 'favorite', icon: '#place-favorite' },
          { id: 'share', icon: '#place-share' },
          { id: 'group', icon: 'group' },
        ],
      },
    ],
  },
  hike: {
    icon: 'hike',
    sections: [
      { id: 'steps', steps: true, rows: [{ id: 'name' }, { id: 'points' }, { id: 'adjust' }, { id: 'split' }, { id: 'finish' }] },
      {
        id: 'tools',
        rows: [
          { id: 'mode', icon: 'track:routed' },
          { id: 'undo', icon: '#track-undo' },
          { id: 'reverse', icon: '#track-reverse' },
          { id: 'loop', icon: '#track-loop' },
          { id: 'crosshair', icon: '#track-crosshair-toggle' },
          { id: 'details', icon: '#track-details' },
          { id: 'publish', icon: '#track-visibility' },
        ],
      },
      {
        id: 'menu',
        rows: [
          { id: 'bivouac', icon: 'track:bivouac' },
          { id: 'end', icon: 'track:end' },
          { id: 'free', icon: 'track:free' },
          { id: 'jump', icon: 'track:jump' },
          { id: 'delete', icon: 'track:trash' },
        ],
      },
      { id: 'more', rows: [{ id: 'stages', icon: '#track-stages-toggle' }, { id: 'import', icon: '#hike-import' }] },
    ],
  },
  place: {
    icon: 'kind:bivouac',
    sections: [
      { id: 'steps', steps: true, rows: [{ id: 'position' }, { id: 'sheet' }, { id: 'save' }, { id: 'photos' }] },
      {
        id: 'kinds',
        rows: [
          { id: 'bivouac', icon: 'kind:bivouac' },
          { id: 'water', icon: 'kind:water' },
          { id: 'viewpoint', icon: 'kind:viewpoint' },
          { id: 'danger', icon: 'kind:danger' },
        ],
      },
      {
        id: 'after',
        rows: [
          { id: 'pending', icon: 'pending' },
          { id: 'edit', icon: '#place-edit' },
          { id: 'move', icon: '#place-move' },
          { id: 'near', icon: 'near' },
          { id: 'track', icon: 'hike' },
        ],
      },
    ],
  },
});

export const HELP_IDS = Object.freeze(Object.keys(HELP));

// Toutes les clés de traduction d'une aide.
export function helpKeys(id) {
  return [
    `help.${id}.title`,
    `help.${id}.intro`,
    ...HELP[id].sections.flatMap((section) => [
      `help.${id}.section.${section.id}`,
      ...section.rows.flatMap((row) => [`help.${id}.${row.id}.title`, `help.${id}.${row.id}.text`]),
    ]),
  ];
}
