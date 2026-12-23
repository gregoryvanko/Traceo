// Page « Rechercher » (lot B4, B-10 et B-11) : randonnées publiques, bivouacs et POI communautaires, par
// texte, par zone de la carte, par sorte pour les bivouacs et POI et, pour les randonnées, par nombre d'étapes, distance, D+, présence de
// bivouacs et note moyenne (GET /api/search). Même présentation que « Mes enregistrements ». Ouverte par le menu
// hamburger ; à ne pas confondre avec la recherche de LIEUX
// (place-search.js), en haut de la carte.
//   - sans critère, les plus récentes ; critères gardés d'une ouverture à l'autre ;
//   - le texte est cherché à la validation, un filtre dès qu'il change ;
//   - toucher un résultat ferme la page : randonnée ouverte et cadrée, ou fiche du point.

import { api } from './api.js';
import { resultRows } from './result-rows.js';
import { rangeFilters } from './range-filters.js';

const $ = (id) => document.getElementById(id);

// getBbox() : zone visible « ouest,sud,est,nord » ; onOpenHike(id), onOpenPlace(kind, id) : résultat
// touché ; onClose() : page refermée.
export function setupSearch({ t, getLanguage, getBbox, onUnauthorized, onOpenHike, onOpenPlace, onClose }) {
  const view = $('find-view');
  const form = $('find-form');
  const ranges = rangeFilters($('find-filters'));
  const rows = resultRows({ t, getLanguage });
  let tab = 'hikes';
  let items = [];
  let page = 1;
  let more = false;
  let status = null; // clé du message affiché
  let request = 0;

  function setStatus(key) {
    status = key;
    $('find-status').textContent = key ? t(key) : '';
    $('find-status').hidden = !key;
  }

  // ---- Critères -------------------------------------------------------------------

  // Paramètres de l'API, ou null si une saisie est invalide (message affiché).
  function readParams() {
    const params = new URLSearchParams({ kind: tab });
    const q = form.elements.findText.value.trim();
    if (q) params.set('q', q);
    if ($('find-zone').checked) params.set('bbox', getBbox());
    if (tab !== 'hikes') {
      const kind = $('find-kind-select').value;
      if (kind !== 'all') params.set('types', kind);
      return params;
    }
    const { params: bounds, error } = ranges.read();
    if (error) return invalid(error);
    for (const [name, value] of Object.entries(bounds)) params.set(name, value);
    if ($('find-bivouacs').checked) params.set('bivouacs', '1');
    if ($('find-rating').value) params.set('rating', $('find-rating').value);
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
    const active = hikes && ($('find-bivouacs').checked || $('find-rating').value !== '' || ranges.isActive());
    $('find-kind').hidden = hikes;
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

  // Liste vide : pour les randonnées, rappeler que seules les publiques sont cherchées (choix de
  // Gregory, 23/12/2026) ; « kind » seul : aucun critère, il n'en existe donc aucune.
  function emptyKey(params) {
    if (tab !== 'hikes') return 'records.noMatch';
    return [...params.keys()].length === 1 ? 'find.noHikes' : 'find.noHikeMatch';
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
    setStatus(items.length ? null : emptyKey(params));
    render();
    return undefined;
  }

  function render() {
    $('find-results').replaceChildren(...items.map((item) => (tab === 'hikes'
      ? rows.hike(item, () => {
        close();
        onOpenHike(item.id);
      })
      : rows.place(item, () => {
        close();
        onOpenPlace(item.kind, item.id);
      }))));
    $('find-more').hidden = !more;
  }

  // ---- Commandes ------------------------------------------------------------------

  // Champ de texte : ce qui est vraiment cherché dans l'onglet (nom seulement pour un point).
  function labelText() {
    const key = `find.placeholder.${tab}`;
    const input = form.elements.findText;
    input.dataset.i18nAttr = `placeholder:${key};aria-label:${key}`;
    input.placeholder = t(key);
    input.setAttribute('aria-label', t(key));
  }

  function showTab(name) {
    tab = name;
    for (const button of view.querySelectorAll('[data-find-tab]')) {
      button.setAttribute('aria-selected', String(button.dataset.findTab === name));
    }
    $('find-section').textContent = t(`records.tab.${name}`);
    labelText();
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
    ranges.clear();
    $('find-bivouacs').checked = false;
    $('find-rating').value = '';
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
      labelText();
      setStatus(status);
      render();
    },
    // Déconnexion : rien ne reste pour le compte suivant.
    reset() {
      close();
      request += 1;
      form.elements.findText.value = '';
      $('find-zone').checked = false;
      $('find-kind-select').value = 'all';
      clearFilters();
      $('find-filters-toggle').setAttribute('aria-expanded', 'false');
      renderFilters();
      setStatus(null);
      clearResults();
      tab = 'hikes';
    },
  };
}
