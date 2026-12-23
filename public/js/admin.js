// Écran d'administration (lot 11), visible et utilisable par l'administrateur seul : les routes
// /api/admin sont de toute façon refusées côté serveur à tout autre utilisateur.
// Une page opaque par-dessus la carte (choix de Claude, à valider), ouverte par le menu hamburger,
// en sept onglets à icônes :
//   - utilisateurs (ADM-03) : liste, toucher = sa fiche « Mon compte », en lecture ; logs d'un utilisateur, suppression confirmée (ADM-04) ;
//   - randonnées (ADM-09) : liste globale, privées comprises ; toucher = l'ouvrir sur la carte ;
//     menu ⋯ : renommer, exporter, supprimer (dialogues de « Mes randonnées ») ;
//   - bivouacs et POI (ADM-09) : liste globale ; toucher = sa fiche, dans le panneau, sur la carte ;
//     corbeille = supprimer, confirmé (demande de Gregory, 24/12/2026) ;
//   - demandes (18/12/2026) : déplacer, supprimer un bivouac / POI communautaire, retirer la photo
//     d'un autre ; accepter (exécutée) ou refuser (sans motif) ; toucher = la fiche du point ;
//     un déplacement montre la position actuelle et la proposée sur une petite carte (move-map.js) ;
//   - avis (B-35, lot B8) : liste globale ; toucher = le contenu visé ; corbeille = supprimer, confirmé ;
//   - logs (ADM-05, ADM-06) : filtres type, utilisateur, adresse IP, période ; détail au toucher ; « plus anciens » ;
//   - paramètres (ADM-16, ADM-13) : attente avant publication, conservation des logs, profil BRouter ; enregistrés seuls.

import { api } from './api.js';
import { kindIcon, placeIcon } from './places.js';
import { starIcon } from './reviews.js';
import { createMoveMap } from './move-map.js';
import { haversine } from './track-stats.js';

const $ = (id) => document.getElementById(id);

