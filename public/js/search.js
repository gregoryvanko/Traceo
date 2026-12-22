// Page « Rechercher » (lot B4, B-10 et B-11) : randonnées publiques, bivouacs et POI communautaires, par
// texte, par zone de la carte et, pour les randonnées, par nombre d'étapes, distance, D+ et présence de
// bivouacs (GET /api/search). Même présentation que « Mes enregistrements ». Ouverte par le menu
// hamburger ou par la loupe de la carte ; à ne pas confondre avec la recherche de LIEUX
// (place-search.js), en haut de la carte.
//   - sans critère, les plus récentes ; critères gardés d'une ouverture à l'autre ;
//   - le texte est cherché à la validation, un filtre dès qu'il change ;
//   - toucher un résultat ferme la page : randonnée ouverte et cadrée, ou fiche du point.

import { api } from './api.js';
import { placeIcon } from './places.js';

const $ = (id) => document.getElementById(id);
// Champs min / max : paramètre de l'API et facteur vers son unité (kilomètres → mètres).
const RANGES = [['stages', 1], ['distance', 1000], ['ascent', 1]];

// getBbox() : zone visible « ouest,sud,est,nord » ; onOpenHike(id), onOpenPlace(kind, id) : résultat
// touché ; onClose() : page refermée.
export function setupSearch({ t, getLanguage, getBbox, onUnauthorized, onOpenHike, onOpenPlace, onClose }) {
  const view = $('find-view');
  const form = $('find-form');
  let tab = 'hikes';
  let items = [];
  let page = 1;
  let more = false;
  let status = null; // clé du message affiché
  let request = 0;

  const number = (value, digits = 0) => value.toLocaleString(getLanguage(), { maximumFractionDigits: digits });

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function setStatus(key) {
    status = key;
    $('find-status').textContent = key ? t(key) : '';
    $('find-status').hidden = !key;
  }

  // ---- Critères -------------------------------------------------------------------

  const rangeInputs = (name) => [form.elements[`${name}Min`], form.elements[`${name}Max`]];

  // Paramètres de l'API, ou null si une saisie est invalide (message affiché).
  function readParams() {
    const params = new URLSearchParams({ kind: tab });
    const q = form.elements.findText.value.trim();
    if (q) params.set('q', q);
    if ($('find-zone').checked) params.set('bbox', getBbox());
    if (tab !== 'hikes') return params;
    for (const [name, factor] of RANGES) {
      const inputs = rangeInputs(name);
      if (inputs.some((input) => !input.validity.valid)) return invalid('find.invalidNumber');
      const [min, max] = inputs.map((input) => (input.value === '' ? '' : Number(input.value) * factor));
      if (min !== '' && max !== '' && min > max) return invalid('find.invalidRange');
      if (min !== '' || max !== '') params.set(name, `${min},${max}`);
    }
    if ($('find-bivouacs').checked) params.set('bivouacs', '1');
    return params;
  }

  function invalid(key) {
    request += 1; // une réponse en route ne doit pas remplacer le message
    clearResults();
    setStatus(key);
    return null;
  }

  // Filtres repliés : le bouton reste marqué tant que l'un d'eux est actif.
  function renderFilters() {
    const hikes = tab === 'hikes';
    const active = hikes && ($('find-bivouacs').checked || RANGES.some(([name]) => rangeInputs(name).some((input) => input.value !== '' || !input.validity.valid)));
    $('find-filters-toggle').hidden = !hikes;
    $('find-filters-toggle').classList.toggle('is-active', active);
    $('find-filters').hidden = !hikes || $('find-filters-toggle').getAttribute('aria-expanded') !== 'true';
    $('find-filters-clear').hidden = !active;
  }

  // ---- Résultats ------------------------------------------------------------------

  function clearResults() {
    items = [];
    more = false;
    render();
  }

  async function run({ next = false } = {}) {
    renderFilters();
    const params = readParams();
    if (!params) return undefined;
    const current = ++request;
    const wanted = next ? page + 1 : 1;
    if (wanted > 1) params.set('page', wanted);
    else {
      clearResults();
      setStatus('app.loading');
    }
    $('find-more').disabled = true;
    const res = await api('GET', `/search?${params}`);
    if (current !== request) return undefined;
    $('find-more').disabled = false;
    if (res.status === 401) return onUnauthorized();
    if (!res.ok) {
      const key = `error.${res.code}`;
      return setStatus(t(key) === key ? 'error.UNKNOWN' : key);
    }
    page = wanted;
    // La liste a pu bouger entre deux pages : aucun résultat en double.
    const known = new Set(next ? items.map((item) => item.id) : []);
    items = [...(next ? items : []), ...res.data[tab].filter((item) => !known.has(item.id))];
    more = res.data.more;
    setStatus(items.length ? null : 'records.noMatch');
    render();
    return undefined;
  }

  function hikeRow(hike) {
    const open = el('button', 'admin-row__body admin-row__open');
    open.append(el('span', 'admin-row__title', hike.title));
    let author = t('hikes.byDeleted');
    if (hike.mine) author = t('find.mine');
    else if (hike.author.login) author = t('hikes.by', { login: hike.author.login });
    open.append(el('span', 'admin-row__meta', [
      author,
      t(hike.stageCount > 1 ? 'find.stages' : 'find.stage', { count: hike.stageCount }),
      t('hikes.km', { value: number(hike.distance / 1000, 1) }),
      `↑ ${t('hikes.meters', { value: number(Math.round(hike.ascent)) })}`,
    ].join(' · ')));
    open.addEventListener('click', () => {
      close();
      onOpenHike(hike.id);
    });
    return open;
  }

  function placeRow(place) {
    const open = el('button', 'admin-row__body admin-row__open admin-row__open--place');
    const icon = el('span', `place-card__icon place-marker--${place.kind}`);
    icon.innerHTML = placeIcon(place, 18);
    const text = el('span', 'place-card__body');
    text.append(el('span', 'admin-row__title', place.name));
    const meta = [t(`places.kind.${place.kind}`)];
    if (place.elevation !== null) meta.push(t('hikes.meters', { value: number(place.elevation) }));
    text.append(el('span', 'admin-row__meta', meta.join(' · ')));
    open.append(icon, text);
    open.addEventListener('click', () => {
      close();
      onOpenPlace(place.kind, place.id);
    });
    return open;
  }

  function render() {
    $('find-results').replaceChildren(...items.map((item) => {
      const li = el('li', 'admin-row');
      const open = tab === 'hikes' ? hikeRow(item) : placeRow(item);
      open.type = 'button';
      open.title = t('records.places.open');
      li.append(open);
      return li;
    }));
    $('find-more').hidden = !more;
  }

  // ---- Commandes ------------------------------------------------------------------

  function showTab(name) {
    tab = name;
    for (const button of view.querySelectorAll('[data-find-tab]')) {
      button.setAttribute('aria-selected', String(button.dataset.findTab === name));
    }
    $('find-section').textContent = t(`records.tab.${name}`);
    run();
  }

  for (const button of view.querySelectorAll('[data-find-tab]')) {
    button.addEventListener('click', () => showTab(button.dataset.findTab));
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    form.elements.findText.blur(); // téléphone : le clavier cacherait les résultats
    run();
  });
  // « change » : filtre modifié (une fois la saisie finie pour un nombre). Le texte attend la validation.
  form.addEventListener('change', (event) => {
    if (event.target !== form.elements.findText) run();
  });
  // Champ vidé (× du navigateur compris) : la liste complète revient.
  form.elements.findText.addEventListener('input', (event) => {
    if (!event.target.value) run();
  });
  $('find-filters-toggle').addEventListener('click', () => {
    const button = $('find-filters-toggle');
    button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true'));
    renderFilters();
  });
  function clearFilters() {
    for (const [name] of RANGES) for (const input of rangeInputs(name)) input.value = '';
    $('find-bivouacs').checked = false;
  }
  $('find-filters-clear').addEventListener('click', () => {
    clearFilters();
    run();
  });
  $('find-more').addEventListener('click', () => run({ next: true }));
  $('find-close').addEventListener('click', () => close());
  view.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented) close();
  });

  // Résultats rechargés à chaque ouverture : la zone visible ou les contenus ont pu changer.
  function open() {
    view.hidden = false;
    view.scrollTop = 0;
    showTab(tab);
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
      $('find-section').textContent = t(`records.tab.${tab}`);
      setStatus(status);
      render();
    },
    // Déconnexion : rien ne reste pour le compte suivant.
    reset() {
      close();
      request += 1;
      form.elements.findText.value = '';
      $('find-zone').checked = false;
      clearFilters();
      $('find-filters-toggle').setAttribute('aria-expanded', 'false');
      renderFilters();
      setStatus(null);
      clearResults();
      tab = 'hikes';
    },
  };
}
