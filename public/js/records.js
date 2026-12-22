// Page « Mes enregistrements » (demande de Gregory, 19/12/2026) : mes randonnées, mes bivouacs et POI,
// en liste dans une page opaque par-dessus la carte, comme l'administration. Elle remplace les listes
// « Mes randonnées » et « Bivouacs et POI » du panneau de gauche ; une seule entrée du menu hamburger.
//   - onglet Randonnées : la liste de hikes.js (tri, zone visible, recherche, création, import, menu ⋯) ;
//   - onglet Favoris (B-41, demande de Gregory, 22/12/2026) : randonnées publiques des autres mises en
//     favori (GET /api/account/favorites), avec leur auteur ; l'étoile retire, ou remet, le favori ;
//   - onglet Bivouacs et POI : ceux que j'ai créés, partout (GET /api/account/places), filtre par type
//     et recherche.
// Toucher un élément ferme la page et l'ouvre sur la carte (randonnée cadrée sur sa trace ; bivouac ou
// POI : carte centrée dessus seulement, sans fiche, décision de Gregory, 19/12/2026).

import { api } from './api.js';
import { placeIcon } from './places.js';

const $ = (id) => document.getElementById(id);
const STAR = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';

function normalize(text) {
  return String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// onShowHikes() : recharger la liste des randonnées (hikes.js) ; onOpenPlace(place) : carte centrée
// dessus ; onOpenHike(id) : favori ouvert ; onFavoriteChanged(id, favori) ; onClose() : page refermée.
export function setupRecords({ t, getLanguage, onUnauthorized, onMessage, onShowHikes, onOpenPlace, onOpenHike, onFavoriteChanged, onClose }) {
  const view = $('records-view');
  let tab = 'hikes';
  let places = null; // null : pas encore chargés
  let truncated = false;
  let favorites = null; // null : pas encore chargés
  let favoritesRequest = 0;
  let loadRequest = 0;

  const formatDate = (value) => new Date(value).toLocaleDateString(getLanguage(), { day: '2-digit', month: '2-digit', year: 'numeric' });

  function errorKey(code) {
    const key = `error.${code}`;
    return t(key) === key ? 'error.UNKNOWN' : key;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function setStatus(key, params) {
    const box = $('records-places-status');
    box.textContent = key ? t(key, params) : '';
    box.hidden = !key;
  }

  // ---- Onglets ------------------------------------------------------------------

  function showTab(name) {
    tab = name;
    for (const button of view.querySelectorAll('[data-records-tab]')) {
      button.setAttribute('aria-selected', String(button.dataset.recordsTab === name));
    }
    for (const pane of view.querySelectorAll('[data-records-pane]')) pane.hidden = pane.dataset.recordsPane !== name;
    $('records-section').textContent = t(`records.tab.${name}`);
    if (name === 'places' && !places) loadPlaces();
    if (name === 'favorites' && !favorites) loadFavorites();
  }

  for (const button of view.querySelectorAll('[data-records-tab]')) {
    button.addEventListener('click', () => showTab(button.dataset.recordsTab));
  }
  $('records-close').addEventListener('click', () => close());
  view.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) close();
  });

  // ---- Bivouacs et POI ------------------------------------------------------------

  async function loadPlaces() {
    const request = ++loadRequest;
    places = null;
    setStatus('app.loading');
    $('records-places').replaceChildren();
    const res = await api('GET', '/account/places');
    if (request !== loadRequest) return;
    if (!res.ok) {
      if (res.status === 401) return onUnauthorized();
      setStatus(errorKey(res.code));
      return;
    }
    places = res.data.places;
    truncated = res.data.truncated;
    renderPlaces();
  }

  function renderPlaces() {
    if (!places) return;
    const list = $('records-places');
    list.replaceChildren();
    const filter = $('records-places-filter').value;
    const query = normalize($('records-places-search').value.trim());
    const shown = places.filter((p) => (filter === 'all' || p.kind === filter) && (!query || normalize(p.name).includes(query)));
    if (!places.length) setStatus('records.places.empty');
    else if (!shown.length) setStatus('records.noMatch');
    else setStatus(truncated ? 'records.places.truncated' : null);
    for (const place of shown) {
      const li = el('li', 'admin-row');
      const open = el('button', 'admin-row__body admin-row__open admin-row__open--place');
      open.type = 'button';
      open.title = t('records.places.open');
      const iconBox = el('span', `place-card__icon place-marker--${place.kind}`);
      // Moins de 24 h : sablier, comme sur la carte.
      iconBox.innerHTML = placeIcon(place, 18);
      const text = el('span', 'place-card__body');
      text.append(el('span', 'admin-row__title', place.name || t(`places.kind.${place.kind}`)));
      const meta = el('span', 'admin-row__meta admin-owner');
      meta.append(el('span', '', t(`places.kind.${place.kind}`)));
      if (place.pending) meta.append(el('span', '', `· ${t('places.pending')}`));
      if (place.kind === 'bivouac') meta.append(el('span', '', `· ${t(place.hikes ? 'records.places.usedBy' : 'records.places.unused', { count: place.hikes })}`));
      meta.append(el('span', '', `· ${formatDate(place.updatedAt)}`));
      text.append(meta);
      open.append(iconBox, text);
      open.addEventListener('click', () => {
        close();
        onOpenPlace(place);
      });
      li.append(open);
      list.append(li);
    }
  }
  $('records-places-filter').addEventListener('change', renderPlaces);
  $('records-places-search').addEventListener('input', renderPlaces);

  // ---- Favoris --------------------------------------------------------------------

  function setFavoritesStatus(key) {
    const box = $('records-favorites-status');
    box.textContent = key ? t(key) : '';
    box.hidden = !key;
  }

  async function loadFavorites() {
    const request = ++favoritesRequest;
    favorites = null;
    setFavoritesStatus('app.loading');
    $('records-favorites').replaceChildren();
    const res = await api('GET', '/account/favorites');
    if (request !== favoritesRequest) return;
    if (!res.ok) {
      if (res.status === 401) return onUnauthorized();
      setFavoritesStatus(errorKey(res.code));
      return;
    }
    favorites = res.data.hikes.map((h) => ({ ...h, favorite: true }));
    renderFavorites();
  }

  function renderFavorites() {
    if (!favorites) return;
    const list = $('records-favorites');
    list.replaceChildren();
    // Recherche par titre ou auteur.
    const query = normalize($('records-favorites-search').value.trim());
    const shown = favorites.filter((h) => !query || normalize(`${h.title} ${h.author.login ?? ''}`).includes(query));
    if (!favorites.length) setFavoritesStatus('records.favorites.empty');
    else setFavoritesStatus(shown.length ? null : 'records.noMatch');
    const number = (value, digits = 0) => value.toLocaleString(getLanguage(), { maximumFractionDigits: digits });
    for (const hike of shown) {
      const li = el('li', 'admin-row');
      const open = el('button', 'admin-row__body admin-row__open');
      open.type = 'button';
      open.title = t('records.places.open');
      open.append(el('span', 'admin-row__title', hike.title));
      const author = hike.author.login ? t('hikes.by', { login: hike.author.login }) : t('hikes.byDeleted');
      open.append(el('span', 'admin-row__meta', [
        author,
        t('hikes.km', { value: number(hike.distance / 1000, 1) }),
        `↑ ${t('hikes.meters', { value: number(Math.round(hike.ascent)) })}`,
      ].join(' · ')));
      open.addEventListener('click', () => {
        close();
        onOpenHike(hike.id);
      });
      // Retiré, le favori reste affiché, étoile vide, jusqu'à la prochaine ouverture : un second
      // toucher le remet.
      const star = el('button', 'icon-button favorite-button');
      star.type = 'button';
      star.innerHTML = STAR;
      const paint = () => {
        star.setAttribute('aria-pressed', String(hike.favorite));
        star.title = t(hike.favorite ? 'favorites.remove' : 'favorites.add');
        star.setAttribute('aria-label', star.title);
      };
      paint();
      star.addEventListener('click', async () => {
        star.disabled = true;
        const res = await api(hike.favorite ? 'DELETE' : 'PUT', `/hikes/${encodeURIComponent(hike.id)}/favorite`);
        star.disabled = false;
        if (res.status === 401) return onUnauthorized();
        if (!res.ok) return onMessage(errorKey(res.code), 'error');
        hike.favorite = !hike.favorite;
        paint();
        onFavoriteChanged(hike.id, hike.favorite);
        return undefined;
      });
      li.append(open, star);
      list.append(li);
    }
  }
  $('records-favorites-search').addEventListener('input', renderFavorites);

  // ---- Ouverture / fermeture --------------------------------------------------------

  // Données rechargées à chaque ouverture : elles ont pu changer sur la carte entre-temps.
  function open(name = tab) {
    view.hidden = false;
    places = null;
    favorites = null;
    showTab(name);
    if (name !== 'places') loadPlaces();
    onShowHikes?.();
    view.scrollTop = 0;
  }

  function close() {
    if (view.hidden) return;
    view.hidden = true;
    onClose?.();
  }

  return {
    open,
    close,
    isOpen: () => !view.hidden,
    relocalize() {
      $('records-section').textContent = t(`records.tab.${tab}`);
      renderPlaces();
      renderFavorites();
    },
    // Un bivouac ou un POI a changé ailleurs (créé, renommé, supprimé) : liste rechargée au besoin.
    refresh() {
      if (!view.hidden && places) loadPlaces();
      else places = null;
    },
    reset() {
      close();
      places = null;
      favorites = null;
      favoritesRequest += 1; // une réponse en route ne doit pas remplir la liste du compte suivant
      $('records-favorites').replaceChildren();
      $('records-favorites-search').value = '';
      tab = 'hikes';
      $('records-places').replaceChildren();
      $('records-places-search').value = '';
      $('records-places-filter').value = 'all';
    },
    onMessage,
  };
}