function normalize(text) {
  return String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// onOpenHike(id) : ouvrir une randonnée sur la carte ; onOpenPlace(kind, id) : la fiche d'un bivouac
// ou d'un POI ; onHikeAction(action, hike, done) : renommer, publier, exporter ou supprimer avec
// les dialogues de « Mes randonnées » (menu ⋯, choix 15 de Gregory, 16/12/2026).
// onOpenAccount(user) : la fiche « Mon compte » d'un utilisateur, en lecture.
// onPlacesChanged(deleted) : un point a changé (demande acceptée) ou a été supprimé, deleted = { kind, id }
// (carte, fiche et randonnée ouvertes dessous à jour).
export function setupAdmin({ getUser, t, getLanguage, onUnauthorized, onMessage, onOpenHike, onOpenPlace, onOpenAccount, onHikeAction, onClose, onPlacesChanged }) {
  const view = $('admin-view');
  let tab = 'users';
  let users = null;
  let hikes = null;
  let places = null;
  let requests = null;
  let reviews = null;
  let logs = [];
  let logsNext = null;
  let logsLoaded = false;
  let settings = null;
  let defaults = null;
  let pendingDelete = null; // { item } : utilisateur à supprimer ; { request } : suppression demandée à accepter ; { review } : avis ; { place } : bivouac ou POI

  // ---- Formats ----------------------------------------------------------------

  const lang = () => getLanguage();
  const formatDate = (value) => (value ? new Date(value).toLocaleDateString(lang(), { day: '2-digit', month: '2-digit', year: 'numeric' }) : t('admin.never'));
  const formatDateTime = (value) => new Date(value).toLocaleString(lang(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const formatKm = (m) => t('hikes.km', { value: ((m ?? 0) / 1000).toLocaleString(lang(), { maximumFractionDigits: 1 }) });
  const ownerName = (owner) => owner?.login ?? t('admin.deletedUser');

  function errorKey(code) {
    const key = `error.${code}`;
    return t(key) === key ? 'error.UNKNOWN' : key;
  }

  // Erreur d'un appel : session expirée → retour à la connexion ; sinon message. Renvoie true si échec.
  function failed(res, box) {
    if (res.ok) return false;
    if (res.status === 401) {
      onUnauthorized();
      return true;
    }
    if (box) {
      box.textContent = t(errorKey(res.code));
      box.hidden = false;
    } else onMessage(errorKey(res.code), 'error');
    return true;
  }

  function setStatus(id, key, params) {
    const el = $(id);
    el.textContent = key ? t(key, params) : '';
    el.hidden = !key;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Petite statistique avec icône (même dessin que les cartes de « Mes randonnées »).
  const ICONS = {
    hikes: '<path d="M4 18c4 0 4-12 8-12s4 12 8 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    bivouacs: '<path d="M2 20h20M12 4 3 20M12 4l9 16M12 13l-3 7M12 13l3 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    pois: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.3" fill="none" stroke="currentColor" stroke-width="2"/>',
    stages: '<path d="M5 21V4M5 4h11l-2 4 2 4H5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    public: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></g>',
    private: '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></g>',
    user: '<circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c1-4.5 4.3-6.5 8-6.5s7 2 8 6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
    cross: '<path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    more: '<g fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></g>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    logs: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8.2 8 9 4.6-.8 8-4.5 8-9V6l-8-3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m8.5 12 2.5 2.5 4.5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  };
  const icon = (name, size = 15) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

  function stat(name, value, titleKey) {
    const span = el('span', 'hike-stat');
    span.title = t(titleKey);
    span.innerHTML = icon(name);
    span.append(el('span', '', String(value)));
    return span;
  }

  function iconButton(name, labelKey, onClick, className = '') {
    const button = el('button', `icon-button admin-row__action ${className}`.trim());
    button.type = 'button';
    button.innerHTML = icon(name, 20);
    button.setAttribute('aria-label', t(labelKey));
    button.title = t(labelKey);
    button.addEventListener('click', onClick);
    return button;
  }

  // ---- Onglets --------------------------------------------------------------------

  function showTab(name) {
    tab = name;
    for (const button of view.querySelectorAll('[data-admin-tab]')) {
      button.setAttribute('aria-selected', String(button.dataset.adminTab === name));
    }
    for (const pane of view.querySelectorAll('[data-admin-pane]')) pane.hidden = pane.dataset.adminPane !== name;
    $('admin-section').textContent = t(`admin.tab.${name}`);
    if (name === 'users') loadUsers();
    if (name === 'hikes') loadHikes();
    if (name === 'places') loadPlaces();
    if (name === 'requests') loadRequests();
    if (name === 'reviews') loadReviews();
    if (name === 'logs') {
      if (!users) loadUsers();
      if (!logsLoaded) loadLogs();
    }
    if (name === 'settings') {
      loadAppSettings();
      loadSettings();
    }
  }

  for (const button of view.querySelectorAll('[data-admin-tab]')) {
    button.addEventListener('click', () => showTab(button.dataset.adminTab));
  }
  $('admin-close').addEventListener('click', () => close());

  // ---- Utilisateurs ---------------------------------------------------------------

  async function loadUsers() {
    if (!users) setStatus('admin-users-status', 'app.loading');
    const res = await api('GET', '/admin/users');
    if (failed(res)) return;
    users = res.data.users;
    renderUsers();
    renderUserFilter();
  }

  function renderUsers() {
    const list = $('admin-users');
    list.replaceChildren();
    if (!users) return;
    const query = normalize($('admin-users-search').value.trim());
    const shown = users.filter((u) => !query || normalize(u.login).includes(query));
    setStatus('admin-users-status', shown.length ? 'admin.users.count' : 'admin.empty', { count: shown.length, total: users.length });
    for (const user of shown) {
      const li = el('li', 'admin-row admin-row--full');
      const body = el('button', 'admin-row__body admin-row__open');
      body.type = 'button';
      body.title = t('admin.users.open');
      body.addEventListener('click', () => onOpenAccount(user));
      const title = el('span', 'admin-row__title', user.login);
      if (user.role === 'admin') {
        const badge = el('span', 'admin-badge');
        badge.innerHTML = icon('shield', 16);
        badge.title = t('app.admin');
        badge.setAttribute('role', 'img');
        badge.setAttribute('aria-label', t('app.admin'));
        title.append(' ', badge);
      }
      const stats = el('span', 'hike-stats');
      stats.append(stat('hikes', user.hikes, 'admin.users.hikes'), stat('bivouacs', user.bivouacs, 'admin.users.bivouacs'), stat('pois', user.pois, 'admin.users.pois'));
      const meta = el('span', 'admin-row__meta', t('admin.users.dates', { created: formatDate(user.createdAt), seen: formatDate(user.lastSeenAt) }));
      body.append(title, stats, meta);
      li.append(body);
      li.append(iconButton('logs', 'admin.users.logs', () => {
        $('admin-logs-user').value = user.login;
        $('admin-logs-type').value = '';
        loadLogs();
        showTab('logs');
      }));
      // Le compte administrateur ne se supprime pas (recréé depuis le .env à chaque démarrage).
      if (user.role !== 'admin') li.append(iconButton('trash', 'admin.users.delete', () => openDeleteUser(user), 'admin-row__action--danger'));
      list.append(li);
    }
  }
  $('admin-users-search').addEventListener('input', renderUsers);

  // ---- Randonnées -----------------------------------------------------------------

  async function loadHikes() {
    if (!hikes) setStatus('admin-hikes-status', 'app.loading');
    const res = await api('GET', '/admin/hikes');
    if (failed(res)) return;
    hikes = res.data.hikes;
    if (res.data.truncated) onMessage('admin.truncated');
    renderHikes();
  }

  function renderHikes() {
    const list = $('admin-hikes');
    list.replaceChildren();
    if (!hikes) return;
    const query = normalize($('admin-hikes-search').value.trim());
    const shown = hikes.filter((h) => !query || normalize(h.title).includes(query) || normalize(ownerName(h.owner)).includes(query));
    setStatus('admin-hikes-status', shown.length ? 'admin.hikes.count' : 'admin.empty', { count: shown.length, total: hikes.length });
    for (const hike of shown) {
      const li = el('li', 'admin-row admin-row--full');
      const open = el('button', 'admin-row__body admin-row__open');
      open.type = 'button';
      open.title = t('hikes.open');
      const stats = el('span', 'hike-stats');
      stats.append(stat('hikes', formatKm(hike.distance), 'hikes.stat.distance'));
      // Randonnée sans trace : pas d'étapes affichées (A-70, 18/12/2026).
      if (hike.stageCount) stats.append(stat('stages', hike.stageCount, 'hikes.stat.stages'));
      // Publique (globe bleu) ou privée (cadenas gris), en icône seule (demande de Gregory, 23/12/2026).
      const visibility = hike.visibility === 'public' ? 'public' : 'private';
      const badge = el('span', `hike-stat admin-visibility--${visibility}`);
      badge.innerHTML = icon(visibility, 16);
      badge.title = t(`hikes.visibility.${visibility}`);
      badge.setAttribute('role', 'img');
      badge.setAttribute('aria-label', badge.title);
      stats.append(badge);
      const owner = el('span', 'admin-row__meta admin-owner');
      owner.innerHTML = icon('user', 14);
      owner.append(el('span', '', ownerName(hike.owner)), el('span', '', `· ${formatDate(hike.updatedAt)}`));
      open.append(el('span', 'admin-row__title', hike.title), stats, owner);
      open.addEventListener('click', () => {
        close();
        onOpenHike(hike.id);
      });
      const more = iconButton('more', 'hikes.actions', () => openHikeMenu(hike, more));
      more.setAttribute('aria-haspopup', 'menu');
      more.setAttribute('aria-expanded', 'false');
      li.append(open, more);
      list.append(li);
    }
  }
  $('admin-hikes-search').addEventListener('input', renderHikes);

  // Menu ⋯ d'une randonnée : mêmes actions que « Mes randonnées » (renommer, exporter,
  // supprimer), mêmes dialogues. Une seule copie du menu, placée sous le bouton touché.
  const hikeMenu = $('admin-hike-menu');
  let menuFor = null; // { hike, button }

  function openHikeMenu(hike, button) {
    closeHikeMenu();
    menuFor = { hike, button };
    button.setAttribute('aria-expanded', 'true');
    // Lot B1 : l'administrateur dépublie toute randonnée, mais ne publie que les siennes.
    const isPublic = hike.visibility === 'public';
    hikeMenu.querySelector('[data-action="publish"]').hidden = isPublic || hike.owner?.id !== getUser()?.id;
    hikeMenu.querySelector('[data-action="unpublish"]').hidden = !isPublic;
    hikeMenu.hidden = false;
    const box = button.getBoundingClientRect();
    const host = view.getBoundingClientRect();
    let top = box.bottom - host.top + view.scrollTop + 4;
    if (box.bottom + hikeMenu.offsetHeight + 8 > host.bottom) top = box.top - host.top + view.scrollTop - hikeMenu.offsetHeight - 4;
    hikeMenu.style.top = `${Math.max(0, top)}px`;
    hikeMenu.style.left = `${box.right - host.left - hikeMenu.offsetWidth}px`;
    hikeMenu.querySelector('[role="menuitem"]').focus();
  }

  function closeHikeMenu({ restoreFocus = false } = {}) {
    if (!menuFor) return;
    hikeMenu.hidden = true;
    menuFor.button.setAttribute('aria-expanded', 'false');
    if (restoreFocus) menuFor.button.focus();
    menuFor = null;
  }

  for (const item of hikeMenu.querySelectorAll('[data-action]')) {
    item.addEventListener('click', () => {
      const hike = menuFor?.hike;
      closeHikeMenu();
      if (hike) onHikeAction(item.dataset.action, hike, hikeActionDone);
    });
  }
  hikeMenu.addEventListener('keydown', (event) => {
    const items = [...hikeMenu.querySelectorAll('[role="menuitem"]:not([hidden])')];
    const index = items.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeHikeMenu({ restoreFocus: true });
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
    } else if (event.key === 'Tab') closeHikeMenu();
  });
  document.addEventListener('pointerdown', (event) => {
    if (menuFor && !hikeMenu.contains(event.target) && !menuFor.button.contains(event.target)) closeHikeMenu();
  });
  view.addEventListener('scroll', () => closeHikeMenu(), { passive: true });

  // Résultat d'une action du menu : la liste globale est mise à jour sur place.
  function hikeActionDone(action, result) {
    if (!hikes) return;
    if (action === 'delete') hikes = hikes.filter((h) => h.id !== result.id);
    if (action === 'visibility') hikes = hikes.map((h) => (h.id === result.id ? { ...h, visibility: result.visibility, publishedAt: result.publishedAt, updatedAt: result.updatedAt } : h));
    if (action === 'rename') hikes = hikes.map((h) => (h.id === result.id ? { ...h, title: result.title, updatedAt: result.updatedAt } : h));
    renderHikes();
    return undefined;
  }

  // ---- Bivouacs et POI ------------------------------------------------------------

  async function loadPlaces() {
    if (!places) setStatus('admin-places-status', 'app.loading');
    const res = await api('GET', '/admin/places');
    if (failed(res)) return;
    places = res.data.places;
    if (res.data.truncated) onMessage('admin.truncated');
    renderPlaces();
  }

  function renderPlaces() {
    const list = $('admin-places');
    list.replaceChildren();
    if (!places) return;
    const kind = $('admin-places-filter').value;
    const query = normalize($('admin-places-search').value.trim());
    const shown = places.filter((p) => (kind === 'all' || p.kind === kind)
      && (!query || normalize(p.name).includes(query) || normalize(ownerName(p.creator)).includes(query)));
    setStatus('admin-places-status', shown.length ? 'admin.places.count' : 'admin.empty', { count: shown.length, total: places.length });
    for (const place of shown) {
      const li = el('li', 'admin-row admin-row--full');
      const open = el('button', 'admin-row__body admin-row__open admin-row__open--place');
      open.type = 'button';
      open.title = t('admin.places.open');
      const iconBox = el('span', `place-card__icon place-marker--${place.kind}`);
      iconBox.innerHTML = placeIcon(place, 18);
      const text = el('span', 'place-card__body');
      text.append(el('span', 'admin-row__title', place.name || t(`places.kind.${place.kind}`)));
      const owner = el('span', 'admin-row__meta admin-owner');
      owner.innerHTML = icon('user', 14);
      owner.append(el('span', '', ownerName(place.creator)));
      if (place.kind === 'bivouac') owner.append(el('span', '', `· ${t('admin.places.usedBy', { count: place.hikes ?? 0 })}`));
      owner.append(el('span', '', `· ${formatDate(place.updatedAt)}`));
      // Visible de son créateur seulement pendant ses 24 h (COM-01), comme dans « Mes enregistrements ».
      if (place.pending) owner.append(el('span', '', `· ${t('places.pending')}`));
      text.append(owner);
      open.append(iconBox, text);
      open.addEventListener('click', () => {
        close();
        onOpenPlace(place.kind, place.id);
      });
      li.append(open, iconButton('trash', 'places.delete', () => confirmDeletePlace(place), 'admin-row__action--danger'));
      list.append(li);
    }
  }
  $('admin-places-filter').addEventListener('change', renderPlaces);
  $('admin-places-search').addEventListener('input', renderPlaces);

  // ---- Demandes (décisions de Gregory, 18/12/2026) -------------------------------------------

  function renderBadge() {
    const badge = $('admin-requests-badge');
    const n = requests?.length ?? 0;
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.hidden = !n;
  }

  async function loadRequests() {
    if (!requests) setStatus('admin-requests-status', 'app.loading');
    const res = await api('GET', '/admin/requests');
    if (failed(res)) return;
    requests = res.data.requests;
    renderRequests();
  }

  // Petites cartes des déplacements : créées quand elles deviennent visibles (onglet ouvert, liste
  // défilée), pour ne pas télécharger les fonds de carte de toute la liste d'un coup.
  const moveMaps = [];
  const pendingMoveMaps = new Map(); // conteneur → demande
  const moveMapObserver = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      const r = pendingMoveMaps.get(target);
      if (!isIntersecting || !r) continue;
      moveMapObserver.unobserve(target);
      pendingMoveMaps.delete(target);
      moveMaps.push(createMoveMap(target, { from: r.place, to: r, kind: r.place.kind, iconHtml: kindIcon(r.place.kind, 18), t, lang: getLanguage() }));
    }
  });
  function clearMoveMaps() {
    moveMapObserver.disconnect();
    pendingMoveMaps.clear();
    for (const map of moveMaps.splice(0)) map.remove();
  }
  function moveMapBox(r) {
    const box = el('div', 'move-map');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', t('admin.requests.map'));
    pendingMoveMaps.set(box, r);
    return box;
  }
  function moveDistance(r) {
    const m = haversine([r.place.lon, r.place.lat], [r.lon, r.lat]);
    return m < 1000 ? t('admin.requests.meters', { value: Math.round(m) }) : formatKm(m);
  }

  function renderRequests() {
    const list = $('admin-requests');
    clearMoveMaps();
    list.replaceChildren();
    renderBadge();
    if (!requests) return;
    setStatus('admin-requests-status', requests.length ? '' : 'admin.requests.empty');
    for (const r of requests) {
      const li = el('li', 'admin-row admin-row--full admin-row--request');
      const open = el('button', 'admin-row__body admin-row__open admin-row__open--place');
      open.type = 'button';
      open.title = t('admin.places.open');
      const iconBox = el('span', `place-card__icon place-marker--${r.place.kind}`);
      iconBox.innerHTML = placeIcon(r.place, 18);
      const text = el('span', 'place-card__body');
      text.append(el('span', 'admin-row__title', t(`admin.requests.kind.${r.kind}`, { name: r.place.name || t(`places.kind.${r.place.kind}`) })));
      const meta = el('span', 'admin-row__meta admin-owner');
      meta.innerHTML = icon('user', 14);
      meta.append(el('span', '', ownerName(r.requester)));
      meta.append(el('span', '', `· ${formatDateTime(r.createdAt)}`));
      text.append(meta);
      if (r.comment) text.append(el('span', 'admin-row__meta admin-request__comment', `« ${r.comment} »`));
      if (r.kind === 'edit') text.append(changesList(r));
      if (r.kind === 'move') text.append(el('span', 'admin-row__meta', t('admin.requests.distance', { distance: moveDistance(r) })));
      open.append(iconBox, text);
      open.addEventListener('click', () => {
        close();
        onOpenPlace(r.place.kind, r.place.id);
      });
      li.append(open);
      // Accepter une suppression : confirmation (geste irréversible, décision de Gregory, 18/12/2026).
      li.append(iconButton('check', 'admin.requests.accept', () => (r.kind === 'delete' ? confirmAcceptDelete(r) : decide(r, 'accept'))));
      li.append(iconButton('cross', 'admin.requests.refuse', () => decide(r, 'refuse'), 'admin-row__action--danger'));
      if (r.kind === 'move') {
        const box = moveMapBox(r);
        li.classList.add('admin-row--map');
        li.append(box);
        moveMapObserver.observe(box);
      }
      list.append(li);
    }
  }

  // Modification proposée : chaque champ qui change, « actuel → proposé », comparé à la fiche telle
  // qu'elle est maintenant (choix de Claude, à valider).
  const clip = (text) => (text.length > 80 ? `${text.slice(0, 79)}…` : text);
  function shownValue(field, value, sub) {
    if (value === null || value === undefined || value === '') return t('admin.requests.empty');
    if (field === 'type') return t(`places.kind.${value}`);
    if (field === 'elevation') return `${value} m`;
    if (field === 'attributes') return sub === 'tentCapacity' ? String(value) : t(`places.tristate.${value}`);
    return clip(String(value));
  }
  function changesList(r) {
    const ul = el('ul', 'admin-request__changes');
    const add = (label, before, after) => {
      const li = el('li', '');
      li.append(el('span', 'admin-request__field', `${label} : `), el('span', 'admin-request__before', before), el('span', '', ' → '), el('strong', '', after));
      ul.append(li);
    };
    for (const [field, value] of Object.entries(r.changes ?? {})) {
      if (field === 'attributes') {
        for (const [sub, v] of Object.entries(value ?? {})) {
          const before = r.current?.attributes?.[sub];
          if (before === v) continue;
          add(t(`admin.requests.field.${sub}`), shownValue(field, before, sub), shownValue(field, v, sub));
        }
      } else {
        const before = field === 'type' ? r.current?.kind : r.current?.[field];
        add(t(`admin.requests.field.${field}`), shownValue(field, before), shownValue(field, value));
      }
    }
    return ul;
  }

  // Accepter (exécuter) ou refuser une demande ; sans confirmation (choix de Claude, à valider).
  async function decide(request, action) {
    const res = await api('POST', `/admin/requests/${encodeURIComponent(request.id)}/${action}`);
    // Déjà traitée, ou point supprimé entre-temps : la demande disparaît aussi.
    if (res.status !== 404 && failed(res)) return;
    places = null;
    // Une acceptation peut en clore d'autres (même point supprimé, autres déplacements) : liste rechargée.
    if (action === 'accept') await loadRequests();
    else {
      requests = requests.filter((r) => r.id !== request.id);
      renderRequests();
    }
    onMessage(res.status === 404 ? 'admin.requests.gone' : action === 'accept' ? 'admin.requests.accepted' : 'admin.requests.refused');
    onPlacesChanged?.(action === 'accept' && request.kind === 'delete' && res.ok ? { kind: request.place.kind, id: request.place.id } : undefined);
  }

  // ---- Avis (B-35, lot B8) ----------------------------------------------------------

  async function loadReviews() {
    if (!reviews) setStatus('admin-reviews-status', 'app.loading');
    const res = await api('GET', '/admin/reviews');
    if (failed(res)) return;
    reviews = res.data.reviews;
    if (res.data.truncated) onMessage('admin.truncated');
    renderReviews();
  }

  function renderReviews() {
    const list = $('admin-reviews');
    list.replaceChildren();
    if (!reviews) return;
    const query = normalize($('admin-reviews-search').value.trim());
    const shown = reviews.filter((r) => !query || [r.comment, r.target.title, ownerName(r.author)].some((text) => normalize(text).includes(query)));
    setStatus('admin-reviews-status', shown.length ? 'admin.reviews.count' : 'admin.empty', { count: shown.length, total: reviews.length });
    for (const review of shown) {
      const { target } = review;
      const li = el('li', 'admin-row admin-row--full');
      const open = el('button', 'admin-row__body admin-row__open');
      open.type = 'button';
      open.title = t('admin.reviews.open');
      const title = el('span', 'admin-row__title admin-review__title');
      title.innerHTML = target.kind === 'hike' ? icon('hikes', 16) : icon('bivouacs', 16);
      title.append(el('span', '', target.title));
      const stars = el('span', 'review__stars');
      stars.innerHTML = [1, 2, 3, 4, 5].map((n) => starIcon(n <= review.rating, 15)).join('');
      stars.setAttribute('role', 'img');
      stars.setAttribute('aria-label', t('reviews.stars', { count: review.rating }));
      const meta = el('span', 'admin-row__meta admin-owner');
      meta.innerHTML = icon('user', 14);
      meta.append(el('span', '', ownerName(review.author)), el('span', '', `· ${formatDate(review.updatedAt)}`));
      // Randonnée redevenue privée : son avis est caché de tous, sauf ici.
      if (target.visibility === 'private') meta.append(el('span', '', `· ${t('admin.reviews.hidden')}`));
      open.append(title, stars, el('span', 'review__text', review.comment), meta);
      open.addEventListener('click', () => {
        close();
        if (target.kind === 'hike') onOpenHike(target.id);
        else onOpenPlace(target.kind, target.id);
      });
      li.append(open, iconButton('trash', 'reviews.delete', () => confirmDeleteReview(review), 'admin-row__action--danger'));
      list.append(li);
    }
  }
  $('admin-reviews-search').addEventListener('input', renderReviews);

  // ---- Suppression (utilisateur, avis, bivouac ou POI) ------------------------------------------

  const deleteDialog = $('admin-delete-dialog');
  const deleteForm = deleteDialog.querySelector('form');
  const deleteError = deleteForm.querySelector('[data-role="error"]');

  async function openDeleteUser(user) {
    // Ce que la suppression effacerait, pour le dire avant de confirmer.
    const res = await api('GET', `/admin/users/${encodeURIComponent(user.id)}/footprint`);
    if (failed(res)) return;
    const f = res.data;
    pendingDelete = { item: user };
    deleteError.hidden = true;
    $('admin-delete-text').textContent = t('admin.users.deleteQuestion', { login: user.login });
    $('admin-delete-detail').textContent = t('admin.users.deleteDetail', { hikes: f.hikes, bivouacs: f.bivouacs + (f.pois ?? 0) })
      + (f.reviews ? ` ${t('admin.users.deleteReviews', { count: f.reviews })}` : '')
      + (f.keptHikes ? ` ${t('admin.users.deleteKeptHikes', { count: f.keptHikes })}` : '')
      + (f.kept ? ` ${t('admin.users.deleteKept', { count: f.kept })}` : '');
    $('admin-delete-extra').textContent = f.otherHikes ? t('admin.users.deleteShared', { count: f.otherHikes }) : '';
    $('admin-delete-extra').hidden = !f.otherHikes;
    deleteDialog.showModal();
  }

  function confirmAcceptDelete(request) {
    pendingDelete = { request };
    deleteError.hidden = true;
    const name = request.place.name || t(`places.kind.${request.place.kind}`);
    $('admin-delete-text').textContent = t('admin.requests.deleteQuestion', { name });
    $('admin-delete-detail').textContent = t('admin.requests.deleteDetail', { login: ownerName(request.requester) });
    $('admin-delete-extra').hidden = true;
    deleteDialog.showModal();
  }

  function confirmDeleteReview(review) {
    pendingDelete = { review };
    deleteError.hidden = true;
    $('admin-delete-text').textContent = t('reviews.delete.other', { login: ownerName(review.author) });
    $('admin-delete-detail').textContent = t('admin.reviews.deleteDetail', { title: review.target.title });
    $('admin-delete-extra').hidden = true;
    deleteDialog.showModal();
  }

  async function deleteReview(review) {
    const { target } = review;
    const path = target.kind === 'hike' ? 'hikes' : 'bivouacs';
    const res = await api('DELETE', `/${path}/${encodeURIComponent(target.id)}/reviews/${encodeURIComponent(review.id)}`);
    // Déjà supprimé ailleurs : le résultat est le même.
    if (res.status !== 404 && failed(res, deleteError)) return;
    deleteDialog.close();
    pendingDelete = null;
    reviews = reviews.filter((r) => r.id !== review.id);
    renderReviews();
    onMessage('admin.reviews.deleted');
  }

  // Même suppression que depuis la fiche (décision de Gregory, 15/12/2026) : elle est directe pour
  // l'administrateur, sans passer par une demande.
  function confirmDeletePlace(place) {
    pendingDelete = { place };
    deleteError.hidden = true;
    const name = place.name || t(`places.kind.${place.kind}`);
    $('admin-delete-text').textContent = t(`places.delete.confirm.${place.kind === 'bivouac' ? 'bivouac' : 'poi'}`, { name });
    $('admin-delete-detail').textContent = t('admin.places.deleteDetail');
    const waiting = requests?.filter((r) => r.place.id === place.id).length ?? 0;
    const extra = [
      place.hikes ? t('admin.places.deleteUsed', { count: place.hikes }) : '',
      waiting ? t('admin.places.deleteRequests', { count: waiting }) : '',
    ].filter(Boolean).join(' ');
    $('admin-delete-extra').textContent = extra;
    $('admin-delete-extra').hidden = !extra;
    deleteDialog.showModal();
  }

  async function deletePlace(place) {
    const res = await api('DELETE', `/${place.kind === 'bivouac' ? 'bivouacs' : 'pois'}/${encodeURIComponent(place.id)}`);
    // Déjà supprimé ailleurs : le résultat est le même.
    if (res.status !== 404 && failed(res, deleteError)) return;
    deleteDialog.close();
    pendingDelete = null;
    places = places?.filter((p) => p.id !== place.id) ?? null;
    reviews = null; // les siens sont supprimés avec lui
    renderPlaces();
    loadRequests(); // celles qui le visaient aussi : nombre de l'onglet à jour
    onMessage('admin.places.deleted');
    onPlacesChanged?.({ kind: place.kind, id: place.id });
  }

  deleteDialog.querySelector('[data-action="cancel"]').addEventListener('click', () => deleteDialog.close());
  deleteForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!pendingDelete) return;
    if (pendingDelete.request) {
      const { request } = pendingDelete;
      pendingDelete = null;
      deleteDialog.close();
      await decide(request, 'accept');
      return;
    }
    const button = deleteForm.querySelector('button[type="submit"]');
    button.disabled = true;
    if (pendingDelete.review) {
      await deleteReview(pendingDelete.review);
      button.disabled = false;
      return;
    }
    if (pendingDelete.place) {
      await deletePlace(pendingDelete.place);
      button.disabled = false;
      return;
    }
    const { item } = pendingDelete;
    const res = await api('DELETE', `/admin/users/${encodeURIComponent(item.id)}`);
    button.disabled = false;
    // Déjà supprimé ailleurs : le résultat est le même.
    if (res.status !== 404 && failed(res, deleteError)) return;
    deleteDialog.close();
    pendingDelete = null;
    users = users.filter((u) => u.id !== item.id);
    hikes = null;
    places = null;
    reviews = null; // les siens sont supprimés avec lui
    logsLoaded = false;
    renderUsers();
    renderUserFilter();
    onMessage('admin.users.deleted');
  });

  // ---- Logs -----------------------------------------------------------------------

  // Suggestions du champ « utilisateur » : les pseudos, et « - » pour les logs sans utilisateur
  // (visiteur, système). Champ vide : tous.
  function renderUserFilter() {
    const list = $('admin-logs-users');
    list.replaceChildren();
    const option = (value, label) => {
      const o = el('option', '', label);
      o.value = value;
      list.append(o);
    };
    option('-', t('admin.logs.noUser'));
    for (const u of [...(users ?? [])].sort((a, b) => a.login.localeCompare(b.login))) option(u.login, u.login);
  }

  // Jour choisi (date locale) → instant ISO de son début ; to : début du jour suivant (jour inclus).
  function dayStart(value, nextDay = false) {
    if (!value) return '';
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d + (nextDay ? 1 : 0)).toISOString();
  }

  function logQuery(before) {
    const params = new URLSearchParams();
    const type = $('admin-logs-type').value;
    const user = $('admin-logs-user').value.trim();
    const from = dayStart($('admin-logs-from').value);
    const to = dayStart($('admin-logs-to').value, true);
    if (type) params.set('type', type);
    if (user) params.set('user', user);
    const ip = $('admin-logs-ip').value.trim();
    if (ip) params.set('ip', ip);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (before) params.set('before', before);
    return params.toString();
  }

  let logsRequest = 0; // Entrée dans un filtre lance deux lectures : seule la dernière est affichée

  async function loadLogs({ more = false } = {}) {
    const request = ++logsRequest;
    logsLoaded = true;
    if (!more) {
      logs = [];
      logsNext = null;
      $('admin-logs').replaceChildren();
      setStatus('admin-logs-status', 'app.loading');
    }
    $('admin-logs-more').disabled = true;
    const res = await api('GET', `/admin/logs?${logQuery(more ? logsNext : '')}`);
    if (request !== logsRequest) return;
    $('admin-logs-more').disabled = false;
    if (failed(res)) return;
    logs = [...logs, ...res.data.logs];
    logsNext = res.data.next;
    renderLogs(res.data.logs);
  }

  function logSummary(log) {
    if (log.type === 'request') return `${log.method ?? ''} ${log.url ?? ''} → ${log.status ?? '?'} · ${log.durationMs ?? '?'} ms`;
    if (log.type === 'error') return `${log.errorName ?? 'Error'} : ${log.message ?? ''}${log.url ? ` (${log.method} ${log.url})` : ''}`;
    const object = log.details?.object ? ` · ${log.details.object}` : '';
    return `${log.action ?? ''}${object}`;
  }

  // Une adresse IPv4 peut être enregistrée sous sa forme IPv6 (::ffff:192.0.2.1).
  const shownIp = (ip) => ip?.replace(/^::ffff:(?=\d+\.)/i, '') ?? '—';

  // Détail : tous les champs enregistrés (déjà masqués à l'écriture), sauf ceux du résumé.
  function logDetail(log) {
    const { id, date, user, ...rest } = log;
    return JSON.stringify({ date, user: user ? user.login ?? t('admin.deletedUser') : null, ...rest }, null, 2);
  }

  function renderLogs(added) {
    const list = $('admin-logs');
    for (const log of added) {
      const li = el('li', `log-row log-row--${log.type}`);
      const head = el('button', 'log-row__head');
      head.type = 'button';
      head.setAttribute('aria-expanded', 'false');
      head.append(
        el('span', 'log-row__time', formatDateTime(log.date)),
        el('span', `log-badge log-badge--${log.type}`, t(`admin.logs.type.${log.type}`)),
        el('span', 'log-row__user', log.user ? ownerName(log.user) : '—'),
        el('span', 'log-row__ip', shownIp(log.ip)),
        el('span', 'log-row__summary', logSummary(log)),
      );
      const detail = el('pre', 'log-row__detail', logDetail(log));
      detail.hidden = true;
      head.addEventListener('click', () => {
        detail.hidden = !detail.hidden;
        head.setAttribute('aria-expanded', String(!detail.hidden));
      });
      li.append(head, detail);
      list.append(li);
    }
    setStatus('admin-logs-status', logs.length ? (logsNext ? 'admin.logs.countMore' : 'admin.logs.count') : 'admin.empty', { count: logs.length });
    $('admin-logs-more').hidden = !logsNext;
  }

  $('admin-logs-form').addEventListener('submit', (event) => {
    event.preventDefault();
    loadLogs();
  });
  for (const id of ['admin-logs-type', 'admin-logs-user', 'admin-logs-ip', 'admin-logs-from', 'admin-logs-to']) {
    $(id).addEventListener('change', () => loadLogs());
  }
  // Pseudo choisi dans les suggestions, ou champ vidé : rechargé tout de suite (sans attendre de
  // quitter le champ). Un pseudo tapé à la main part avec Entrée ou en quittant le champ.
  $('admin-logs-user').addEventListener('input', (event) => {
    const value = event.target.value.trim();
    const known = [...$('admin-logs-users').options].some((o) => o.value === value);
    if (value === '' || known) loadLogs();
  });
  // Croix du champ : adresse effacée.
  $('admin-logs-ip').addEventListener('input', (event) => {
    if (event.target.value === '') loadLogs();
  });
  $('admin-logs-clear').addEventListener('click', () => {
    $('admin-logs-form').reset();
    loadLogs();
  });
  $('admin-logs-more').addEventListener('click', () => loadLogs({ more: true }));

  // ---- Paramètres (ADM-16, ADM-13) ------------------------------------------------------
  // Chaque changement s'enregistre seul, avec un message de confirmation (demande de Gregory,
  // 23/12/2026) : une case ou une liste aussitôt, un nombre en quittant le champ ou avec Entrée,
  // jamais à chaque touche. Une valeur refusée affiche une erreur et l'ancienne revient.

  let settingsQueue = Promise.resolve(); // un enregistrement à la fois, dans l'ordre des changements

  // saved() : valeurs enregistrées (null : pas encore lues) ; onSaved(data) : réponse du serveur ;
  // check(name, value) : texte d'erreur ou null ; confirmed(name, value) : accord, si besoin.
  function setupAutosave({ form, path, labels, saved, onSaved, check, confirmed = async () => true }) {
    const box = form.querySelector('[data-role="error"]');
    const inputs = [...form.querySelectorAll('[name]')];
    const read = (input) => (input.type === 'checkbox' ? input.checked : Number(input.value));
    const write = (input, value) => {
      if (input.type === 'checkbox') input.checked = value;
      else input.value = String(value);
    };
    const restore = (input) => write(input, saved()[input.name]);

    function refuse(input, error) {
      restore(input);
      box.textContent = t('admin.settings.kept', { error });
      input.closest('.field, .choice').after(box); // sous le champ en cause
      box.hidden = false;
    }

    function shownValue(input) {
      if (input.type === 'checkbox') return t(input.checked ? 'places.tristate.yes' : 'places.tristate.no');
      if (input.tagName === 'SELECT') return input.selectedOptions[0].textContent;
      return read(input).toLocaleString(lang());
    }

    async function save(input) {
      if (!saved()) return;
      const { name } = input;
      const value = read(input);
      if (value === saved()[name]) return;
      box.hidden = true;
      const error = check(name, value);
      if (error) {
        refuse(input, error);
        return;
      }
      if (!await confirmed(name, value)) {
        restore(input);
        return;
      }
      const res = await api('PUT', path, { [name]: value });
      if (!res.ok) {
        if (res.status === 401) onUnauthorized();
        else refuse(input, t(errorKey(res.code)));
        return;
      }
      onSaved(res.data);
      // Changé de nouveau pendant l'enregistrement : la suite de la file s'en charge.
      if (read(input) !== value) return;
      restore(input); // valeur arrondie par le serveur
      onMessage('admin.settings.saved', 'ok', { params: { name: t(`${labels}.${name}`), value: shownValue(input) } });
    }

    const queue = (input) => {
      settingsQueue = settingsQueue.then(() => save(input)).catch((err) => console.error(err));
    };
    for (const input of inputs) input.addEventListener(input.type === 'number' ? 'blur' : 'change', () => queue(input));
    form.addEventListener('input', () => { box.hidden = true; });
    // Entrée dans un champ.
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (inputs.includes(document.activeElement)) queue(document.activeElement);
    });

    return {
      fill() {
        box.hidden = true;
        if (saved()) inputs.forEach(restore);
      },
      // Page fermée pendant une saisie : elle est terminée, comme en quittant le champ.
      leave() {
        if (inputs.includes(document.activeElement)) document.activeElement.blur();
      },
    };
  }

  // ---- Paramètres généraux ----

  let appSettings = null; // { settings, defaults, limits }
  const delayDialog = $('admin-delay-dialog');
  delayDialog.querySelector('[data-action="cancel"]').addEventListener('click', () => delayDialog.close());

  // Durée raccourcie : des points deviennent publics, ou des logs sont effacés, sans retour possible,
  // donc à confirmer.
  function confirmShorter(name, value) {
    $('admin-delay-text').textContent = t(`admin.settings.${name}.shorten`, { value });
    $('admin-delay-detail').textContent = t(`admin.settings.${name}.shortenDetail`);
    delayDialog.returnValue = '';
    delayDialog.showModal();
    return new Promise((resolve) => {
      delayDialog.addEventListener('close', () => resolve(delayDialog.returnValue === 'ok'), { once: true });
    });
  }

  // Une section par sujet, donc un formulaire chacune, pour les mêmes paramètres.
  const appForms = [$('admin-settings-form'), $('admin-retention-form')];
  const appFields = appForms.map((form) => setupAutosave({
    form,
    path: '/admin/settings',
    labels: 'admin.settings',
    saved: () => appSettings?.settings,
    onSaved: (data) => { appSettings = data; },
    check: (name, value) => {
      const { min, max } = appSettings.limits[name];
      return Number.isInteger(value) && value >= min && value <= max ? null : t(`admin.settings.${name}.invalid`, { min, max });
    },
    confirmed: async (name, value) => value > appSettings.settings[name] || confirmShorter(name, value),
  }));

  async function loadAppSettings() {
    const res = await api('GET', '/admin/settings');
    if (failed(res)) return;
    appSettings = res.data;
    for (const fields of appFields) fields.fill();
    renderAppHints();
  }

  function renderAppHints() {
    if (!appSettings) return;
    for (const input of appForms.flatMap((form) => [...form.querySelectorAll('[name]')])) {
      const { min, max } = appSettings.limits[input.name];
      input.min = min;
      input.max = max;
      const hint = input.closest('.field').querySelector('[data-role="hint"]');
      hint.textContent = `${t(`admin.settings.${input.name}.hint`, { min, max, days: max / 24 })} ${t('admin.routing.default', { value: appSettings.defaults[input.name] })}`;
    }
  }

  // ---- Paramètres BRouter ----

  const settingsForm = $('admin-routing-form');
  const routingFields = setupAutosave({
    form: settingsForm,
    path: '/admin/routing-settings',
    labels: 'admin.routing',
    saved: () => settings,
    onSaved: (data) => { ({ settings, defaults } = data); },
    check: (name, value) => {
      const next = { ...settings, [name]: value };
      return next.SAC_scale_preferred > next.SAC_scale_limit ? t('admin.routing.preferredAboveLimit') : null;
    },
  });

  async function loadSettings() {
    const res = await api('GET', '/admin/routing-settings');
    if (failed(res)) return;
    ({ settings, defaults } = res.data);
    routingFields.fill();
    renderDefaults();
  }

  function renderDefaults() {
    if (!defaults) return;
    const yesNo = (v) => t(v ? 'places.tristate.yes' : 'places.tristate.no');
    for (const hint of settingsForm.querySelectorAll('[data-default]')) {
      const value = defaults[hint.dataset.default];
      const shown = typeof value === 'boolean' ? yesNo(value) : value.toLocaleString(lang());
      hint.textContent = t('admin.routing.default', { value: shown });
    }
  }

  // ---- Ouverture / fermeture ----------------------------------------------------------

  function open(name = tab) {
    view.hidden = false;
    document.body.classList.add('is-admin');
    // Données rechargées à chaque ouverture : d'autres ont pu changer entre-temps.
    users = null;
    hikes = null;
    places = null;
    requests = null;
    reviews = null;
    logsLoaded = false;
    showTab(name);
    if (name !== 'requests') loadRequests(); // nombre de demandes en attente sur l'onglet
  }

  function close() {
    if (view.hidden) return;
    for (const fields of appFields) fields.leave();
    routingFields.leave();
    view.hidden = true;
    document.body.classList.remove('is-admin');
    if (deleteDialog.open) deleteDialog.close();
    closeHikeMenu();
    onClose?.();
  }

  function relocalize() {
    $('admin-section').textContent = t(`admin.tab.${tab}`);
    renderUsers();
    renderHikes();
    renderPlaces();
    renderRequests();
    renderReviews();
    renderUserFilter();
    $('admin-logs').replaceChildren();
    if (logsLoaded) renderLogs(logs);
    renderAppHints();
    renderDefaults();
  }

  return {
    open,
    close,
    isOpen: () => !view.hidden,
    relocalize,
    reset() {
      // Déconnexion : une saisie en cours est abandonnée, pas enregistrée.
      for (const fields of appFields) fields.fill();
      routingFields.fill();
      if (delayDialog.open) delayDialog.close();
      close();
      users = null;
      hikes = null;
      places = null;
      requests = null;
      reviews = null;
      clearMoveMaps();
      renderBadge();
      logs = [];
      logsNext = null;
      logsLoaded = false;
      tab = 'users';
      $('admin-logs-form').reset();
      for (const id of ['admin-users', 'admin-hikes', 'admin-places', 'admin-requests', 'admin-reviews', 'admin-logs']) $(id).replaceChildren();
    },
  };
}
