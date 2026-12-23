// « Mes randonnées » (lot 4), onglet de la page « Mes enregistrements » depuis le 19/12/2026 (avant,
// dans le panneau de gauche) : liste en cartes (A-70, option A), création (A-10), ouvrir, menu ⋯ (renommer,
// publier ou rendre privée (lot B1), exporter, supprimer avec confirmation, A-71). Tout passe par l'API /api/hikes.
// Ouvrir une randonnée (lot 5) : toucher son titre l'affiche sur la carte, avec sa trace
// (public/js/track-editor.js, appelé par main.js via onOpen).

import { api, apiUpload, apiDownload, saveBlob } from './api.js';
import { connection } from './connection.js';
import { buildSavedGpx, DEFAULT_GPX_FORMAT } from './gpx-export.js';
import { shareFile } from './share.js';
import { listStages } from './stages.js';
import { translatePage } from './i18n.js';

const $ = (id) => document.getElementById(id);

function normalize(text) {
  return String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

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
// savedCopy(id, { serverFailed }) : copie gardée sur l'appareil { hike, places, savedAt } à exporter à la
// place du serveur, ou null (lot C1-6).
// onCreateOpen() : la carte « Nouvelle randonnée » s'ouvre (option B, 19/12/2026 : « Mes
// enregistrements » se ferme pour la laisser voir).
export function setupHikes({ t, getLanguage, onUnauthorized, onMessage, onOpen, onChanged, onDeleted, onOffline, savedCopy, onCreateOpen }) {
  let hikes = [];
  let loaded = false;
  let loadRequest = 0;
  let pendingAction = null; // randonnée visée par le dialogue ouvert
  // Lot 11 : action lancée depuis l'administration sur la randonnée d'un autre (choix 15, Gregory,
  // 16/12/2026) : done(action, résultat) est appelé au lieu de mettre à jour « Mes randonnées »,
  // qui ne montre que les siennes.
  let externalDone = null;

  // ---- Formats ----------------------------------------------------------------

  function formatDistance(meters) {
    const km = (meters ?? 0) / 1000;
    return t('hikes.km', { value: km.toLocaleString(getLanguage(), { maximumFractionDigits: 1 }) });
  }

  // Date en chiffres, au format de la langue : JJ/MM/AAAA en français, MM/JJ/AAAA en anglais
  // (demande de Gregory, 14/12/2026).
  function formatDate(value) {
    return new Date(value).toLocaleDateString(getLanguage(), { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function formatMeters(value) {
    return t('hikes.meters', { value: Math.round(value ?? 0).toLocaleString(getLanguage()) });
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

  // Carte d'une randonnée (option A, Gregory, 14/12/2026) : titre, chiffres clés (distance, D+,
  // étapes), visibilité et date ; les actions sont dans le menu ⋯.
  function card(hike) {
    const item = $('hike-card-template').content.firstElementChild.cloneNode(true);
    const field = (name) => item.querySelector(`[data-field="${name}"]`);
    field('title').textContent = hike.title;
    field('distance').textContent = formatDistance(hike.distance);
    field('ascent').textContent = formatMeters(hike.ascent);
    field('stages').textContent = String(hike.stageCount);
    // Randonnée sans trace : pas d'étapes affichées (A-70, 18/12/2026).
    field('stages').parentElement.hidden = !hike.stageCount;
    const isPublic = hike.visibility === 'public';
    field('visibility-text').textContent = t(isPublic ? 'hikes.visibility.public' : 'hikes.visibility.private');
    field('visibility').querySelector('svg').toggleAttribute('hidden', !isPublic);
    field('visibility').classList.toggle('hike-badge--public', isPublic);
    field('updated').textContent = t('hikes.updated', { date: formatDate(hike.updatedAt) });
    // Toucher la carte ouvre la randonnée sur la carte (lot 5).
    item.querySelector('.hike-card__open').addEventListener('click', () => open(hike));
    const more = item.querySelector('.hike-card__more');
    more.addEventListener('click', (event) => {
      event.stopPropagation();
      if (menuHike?.id === hike.id) closeMenu();
      else openMenu(hike, more);
    });
    return item;
  }

  function renderList() {
    closeMenu();
    const list = $('hikes-list');
    list.replaceChildren();
    const status = $('hikes-status');
    // Recherche par titre (page « Mes enregistrements », 19/12/2026), sans accents ni majuscules.
    const query = normalize($('hikes-search').value.trim());
    const shown = query ? hikes.filter((h) => normalize(h.title).includes(query)) : hikes;
    status.textContent = !loaded ? t('app.loading')
      : !hikes.length ? t('hikes.empty')
        : shown.length ? '' : t('records.noMatch');
    status.hidden = !status.textContent;
    for (const hike of shown) list.append(card(hike));
    translatePage(list);
  }

  // ---- Menu ⋯ -------------------------------------------------------------------
  // Un seul menu, placé sous le bouton ⋯ de la carte visée ; il se ferme par un nouveau toucher
  // sur ⋯, un toucher ailleurs, Échap, ou le défilement de la liste.

  const menu = $('hike-menu');
  const scroller = menu.closest('.admin-view');
  let menuHike = null;
  let menuButton = null;

  function openMenu(hike, button) {
    closeMenu();
    menuHike = hike;
    menuButton = button;
    button.setAttribute('aria-expanded', 'true');
    menu.querySelector('[data-action="publish"]').hidden = hike.visibility === 'public';
    menu.querySelector('[data-action="unpublish"]').hidden = hike.visibility !== 'public';
    menu.querySelector('[data-action="offline"]').hidden = !hike.distance;
    const panel = scroller; // la page « Mes enregistrements », qui défile
    menu.hidden = false;
    const box = button.getBoundingClientRect();
    const host = panel.getBoundingClientRect();
    // Sous le bouton, aligné à droite ; au-dessus s'il n'y a pas la place en bas.
    let top = box.bottom - host.top + panel.scrollTop + 4;
    if (box.bottom + menu.offsetHeight + 8 > host.bottom) top = box.top - host.top + panel.scrollTop - menu.offsetHeight - 4;
    menu.style.top = `${Math.max(0, top)}px`;
    menu.style.left = `${box.right - host.left - menu.offsetWidth}px`;
    menu.querySelector('[role="menuitem"]').focus();
  }

  function closeMenu({ restoreFocus = false } = {}) {
    if (!menuHike) return;
    menu.hidden = true;
    menuButton?.setAttribute('aria-expanded', 'false');
    if (restoreFocus) menuButton?.focus();
    menuHike = null;
    menuButton = null;
  }

  for (const item of menu.querySelectorAll('[data-action]')) {
    item.addEventListener('click', () => {
      const hike = menuHike;
      closeMenu();
      externalDone = null;
      if (hike) runAction(item.dataset.action, hike);
    });
  }
  menu.addEventListener('keydown', (event) => {
    const items = [...menu.querySelectorAll('[role="menuitem"]:not([hidden])')];
    const index = items.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu({ restoreFocus: true });
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(index + step + items.length) % items.length].focus();
    } else if (event.key === 'Tab') closeMenu();
  });
  document.addEventListener('pointerdown', (event) => {
    if (menuHike && !menu.contains(event.target) && !menuButton?.contains(event.target)) closeMenu();
  });
  scroller.addEventListener('scroll', () => closeMenu(), { passive: true });

  // ---- Actions ------------------------------------------------------------------

  async function load() {
    const request = (loadRequest += 1);
    const res = await api('GET', `/hikes?sort=${$('hikes-sort').value}`);
    if (request !== loadRequest) return; // une réponse plus récente arrive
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
    if (action === 'delete') return openDelete(hike);
    if (action === 'export') return openExport(hike);
    if (action === 'offline') return onOffline(hike);
    if (action === 'publish') return openPublish(hike);
    if (action === 'unpublish') return openUnpublish(hike);
    return undefined;
  }

  async function openRename(hike) {
    const dialog = $('hike-rename-dialog');
    const form = dialog.querySelector('form');
    clearError(form);
    form.title.value = hike.title;
    // La description d'une randonnée publique ne peut pas être vidée (lot B1).
    const label = form.querySelector('[data-role="description-label"]');
    label.dataset.i18n = hike.visibility === 'public' ? 'hikes.publish.description' : 'hikes.description';
    label.textContent = t(label.dataset.i18n);
    // La liste n'a pas la description : on la lit si besoin.
    form.description.value = '';
    dialog.showModal();
    if (hike.description === undefined) {
      const res = await api('GET', `/hikes/${encodeURIComponent(hike.id)}`);
      if (!failed(res, form.querySelector('[data-role="error"]'))) form.description.value = res.data.hike.description;
    } else form.description.value = hike.description;
  }

  // Publier (lot B1, B-02) : la description, obligatoire, se complète dans le dialogue. Le bouton
  // attend qu'elle soit lue, pour ne pas écraser celle du serveur.
  async function openPublish(hike) {
    const dialog = $('hike-publish-dialog');
    const form = dialog.querySelector('form');
    const submit = form.querySelector('button[type="submit"]');
    clearError(form);
    $('hike-publish-text').textContent = t('hikes.publish.question', { title: hike.title });
    form.description.value = '';
    form.description.disabled = true;
    submit.disabled = true;
    dialog.showModal();
    const res = await api('GET', `/hikes/${encodeURIComponent(hike.id)}`);
    if (pendingAction !== hike) return; // un autre dialogue a été ouvert entre-temps
    if (failed(res, form.querySelector('[data-role="error"]'))) return;
    form.description.value = res.data.hike.description;
    // Sans trace, pas de publication (Gregory, 22/12/2026) : dit tout de suite, le bouton reste inactif.
    if (!(res.data.hike.distance > 0)) {
      failed({ ok: false, code: 'PUBLISH_WITHOUT_TRACK' }, form.querySelector('[data-role="error"]'));
      return;
    }
    form.description.disabled = false;
    submit.disabled = false;
  }

  // Rendre privée (B-03). Pour la randonnée d'un autre, l'administrateur est prévenu que seul son
  // auteur pourra la publier à nouveau.
  function openUnpublish(hike) {
    const dialog = $('hike-unpublish-dialog');
    clearError(dialog.querySelector('form'));
    $('hike-unpublish-text').textContent = t('hikes.unpublish.question', { title: hike.title });
    const other = externalDone && !hikes.some((h) => h.id === hike.id);
    $('hike-unpublish-note').textContent = t(other ? 'hikes.unpublish.noteAdmin' : 'hikes.unpublish.note');
    dialog.showModal();
  }

  function openDelete(hike) {
    const dialog = $('hike-delete-dialog');
    clearError(dialog.querySelector('form'));
    $('hike-delete-text').textContent = t('hikes.delete.question', { title: hike.title });
    dialog.showModal();
  }

  // ---- GPX (lot 10) ---------------------------------------------------------------

  // Export (A-64) : toute la randonnée (3 formats, « une trace par jour » par défaut) ou une étape.
  // Sans réseau (C-14, lot C1-6) : le fichier est fabriqué ici, d'après la copie gardée sur l'appareil.
  const exportForm = $('gpx-export-dialog').querySelector('form');
  const SAVED_COPY_TIMEOUT_MS = 8000;
  let exportCopy = null; // copie dont vient le fichier, ou null : le serveur

  function syncExportForm() {
    const stage = exportForm.what.value === 'stage';
    exportForm.stage.disabled = !stage;
    for (const input of exportForm.querySelectorAll('[name="format"]')) input.disabled = stage;
    exportForm.querySelector('[data-role="formats"]').setAttribute('aria-disabled', String(stage));
  }
  for (const input of exportForm.querySelectorAll('[name="what"]')) input.addEventListener('change', syncExportForm);

  function fillExportStages(full) {
    const stages = listStages(full);
    const chosen = exportForm.stage.value;
    exportForm.stage.replaceChildren(...stages.map((stage) => {
      const option = document.createElement('option');
      option.value = String(stage.index);
      option.textContent = stage.name || t('stages.default', { n: stage.index + 1 });
      return option;
    }));
    if (stages[Number(chosen)]) exportForm.stage.value = chosen || '0';
    return stages.length > 0;
  }

  // Un seul fichier d'après la copie : l'archive ZIP reste en ligne (Q11).
  function setExportCopy(copy) {
    exportCopy = copy;
    $('gpx-format-files').hidden = Boolean(copy);
    const note = $('gpx-export-note');
    note.hidden = !copy;
    if (!copy) return;
    if (exportForm.format.value === 'files') exportForm.format.value = DEFAULT_GPX_FORMAT;
    const date = copy.savedAt && new Date(copy.savedAt).toLocaleString(getLanguage(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    note.textContent = date ? t('gpx.export.saved', { date }) : t('gpx.export.savedPartial');
    fillExportStages(copy.hike);
    exportForm.querySelector('button[type="submit"]').disabled = false;
  }

  async function openExport(hike) {
    const copy = savedCopy(hike.id);
    if (!copy && !connection.isOnline()) return onMessage('offline.gpx', 'error');
    const dialog = $('gpx-export-dialog');
    clearError(exportForm);
    exportForm.reset();
    $('gpx-export-title').textContent = t('gpx.export.title', { title: hike.title });
    exportForm.stage.replaceChildren();
    const submit = exportForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    syncExportForm();
    setExportCopy(copy);
    dialog.showModal();
    if (copy) return undefined;
    // Les noms des étapes sont dans la forme complète de la randonnée. Une copie sur l'appareil prend le
    // relais d'un serveur muet.
    const fallback = savedCopy(hike.id, { serverFailed: true });
    const res = await api('GET', `/hikes/${encodeURIComponent(hike.id)}`, undefined, { timeout: fallback ? SAVED_COPY_TIMEOUT_MS : undefined });
    if (!dialog.open || pendingAction !== hike) return undefined;
    if (res.code === 'NETWORK' && fallback) return setExportCopy(fallback);
    if (failed(res, exportForm.querySelector('[data-role="error"]'))) return undefined;
    if (fillExportStages(res.data.hike)) submit.disabled = false;
    else failed({ ok: false, code: 'HIKE_WITHOUT_TRACK' }, exportForm.querySelector('[data-role="error"]'));
    return undefined;
  }

  // Fabriqué et partagé sans rien attendre : l'iPhone n'ouvre sa feuille de partage que sur un toucher.
  async function exportSaved() {
    const stage = exportForm.what.value === 'stage' ? Number(exportForm.stage.value) : null;
    const file = buildSavedGpx(exportCopy, { format: exportForm.format.value, stage, lang: getLanguage() });
    if (await shareFile(new Blob([file.content], { type: 'application/gpx+xml' }), file.name)) $('gpx-export-dialog').close();
  }

  exportForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearError(exportForm);
    const params = new URLSearchParams({ lang: getLanguage() });
    if (exportForm.what.value === 'stage') params.set('stage', exportForm.stage.value);
    else params.set('format', exportForm.format.value);
    const submit = exportForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      if (exportCopy) return await exportSaved();
      const { id } = pendingAction;
      const res = await apiDownload(`/hikes/${encodeURIComponent(id)}/gpx?${params}`);
      if (failed(res, exportForm.querySelector('[data-role="error"]'))) {
        const copy = res.code === 'NETWORK' && savedCopy(id, { serverFailed: true });
        if (copy) setExportCopy(copy);
        return undefined;
      }
      saveBlob(res.blob, res.filename);
      $('gpx-export-dialog').close();
      return undefined;
    } finally {
      submit.disabled = false;
    }
  });

  // Import (A-60 à A-63) : le fichier est envoyé tel quel ; s'il a plusieurs traces, le serveur
  // demande de choisir (A-62) et le fichier est renvoyé avec le choix. La randonnée créée s'ouvre.
  const importInput = $('hike-import-file');
  const choiceForm = $('gpx-choice-dialog').querySelector('form');
  let importFile = null;
  // Destination de l'import : null = nouvelle randonnée ; { hikeId, prepare, done } = étape(s)
  // ajoutée(s) à la fin d'une randonnée (bouton du panneau des étapes, Gregory, 18/12/2026).
  let importTarget = null;
  const importButtons = () => [$('hike-import'), $('stages-import')].filter(Boolean);

  $('hike-import').addEventListener('click', () => {
    importTarget = null;
    importInput.click();
  });
  importInput.addEventListener('change', () => {
    const [file] = importInput.files;
    importInput.value = ''; // le même fichier pourra être choisi à nouveau
    if (file) sendImport(file);
  });

  async function sendImport(file, tracks, box) {
    importFile = file;
    const target = importTarget;
    const params = new URLSearchParams({ name: file.name, lang: getLanguage() });
    if (tracks !== undefined) params.set('tracks', tracks);
    for (const button of importButtons()) button.disabled = true;
    try {
      // Étape ajoutée : ce qui reste à enregistrer de la trace ouverte part d'abord.
      if (target) await target.prepare?.();
      const path = target ? `/hikes/${encodeURIComponent(target.hikeId)}/import` : '/hikes/import';
      const res = await apiUpload(`${path}?${params}`, file);
      if (res.code === 'GPX_CHOICE_REQUIRED') return openChoice(res.data.tracks);
      if (failed(res, box)) return undefined;
      $('gpx-choice-dialog').close();
      upsert(res.data.hike);
      renderList();
      if (target) {
        onMessage('gpx.appended', 'ok');
        await target.done?.(res.data.hike);
      } else {
        onMessage('gpx.imported', 'ok');
        onOpen?.(res.data.hike);
      }
    } finally {
      for (const button of importButtons()) button.disabled = false;
    }
    return undefined;
  }

  function openChoice(tracks) {
    clearError(choiceForm);
    choiceForm.reset();
    $('gpx-choice-title').textContent = t('gpx.choice.title', { count: tracks.length });
    choiceForm.track.replaceChildren(...tracks.map((track) => {
      const option = document.createElement('option');
      option.value = String(track.index);
      option.textContent = `${track.name || t('gpx.choice.unnamed', { n: track.index + 1 })} (${formatDistance(track.distance)})`;
      return option;
    }));
    choiceForm.track.disabled = true;
    $('gpx-choice-dialog').showModal();
  }
  for (const input of choiceForm.querySelectorAll('[name="choice"]')) {
    input.addEventListener('change', () => {
      choiceForm.track.disabled = choiceForm.choice.value !== 'one';
    });
  }
  choiceForm.addEventListener('submit', (event) => {
    event.preventDefault();
    clearError(choiceForm);
    const tracks = choiceForm.choice.value === 'one' ? choiceForm.track.value : 'all';
    sendImport(importFile, tracks, choiceForm.querySelector('[data-role="error"]'));
  });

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

  $('hikes-search').addEventListener('input', () => renderList());

  const createForm = $('hike-create-form');

  // Carte flottante « Nouvelle randonnée » (option B, Gregory, 19/12/2026).
  const createCard = $('hike-create-card');
  function setCreateOpen(open) {
    createCard.hidden = !open;
    if (open) {
      onCreateOpen?.();
      clearError(createForm);
      createForm.title.focus();
    } else createForm.reset();
  }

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
      // La randonnée créée s'ouvre aussitôt, vide donc en mode « édition » (A-26), pour poser
      // le premier point sans autre geste (décision de Gregory, 18/12/2026).
      await open(res.data.hike);
    } finally {
      button.disabled = false;
    }
    return undefined;
  });

  // Dialogues : × ferme sans rien faire ; Échap aussi (comportement natif de <dialog>).
  for (const dialog of document.querySelectorAll('#hike-rename-dialog, #hike-publish-dialog, #hike-unpublish-dialog, #hike-delete-dialog, #gpx-export-dialog, #gpx-choice-dialog')) {
    dialog.querySelector('[data-action="cancel"]').addEventListener('click', () => dialog.close());
  }

  // Changement de visibilité enregistré : mêmes répercussions qu'un renommage.
  async function sendVisibility(dialog, body, message) {
    const form = dialog.querySelector('form');
    const submit = form.querySelector('button[type="submit"]');
    clearError(form);
    submit.disabled = true;
    try {
      const res = await api('PATCH', `/hikes/${encodeURIComponent(pendingAction.id)}`, body);
      if (failed(res, form.querySelector('[data-role="error"]'))) return;
      dialog.close();
      if (!externalDone || hikes.some((h) => h.id === res.data.hike.id)) upsert(res.data.hike);
      externalDone?.('visibility', res.data.hike);
      onChanged?.(res.data.hike);
      renderList();
      onMessage(message, 'ok');
    } finally {
      submit.disabled = false;
    }
  }

  const publishForm = $('hike-publish-dialog').querySelector('form');
  publishForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const description = publishForm.description.value.trim();
    if (!description) return failed({ ok: false, code: 'PUBLISH_INCOMPLETE' }, publishForm.querySelector('[data-role="error"]'));
    return sendVisibility($('hike-publish-dialog'), { visibility: 'public', description }, 'hikes.published');
  });
  $('hike-unpublish-dialog').querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    sendVisibility($('hike-unpublish-dialog'), { visibility: 'private' }, 'hikes.unpublished');
  });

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
    // Depuis l'administration : « Mes randonnées » n'est touchée que si c'est une des siennes.
    if (!externalDone || hikes.some((h) => h.id === res.data.hike.id)) upsert(res.data.hike);
    externalDone?.('rename', res.data.hike);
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
    externalDone?.('delete', pendingAction);
  });

  return {
    // Lot 11 : renommer, publier ou rendre privée (lot B1), exporter ou supprimer la randonnée d'un autre depuis la liste
    // globale de l'administration, avec les mêmes dialogues. done(action, randonnée) à la fin.
    act(action, hike, done) {
      closeMenu();
      externalDone = done ?? null;
      runAction(action, hike);
    },
    // Panneau des étapes : choisir un GPX à ajouter à la fin de la randonnée hikeId.
    // prepare() : avant l'envoi (enregistrer la trace) ; done(randonnée) : après l'ajout.
    importInto(target) {
      importTarget = target;
      importInput.click();
    },
    // Menu hamburger : ouvre le formulaire de création (18/12/2026).
    startCreate() {
      setCreateOpen(true);
      // Panneau encore fermé à l'instant du clic (visibilité en transition, 0,2 s) : le champ
      // Titre ne prend pas le focus tout de suite, on le lui redonne une fois le panneau ouvert.
      if (document.activeElement !== createForm.title) {
        setTimeout(() => {
          if (!createCard.hidden) createForm.title.focus();
        }, 250);
      }
    },
    // À l'entrée dans l'application.
    async show() {
      renderList();
      await load();
    },
    // À la déconnexion.
    reset() {
      closeMenu();
      hikes = [];
      loaded = false;
      pendingAction = null;
      externalDone = null;
      setCreateOpen(false);
      $('hikes-search').value = '';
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
