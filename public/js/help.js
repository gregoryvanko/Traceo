// Aides (T-17, demande de Gregory, 24/12/2026) : trois panneaux (la carte, créer une randonnée, créer un bivouac
// ou un POI), ouverts d'eux-mêmes une seule fois par compte, puis par « Aide » du menu, qui les liste.
// « Déjà vue » est gardé avec le compte (helpSeen, POST /api/account/help-seen), donc valable sur tous ses
// appareils. Sans compte, ou en suivi depuis l'appareil sans session, rien ne s'ouvre tout seul.
// Textes et ordre : help-content.js.

import { api } from './api.js';
import { HELP, HELP_IDS } from './help-content.js';
import { HIKE_ICON, kindIcon } from './places.js';
import { ICONS as TRACK_ICONS } from './track-editor.js';

const $ = (id) => document.getElementById(id);
const drawing = (body) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;

const DRAWINGS = {
  menu: drawing('<path d="M4 6h16M4 12h16M4 18h16"/>'),
  locate: drawing('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>'),
  fullscreen: drawing('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  layers: drawing('<path d="m12 3 9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5"/>'),
  group: drawing('<circle cx="8" cy="8" r="4"/><circle cx="16" cy="8" r="4"/><circle cx="12" cy="15.5" r="4"/>'),
  pending: drawing('<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>'),
  near: drawing('<circle cx="12" cy="12" r="9" stroke-dasharray="3 3.3"/><circle cx="12" cy="12" r="2.5"/>'),
};

function helpIcon(name) {
  const el = document.createElement('span');
  el.className = 'help-row__icon';
  el.setAttribute('aria-hidden', 'true');
  if (name.startsWith('#')) {
    // Le même dessin que le bouton décrit : il le suit s'il change.
    const icon = document.querySelector(`${name} svg`)?.cloneNode(true);
    if (icon) el.append(icon);
  } else if (name.startsWith('kind:')) {
    const kind = name.slice(5);
    el.className = `help-row__icon place-card__icon place-marker--${kind}`;
    el.innerHTML = kindIcon(kind, 18);
  } else if (name === 'hike') {
    el.className = 'help-row__icon place-card__icon place-card__icon--hike';
    el.innerHTML = HIKE_ICON;
  } else el.innerHTML = name.startsWith('track:') ? TRACK_ICONS[name.slice(6)] : DRAWINGS[name];
  return el;
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

export function setupHelp({ t, getUser, onClose }) {
  const dialog = $('help-dialog');
  const title = $('help-title');
  const body = $('help-body');
  let closed = null; // fin de l'ouverture en cours : une création attend que l'aide soit fermée

  function show(heading, nodes, { back = false, action = null } = {}) {
    title.textContent = heading;
    body.replaceChildren(...nodes);
    $('help-back').hidden = !back;
    $('help-done').hidden = !action;
    if (action) $('help-done').textContent = t(action);
    if (!dialog.open) dialog.showModal();
    else title.focus();
    body.scrollTop = 0;
  }

  function rowNode(id, row, { steps }) {
    const item = element('li', 'help-row');
    if (!steps) item.append(helpIcon(row.icon));
    const text = element('div', 'help-row__text');
    text.append(element('strong', '', t(`help.${id}.${row.id}.title`)), element('span', '', t(`help.${id}.${row.id}.text`)));
    item.append(text);
    return item;
  }

  function sectionNodes(id, section) {
    const list = element(section.steps ? 'ol' : 'ul', section.steps ? 'help-rows help-rows--steps' : 'help-rows');
    list.append(...section.rows.filter((row) => !row.member || getUser()).map((row) => rowNode(id, row, section)));
    return [element('h3', 'help-section', t(`help.${id}.section.${section.id}`)), list];
  }

  function open(id, options) {
    show(t(`help.${id}.title`), [element('p', '', t(`help.${id}.intro`)), ...HELP[id].sections.flatMap((s) => sectionNodes(id, s))], options);
    markSeen(id);
  }

  function openList() {
    const list = element('div', 'create-choices');
    list.append(...HELP_IDS.map((id) => {
      const button = element('button', 'create-choice');
      button.type = 'button';
      button.append(helpIcon(HELP[id].icon), element('span', '', t(`help.${id}.title`)));
      button.addEventListener('click', () => open(id, { back: true, action: 'help.close' }));
      return button;
    }));
    show(t('help.title'), [list]);
  }

  // Lue une fois, même depuis le menu : elle ne s'ouvrira plus d'elle-même. Sans réponse du serveur, elle
  // pourra revenir à la prochaine visite.
  function markSeen(id) {
    const user = getUser();
    if (!user?.helpSeen || user.helpSeen.includes(id)) return;
    user.helpSeen.push(id);
    api('POST', '/account/help-seen', { help: id });
  }

  // Premier usage : ouvre l'aide si ce compte ne l'a jamais vue ; la promesse se termine quand elle est fermée,
  // ou aussitôt s'il n'y a rien à montrer.
  function first(id) {
    const seen = getUser()?.helpSeen;
    if (!seen || seen.includes(id) || dialog.open) return Promise.resolve();
    return new Promise((resolve) => {
      closed = resolve;
      open(id, { action: id === 'map' ? 'help.close' : 'help.start' });
    });
  }

  dialog.addEventListener('close', () => {
    onClose?.();
    closed?.();
    closed = null;
  });
  dialog.querySelector('[data-action="cancel"]').addEventListener('click', () => dialog.close());
  $('help-done').addEventListener('click', () => dialog.close());
  $('help-back').addEventListener('click', openList);

  return { first, openList, close: () => dialog.close() };
}
