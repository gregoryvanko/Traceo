// Panneau « Mes randonnées » (lot 4) : liste (A-70), création (A-10), ouvrir, renommer,
// dupliquer, supprimer avec confirmation (A-71). Tout passe par l'API /api/hikes.
// Ouvrir une randonnée (lot 5) : toucher son titre l'affiche sur la carte, avec sa trace
// (public/js/track-editor.js, appelé par main.js via onOpen).

import { api } from './api.js';
import { translatePage } from './i18n.js';

const $ = (id) => document.getElementById(id);

// Tri de la liste (décision de Gregory, 14/12/2026), mémorisé dans ce navigateur.
const SORT_KEY = 'traceo.hikesSort';
const SORTS = ['updated', 'title', 'distance'];
function savedSort() {
  try {
    const value = localStorage.getItem(SORT_KEY);
    return SORTS.includes(value) ? value : 'updated';
  } catch {
    return 'updated';
  }
}

// onUnauthorized : jeton refusé (retour à la connexion) ; onMessage(key, kind) : message global.
// onOpen(hike) : ouvrir la randonnée (forme complète) sur la carte. onChanged(hike) : randonnée
// renommée ; onDeleted(id) : randonnée supprimée (pour fermer celle qui est ouverte).
export function setupHikes({ t, getLanguage, onUnauthorized, onMessage, onOpen, onChanged, onDeleted }) {
  let hikes = [];
  let loaded = false;
  let pendingAction = null; // randonnée visée par le dialogue ouvert

  // ---- Formats ----------------------------------------------------------------

  function formatDistance(meters) {
    const km = (meters ?? 0) / 1000;
    return t('hikes.km', { value: km.toLocaleString(getLanguage(), { maximumFractionDigits: 1 }) });
  }

  function formatDate(value) {
    return new Date(value).toLocaleDateString(getLanguage(), { day: 'numeric', month: 'short', year: 'numeric' });
  }

  // Ligne de résumé (A-70) : distance, D+, nombre d'étapes, date de modification.
  function metaText(hike) {
    return [
      formatDistance(hike.distance),
      t('hikes.ascent', { value: Math.round(hike.ascent ?? 0) }),
      t(hike.stageCount > 1 ? 'hikes.stages' : 'hikes.stage', { count: hike.stageCount }),
      t('hikes.updated', { date: formatDate(hike.updatedAt) }),
    ].join(' · ');
  }

  // ---- Erreurs ----------------------------------------------------------------

  function errorKey(code) {
    const key = `error.${code}`;
    return t(key) === key ? 'error.UNKNOWN' : key;
  }

  // Renvoie true si l'appel a échoué (et l'erreur est affichée).
  function failed(res, box) {
    if (res.ok) return false;
    if (res.status === 401) {
      onUnauthorized();
      return true;
    }
    const key = errorKey(res.code);
    if (box) {
      box.dataset.key = key;
      box.textContent = t(key);
      box.hidden = false;
    } else onMessage(key, 'error');
    return true;
  }

  function clearError(form) {
    const box = form.querySelector('[data-role="error"]');
    box.hidden = true;
    delete box.dataset.key;
  }

  // ---- Rendu --------------------------------------------------------------------

  function actionButtons(hike) {
    const fragment = $('hike-actions-template').content.cloneNode(true);
    for (const button of fragment.querySelectorAll('[data-action]')) {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        runAction(button.dataset.action, hike);
      });
    }
    return fragment;
  }

  function renderList() {
    const list = $('hikes-list');
    list.replaceChildren();
    const status = $('hikes-status');
    status.textContent = !loaded ? t('app.loading') : hikes.length ? '' : t('hikes.empty');
    status.hidden = !status.textContent;

    for (const hike of hikes) {
      const item = document.createElement('li');
      item.className = 'hike-item';
      // Toucher le titre ouvre la randonnée sur la carte (lot 5).
      const info = document.createElement('button');
      info.type = 'button';
      info.className = 'hike-item__info';
      info.dataset.i18nAttr = 'title:hikes.open';
      info.addEventListener('click', () => open(hike));
      const title = document.createElement('span');
      title.className = 'hike-item__title';
      title.textContent = hike.title;
      const meta = document.createElement('span');
      meta.className = 'hike-meta';
      meta.textContent = metaText(hike);
      info.append(title, meta);
      const actions = document.createElement('div');
      actions.className = 'hike-actions';
      actions.append(actionButtons(hike));
      item.append(info, actions);
      list.append(item);
    }
    translatePage(list);
  }

  // ---- Actions ------------------------------------------------------------------

  async function load() {
    const res = await api('GET', `/hikes?sort=${$('hikes-sort').value}`);
    if (failed(res)) return;
    hikes = res.data.hikes;
    loaded = true;
    renderList();
  }

  // Met à jour la liste locale après une modification, sans attendre le serveur ; le tri par
  // date fait remonter la randonnée en tête, les autres tris rechargent la liste dans l'ordre.
  function upsert(hike) {
    hikes = [hike, ...hikes.filter((h) => h.id !== hike.id)];
    if ($('hikes-sort').value !== 'updated') load();
  }

  async function open(hike) {
    const res = await api('GET', `/hikes/${encodeURIComponent(hike.id)}`);
    if (res.status === 404) {
      hikes = hikes.filter((h) => h.id !== hike.id);
      renderList();
    }
    if (failed(res)) return;
    onOpen?.(res.data.hike);
  }

  function runAction(action, hike) {
    pendingAction = hike;
    if (action === 'rename') return openRename(hike);
    if (action === 'duplicate') return duplicate(hike);
    if (action === 'delete') return openDelete(hike);
    return undefined;
  }

  async function openRename(hike) {
    const dialog = $('hike-rename-dialog');
    const form = dialog.querySelector('form');
    clearError(form);
    form.title.value = hike.title;
    // La liste n'a pas la description : on la lit si besoin.
    form.description.value = '';
    dialog.showModal();
    if (hike.description === undefined) {
      const res = await api('GET', `/hikes/${encodeURIComponent(hike.id)}`);
      if (!failed(res, form.querySelector('[data-role="error"]'))) form.description.value = res.data.hike.description;
    } else form.description.value = hike.description;
  }

  async function duplicate(hike) {
    const res = await api('POST', `/hikes/${encodeURIComponent(hike.id)}/duplicate`, {
      title: t('hikes.copyTitle', { title: hike.title }).slice(0, 120),
    });
    if (failed(res)) return;
    upsert(res.data.hike);
    renderList();
    onMessage('hikes.duplicated', 'ok');
  }

  function openDelete(hike) {
    const dialog = $('hike-delete-dialog');
    clearError(dialog.querySelector('form'));
    $('hike-delete-text').textContent = t('hikes.delete.question', { title: hike.title });
    dialog.showModal();
  }

  // ---- Formulaires --------------------------------------------------------------

  $('hikes-sort').value = savedSort();
  $('hikes-sort').addEventListener('change', () => {
    try {
      localStorage.setItem(SORT_KEY, $('hikes-sort').value);
    } catch {
      // Stockage indisponible : le tri vaut pour cette visite seulement.
    }
    load();
  });

  const createForm = $('hike-create-form');

  function setCreateOpen(open) {
    createForm.hidden = !open;
    $('hike-new').hidden = open;
    if (open) {
      clearError(createForm);
      createForm.title.focus();
    } else createForm.reset();
  }

  $('hike-new').addEventListener('click', () => setCreateOpen(true));
  createForm.querySelector('[data-action="cancel"]').addEventListener('click', () => setCreateOpen(false));
  createForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearError(createForm);
    const box = createForm.querySelector('[data-role="error"]');
    if (!createForm.title.value.trim()) return failed({ ok: false, code: 'INVALID_TITLE' }, box);
    const button = createForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const res = await api('POST', '/hikes', {
        title: createForm.title.value.trim(),
        description: createForm.description.value.trim(),
      });
      if (failed(res, box)) return undefined;
      setCreateOpen(false);
      upsert(res.data.hike);
      renderList();
    } finally {
      button.disabled = false;
    }
    return undefined;
  });

  // Dialogues : × ferme sans rien faire ; Échap aussi (comportement natif de <dialog>).
  for (const dialog of document.querySelectorAll('#hike-rename-dialog, #hike-delete-dialog')) {
    dialog.querySelector('[data-action="cancel"]').addEventListener('click', () => dialog.close());
  }

  const renameForm = $('hike-rename-dialog').querySelector('form');
  renameForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearError(renameForm);
    const box = renameForm.querySelector('[data-role="error"]');
    if (!renameForm.title.value.trim()) return failed({ ok: false, code: 'INVALID_TITLE' }, box);
    const res = await api('PATCH', `/hikes/${encodeURIComponent(pendingAction.id)}`, {
      title: renameForm.title.value.trim(),
      description: renameForm.description.value,
    });
    if (failed(res, box)) return undefined;
    $('hike-rename-dialog').close();
    upsert(res.data.hike);
    onChanged?.(res.data.hike);
    renderList();
    return undefined;
  });

  const deleteForm = $('hike-delete-dialog').querySelector('form');
  deleteForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const res = await api('DELETE', `/hikes/${encodeURIComponent(pendingAction.id)}`);
    // Déjà supprimée (autre appareil) : le résultat est le même.
    if (res.status !== 404 && failed(res, deleteForm.querySelector('[data-role="error"]'))) return;
    $('hike-delete-dialog').close();
    hikes = hikes.filter((h) => h.id !== pendingAction.id);
    renderList();
    onDeleted?.(pendingAction.id);
  });

  return {
    // À l'entrée dans l'application.
    async show() {
      renderList();
      await load();
    },
    // À la déconnexion.
    reset() {
      hikes = [];
      loaded = false;
      pendingAction = null;
      setCreateOpen(false);
      for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    },
    relocalize() {
      renderList();
    },
    // Randonnée enregistrée ailleurs (trace modifiée) : distance à jour dans la liste.
    // Sans rechargement (la sauvegarde automatique est fréquente) : en tête pour le tri par date,
    // sur place pour les autres tris.
    update(hike) {
      if (!loaded) return;
      if ($('hikes-sort').value === 'updated') hikes = [hike, ...hikes.filter((h) => h.id !== hike.id)];
      else hikes = hikes.map((h) => (h.id === hike.id ? hike : h));
      renderList();
    },
  };
}
