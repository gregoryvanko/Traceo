// Panneau « Mes randonnées » (lot 4) : liste (A-70), création (A-10), ouvrir, renommer,
// dupliquer, supprimer avec confirmation (A-71). Tout passe par l'API /api/hikes.
// « Ouvrir » affiche la randonnée dans le panneau ; la trace s'y construira au lot 5.

import { api } from './api.js';
import { translatePage } from './i18n.js';

const $ = (id) => document.getElementById(id);

// onUnauthorized : jeton refusé (retour à la connexion) ; onMessage(key, kind) : message global.
export function setupHikes({ t, getLanguage, onUnauthorized, onMessage }) {
  let hikes = [];
  let loaded = false;
  let current = null; // randonnée ouverte (forme complète)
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
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'hike-item__open';
      open.title = t('hikes.open');
      const title = document.createElement('span');
      title.className = 'hike-item__title';
      title.textContent = hike.title;
      const meta = document.createElement('span');
      meta.className = 'hike-meta';
      meta.textContent = metaText(hike);
      open.append(title, meta);
      open.addEventListener('click', () => openHike(hike.id));
      const actions = document.createElement('div');
      actions.className = 'hike-actions';
      actions.append(actionButtons(hike));
      item.append(open, actions);
      list.append(item);
    }
    translatePage(list);
  }

  function renderDetail() {
    const detail = !!current;
    $('hikes-list-view').hidden = detail;
    $('hike-detail-view').hidden = !detail;
    if (!detail) return;
    $('hike-detail-title').textContent = current.title;
    $('hike-detail-meta').textContent = metaText(current);
    $('hike-detail-description').textContent = current.description;
    $('hike-detail-description').hidden = !current.description;
    const actions = $('hike-detail-view').querySelector('[data-role="hike-actions"]');
    actions.replaceChildren(actionButtons(current));
    translatePage(actions);
  }

  // ---- Actions ------------------------------------------------------------------

  async function load() {
    const res = await api('GET', '/hikes');
    if (failed(res)) return;
    hikes = res.data.hikes;
    loaded = true;
    renderList();
  }

  async function openHike(id) {
    const res = await api('GET', `/hikes/${encodeURIComponent(id)}`);
    if (failed(res)) {
      if (res.status === 404) await load(); // supprimée entre-temps (autre appareil)
      return;
    }
    current = res.data.hike;
    renderDetail();
  }

  function closeHike() {
    current = null;
    renderDetail();
    renderList();
  }

  // Met à jour la liste locale après une modification (la plus récente remonte en tête).
  function upsert(hike) {
    hikes = [hike, ...hikes.filter((h) => h.id !== hike.id)];
    if (current?.id === hike.id) current = hike;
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
    current = null;
    renderDetail();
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
      current = res.data.hike; // la nouvelle randonnée s'ouvre directement
      renderDetail();
    } finally {
      button.disabled = false;
    }
    return undefined;
  });

  $('hike-back').addEventListener('click', closeHike);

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
    renderDetail();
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
    if (current?.id === pendingAction.id) current = null;
    renderDetail();
    renderList();
  });

  return {
    // À l'entrée dans l'application.
    async show() {
      current = null;
      renderDetail();
      renderList();
      await load();
    },
    // À la déconnexion.
    reset() {
      hikes = [];
      loaded = false;
      current = null;
      pendingAction = null;
      setCreateOpen(false);
      for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
      renderDetail();
    },
    relocalize() {
      renderList();
      renderDetail();
    },
  };
}
