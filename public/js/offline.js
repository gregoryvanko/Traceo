// Randonnées gardées sur l'appareil (lot C1-5, C-01 à C-07, C-19, docs/hors-ligne.md) : dialogue
// d'enregistrement, liste (page sans réseau et onglet de « Mes enregistrements »), contrôle et effacement.
// Les données : offline-store.js ; le téléchargement : offline-download.js ; le suivi : main.js.

import { api, apiBlob } from './api.js';
import { connection } from './connection.js';
import { createOfflineStore } from './offline-store.js';
import { downloadPack, gunzip, MAX_TILES } from './offline-download.js';
import { isAppleMobile } from './share.js';
import { readTileTemplate } from './vector-source.js';
import { getSourceUrl } from './vector-layer.js';

const $ = (id) => document.getElementById(id);
const USER_KEY = 'traceo.user';
const CHECK_TIMEOUT_MS = 8000;
const PLAN_TIMEOUT_MS = 30_000;
const WORKER_TIMEOUT_MS = 20_000;

const svg = (path) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICONS = {
  save: svg('M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 7v8M8.8 12l3.2 3.2 3.2-3.2'),
  update: svg('M20 11a8 8 0 1 0-.6 4M20 5v6h-6'),
  follow: svg('M13 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM11 8.5 10 14l3 2.8.8 4.7M10 14l-2.8 7.5M11.2 9l2.3 3 3 .8M18 10.5v11'),
  done: svg('m5 12.5 4.5 4.5L19 7.5'),
  remove: svg('M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'),
};

// ---- Identité gardée pour ouvrir l'application sans réseau ----------------------------------------
// { id, login, role } : ni jeton, ni mot de passe, ni e-mail. Oubliée à la déconnexion.

export function readStoredUser() {
  try {
    const user = JSON.parse(localStorage.getItem(USER_KEY));
    return typeof user?.id === 'string' ? user : null;
  } catch {
    return null;
  }
}

function writeStoredUser(user) {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify({ id: user.id, login: user.login, role: user.role }));
    else localStorage.removeItem(USER_KEY);
  } catch {
    // Stockage indisponible : rien ne sera gardé non plus.
  }
}

// iPhone et iPad : seulement dans l'application installée (C-18) ; Safari efface sinon après 7 jours.
export function savingSupport() {
  const installed = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if (isAppleMobile() && !installed) return 'install';
  if (!window.indexedDB || !window.CompressionStream || !navigator.serviceWorker) return 'browser';
  return 'ok';
}

// isFollowed(id) : cette randonnée est suivie en ce moment ; onOpen(id) : l'ouvrir en ligne ; onFollow(pack) :
// la suivre depuis l'appareil.
export function setupOffline({ t, getLanguage, onMessage, onUnauthorized, isFollowed, onOpen, onFollow }) {
  const store = createOfflineStore();
  const dialog = $('offline-dialog');
  const form = dialog.querySelector('form');
  const confirmDialog = $('offline-confirm-dialog');
  let packs = [];
  let loading = null;

  // ---- Données ------------------------------------------------------------------------------------

  // Contrôle (C-19) : une randonnée dont un fichier manque n'est plus « prête ».
  async function readPacks() {
    let read = [];
    try {
      read = await store.listPacks();
      for (const pack of read) {
        const found = await store.measure(pack.key);
        if (pack.status === 'ready' && (found.count !== pack.count || found.bytes !== pack.bytes)) {
          pack.status = 'partial';
          await store.putPack(pack);
        }
        pack.bytes = found.bytes;
      }
    } catch {
      // Stockage du navigateur indisponible : aucune randonnée gardée.
    }
    packs = read.sort((a, b) => (b.savedAt ?? Infinity) - (a.savedAt ?? Infinity));
    renderLists();
  }
  function load() {
    loading ??= readPacks().finally(() => { loading = null; });
    return loading;
  }

  // Copie à ouvrir : la complète, sinon l'inachevée (sa carte a des trous).
  const packOf = (id) => packs.find((p) => p.hike.id === id && p.status === 'ready') ?? packs.find((p) => p.hike.id === id) ?? null;
  const isPartial = (id) => packs.some((p) => p.hike.id === id && p.status === 'partial');
  const hikeIds = () => [...new Set(packs.map((p) => p.hike.id))];

  async function remove(id) {
    const removed = packs.filter((p) => p.hike.id === id);
    packs = packs.filter((p) => p.hike.id !== id);
    renderLists();
    for (const pack of removed) await store.deletePack(pack.key);
  }

  // Point créé, modifié (place) ou supprimé (null) pendant le suivi : la copie de la randonnée le sait, pour qu'il
  // reste sur la carte si le réseau se perd de nouveau. En lecture, comme les autres points de la copie.
  async function keepPlace(hikeId, id, place) {
    for (const pack of packs.filter((p) => p.hike.id === hikeId && p.places)) {
      const index = pack.places.findIndex((p) => p.id === id);
      const kept = place ? [{ ...place, canEdit: false, canMove: false, canDelete: false, readOnly: true, requests: [], photos: pack.places[index]?.photos ?? [] }] : [];
      pack.places.splice(index < 0 ? pack.places.length : index, index < 0 ? 0 : 1, ...kept);
      await store.putPack({ ...pack }).catch(() => {}); // appareil plein : le point est sur le serveur
    }
  }

  async function clear() {
    packs = [];
    writeStoredUser(null);
    renderLists();
    try {
      await store.clear();
    } catch {
      // Stockage indisponible : rien à effacer.
    }
  }

  // Randonnées modifiées, ou plus lisibles (C-06, Q3). Seule une réponse claire du serveur efface : ni une
  // coupure, ni une panne, ni une session expirée.
  async function check({ timeout = CHECK_TIMEOUT_MS } = {}) {
    await load();
    const ids = hikeIds();
    if (!ids.length || !connection.isOnline()) return;
    const res = await api('GET', `/account/offline-hikes?ids=${ids.join(',')}`, undefined, { timeout });
    if (!res.ok || !Array.isArray(res.data?.hikes)) return;
    for (const { id, available, version } of res.data.hikes) {
      const mine = packs.filter((p) => p.hike.id === id);
      if (!mine.length) continue;
      const [{ hike: { title } }] = mine;
      if (available === false && !isFollowed(id)) {
        await remove(id);
        onMessage('offline.gone.erased', 'ok', { params: { title } });
      } else {
        for (const pack of mine) {
          const gone = available === false;
          const changed = !gone && pack.version !== version;
          if (pack.gone === gone && pack.changed === changed) continue;
          if (gone && !pack.gone) onMessage('offline.gone.open', 'error', { params: { title } });
          Object.assign(pack, { gone, changed });
          await store.putPack({ ...pack });
        }
      }
    }
    renderLists();
  }

  // ---- Confirmation (effacement) --------------------------------------------------------------------

  let answer = null;
  function confirm({ title, note, action }) {
    $('offline-confirm-title').textContent = title;
    $('offline-confirm-note').textContent = note;
    $('offline-confirm-label').textContent = action;
    confirmDialog.returnValue = '';
    confirmDialog.showModal();
    return new Promise((resolve) => { answer = resolve; });
  }
  confirmDialog.querySelector('[data-action="cancel"]').addEventListener('click', () => confirmDialog.close());
  confirmDialog.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    confirmDialog.close('yes');
  });
  confirmDialog.addEventListener('close', () => answer?.(confirmDialog.returnValue === 'yes'));

  const confirmRemoval = (title) => confirm({ title: t('offline.remove.title', { title }), note: t('offline.remove.note'), action: t('offline.remove') });

  // ---- Dialogue d'enregistrement --------------------------------------------------------------------

  let hike = null; // { id, title }
  let step = null;
  let follow = false; // ouvert par « Suivre » (Q19)
  let finish = null; // réponse à propose()
  let download = null; // AbortController du téléchargement en cours

  const size = (bytes) => t('offline.size', { value: Math.max(0.1, bytes / 1e6).toLocaleString(getLanguage(), { maximumFractionDigits: bytes < 1e7 ? 1 : 0 }) });
  const date = (ms) => new Date(ms).toLocaleString(getLanguage(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  // name : loading, unsupported, ask, running, more, saved, done, failed.
  function show(name, { text = '', note = '', error = null, action = null, second = null, summary = null } = {}) {
    step = name;
    $('offline-dialog-title').textContent = t(`offline.dialog.${name}`, { title: hike.title });
    $('offline-dialog-text').textContent = text;
    $('offline-dialog-text').hidden = !text;
    $('offline-dialog-note').textContent = note;
    $('offline-dialog-note').hidden = !note;
    const box = form.querySelector('[data-role="error"]');
    box.textContent = error ?? '';
    box.hidden = !error;
    $('offline-photos').hidden = !summary?.photoCount;
    if (summary?.photoCount) $('offline-photos-label').textContent = t('offline.photos', { count: summary.photoCount, size: size(summary.photoBytes) });
    $('offline-progress').hidden = name !== 'running';
    const button = $('offline-action');
    button.hidden = !action;
    button.disabled = false;
    if (action) button.innerHTML = `${ICONS[action.icon]}<span></span>`;
    if (action) button.lastElementChild.textContent = t(action.label);
    const other = $('offline-second');
    other.hidden = !second;
    if (second) other.textContent = t(second.label);
    button.onclick = action?.run ?? null;
    other.onclick = second?.run ?? null;
  }

  function end(goOn) {
    const resolve = finish;
    finish = null;
    download?.abort();
    if (dialog.open) dialog.close();
    resolve?.(goOn);
  }
  dialog.querySelector('[data-action="cancel"]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => end(false));
  form.addEventListener('submit', (event) => event.preventDefault());

  const withoutSaving = () => (follow ? { label: 'offline.followOnly', run: () => end(true) } : null);
  const removal = {
    label: 'offline.remove',
    run: async () => {
      const { id, title } = hike;
      dialog.close();
      if (await confirmRemoval(title)) await remove(id);
    },
  };

  function showSaved() {
    const pack = packOf(hike.id);
    show('saved', {
      text: t('offline.saved.text', { date: date(pack.savedAt), size: size(pack.bytes) }),
      note: t(pack.changed ? 'offline.saved.changed' : 'offline.saved.checked'),
      action: { icon: 'update', label: 'offline.update', run: () => ask() },
      second: withoutSaving() ?? removal,
    });
  }

  async function ask() {
    const { id } = hike;
    const current = () => dialog.open && hike?.id === id;
    show('loading', { second: withoutSaving() });
    const res = await api('GET', `/hikes/${encodeURIComponent(id)}/offline?summary=1`, undefined, { timeout: PLAN_TIMEOUT_MS });
    if (!current()) return;
    if (res.status === 401) {
      dialog.close();
      onUnauthorized();
      return;
    }
    if (!res.ok) {
      const key = `error.${res.code}`;
      show('failed', { error: t(t(key) === key ? 'error.UNKNOWN' : key), action: { icon: 'update', label: 'offline.retry', run: ask }, second: withoutSaving() });
      return;
    }
    const summary = res.data;
    const count = Math.ceil(summary.tileCount / MAX_TILES);
    const partial = isPartial(id);
    $('offline-photos').querySelector('input').checked = Boolean(packs.find((p) => p.hike.id === id)?.withPhotos);
    show('ask', {
      text: t('offline.ask.text', { size: size(summary.estimatedBytes) }),
      note: count > 1 ? t('offline.ask.several', { count }) : partial ? t('offline.ask.partial') : t('offline.ask.keep'),
      summary,
      action: { icon: 'save', label: partial ? 'offline.resume' : 'offline.save', run: () => run($('offline-photos').querySelector('input').checked && summary.photoCount > 0) },
      second: withoutSaving(),
    });
  }

  function progress(done, total) {
    const percent = total ? Math.floor((done / total) * 100) : 0;
    $('offline-progress-bar').value = percent;
    $('offline-progress-text').textContent = `${percent} %`;
  }

  // Sans l'application elle-même gardée sur l'appareil, rien ne s'ouvrirait sans réseau (C-04).
  async function applicationKept() {
    let timer;
    const late = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('Service worker absent')), WORKER_TIMEOUT_MS); });
    try {
      await Promise.race([navigator.serviceWorker.ready, late]);
    } finally {
      clearTimeout(timer);
    }
  }

  async function failureKey(error) {
    if (error?.name === 'QuotaExceededError') return 'offline.failed.space';
    if (!(await connection.check())) return 'offline.failed.network';
    return { map: 'offline.failed.map', application: 'offline.failed.application' }[error?.step] ?? 'offline.failed.other';
  }
  const during = (name, promise) => promise.catch((error) => { throw Object.assign(new Error(name, { cause: error }), { step: name }); });

  async function run(withPhotos) {
    const { id } = hike;
    const user = readStoredUser()?.id;
    const controller = new AbortController();
    const { signal } = controller;
    download = controller;
    show('running', { note: t('offline.running.note') });
    progress(0, 0);
    // L'écran éteint, l'iPhone suspend le téléchargement : il reste allumé si l'appareil le permet.
    const lock = await navigator.wakeLock?.request('screen').catch(() => null);
    try {
      navigator.storage?.persist?.().catch(() => {});
      await during('application', applicationKept());
      const res = await api('GET', `/hikes/${encodeURIComponent(id)}/offline`, undefined, { timeout: PLAN_TIMEOUT_MS });
      if (signal.aborted) return;
      if (res.status === 401) {
        dialog.close();
        onUnauthorized();
        return;
      }
      if (!res.ok) throw new Error(res.code);
      const template = await during('map', readTileTemplate(getSourceUrl, (url) => fetch(url, { signal: AbortSignal.timeout(PLAN_TIMEOUT_MS) })));
      const { ready } = await downloadPack({
        store,
        plan: res.data,
        user,
        template,
        withPhotos,
        signal,
        onProgress: progress,
        fetchImpl: (url, options) => during('map', fetch(url, options).then((response) => {
          if (!response.ok && response.status !== 404) throw new Error(String(response.status));
          return response;
        })),
        fetchPhoto: async (place, photoId, photoSize, stop) => {
          const photo = await apiBlob(`/${place.kind === 'bivouac' ? 'bivouacs' : 'pois'}/${encodeURIComponent(place.id)}/photos/${encodeURIComponent(photoId)}/${photoSize}`, { signal: stop });
          if (!photo.ok) throw new Error(`Photo : ${photo.status}`);
          return photo.blob.arrayBuffer();
        },
      });
      await load();
      if (signal.aborted) return;
      if (!ready) {
        show('more', { text: t('offline.more.text'), action: { icon: 'save', label: 'offline.resume', run: () => run(withPhotos) }, second: withoutSaving() });
        return;
      }
      if (packOf(id)?.status !== 'ready') throw new Error('Contrôle final');
      show('done', {
        text: t('offline.done.text', { size: size(packOf(id).bytes) }),
        note: t('offline.done.note'),
        action: follow ? { icon: 'follow', label: 'follow.start', run: () => end(true) } : { icon: 'done', label: 'offline.done.close', run: () => dialog.close() },
      });
    } catch (error) {
      await load();
      if (signal.aborted) return;
      const key = await failureKey(error);
      if (signal.aborted) return;
      show('failed', {
        error: t(key),
        note: isPartial(id) ? t('offline.failed.kept') : '',
        action: { icon: 'update', label: isPartial(id) ? 'offline.resume' : 'offline.retry', run: () => run(withPhotos) },
        second: withoutSaving(),
      });
    } finally {
      controller.abort(); // plus aucune tuile en route après un échec
      if (download === controller) download = null;
      lock?.release().catch(() => {});
    }
  }

  // Dialogue ouvert sur une randonnée { id, title }. Vrai : la suivre maintenant.
  function openDialog(target, { toFollow = false } = {}) {
    hike = { id: target.id, title: target.title };
    follow = toFollow;
    const support = savingSupport();
    if (support !== 'ok') show('unsupported', { text: t(`offline.unsupported.${support}`) });
    else show('loading');
    dialog.showModal();
    const result = new Promise((resolve) => { finish = resolve; });
    if (support === 'ok') {
      check().then(() => {
        if (!dialog.open || hike.id !== target.id || step !== 'loading') return;
        if (packOf(target.id)?.status === 'ready') showSaved();
        else ask();
      });
    }
    return result;
  }

  // Q19 : « Suivre » propose d'enregistrer, ou de mettre à jour ; vrai : suivre, enregistrée ou non.
  async function propose(target) {
    if (savingSupport() !== 'ok' || !connection.isOnline()) return true;
    await check({ timeout: 3000 });
    const pack = packOf(target.id);
    if (pack?.status === 'ready' && !pack.changed) return true;
    if (!connection.isOnline()) return true;
    return openDialog(target, { toFollow: true });
  }

  // ---- Listes ---------------------------------------------------------------------------------------

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function iconButton(icon, label, className, onClick) {
    const button = el('button', `icon-button admin-row__action ${className}`);
    button.type = 'button';
    button.innerHTML = ICONS[icon];
    button.title = label;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', onClick);
    return button;
  }

  function renderRow(id) {
    const pack = packOf(id);
    const { title, distance, ascent } = pack.hike;
    const number = (value, digits = 0) => value.toLocaleString(getLanguage(), { maximumFractionDigits: digits });
    const online = connection.isOnline();
    const li = el('li', 'admin-row');
    const open = el('button', 'admin-row__body admin-row__open');
    open.type = 'button';
    open.title = t(online ? 'records.places.open' : 'follow.start');
    const total = packs.filter((p) => p.hike.id === id).reduce((sum, p) => sum + p.bytes, 0);
    open.append(
      el('span', 'admin-row__title', title),
      el('span', 'admin-row__meta', [t('hikes.km', { value: number(distance / 1000, 1) }), `↑ ${t('hikes.meters', { value: number(Math.round(ascent)) })}`, size(total)].join(' · ')),
    );
    const state = pack.status !== 'ready' ? 'partial' : pack.changed ? 'changed' : 'ready';
    open.append(el('span', `admin-row__meta offline-status offline-status--${state}`, t(`offline.status.${state}`, { date: pack.savedAt ? date(pack.savedAt) : '' })));
    open.addEventListener('click', () => (connection.isOnline() ? onOpen(id) : onFollow(pack)));
    li.append(open);
    if (online && (state !== 'ready' || isPartial(id))) li.append(iconButton('update', t(state === 'partial' ? 'offline.resume' : 'offline.update'), '', () => openDialog(pack.hike)));
    li.append(iconButton('remove', t('offline.remove'), 'admin-row__action--danger', async () => {
      if (await confirmRemoval(title)) await remove(id);
    }));
    return li;
  }

  function renderLists() {
    const ids = hikeIds();
    const total = packs.reduce((sum, p) => sum + p.bytes, 0);
    for (const box of document.querySelectorAll('[data-offline-list]')) {
      box.querySelector('ul').replaceChildren(...ids.map(renderRow));
      box.querySelector('[data-role="empty"]').hidden = ids.length > 0;
      const space = box.querySelector('[data-role="space"]');
      space.hidden = !ids.length;
      space.textContent = t('offline.space', { size: size(total) });
    }
  }
  connection.onChange(renderLists);

  return {
    load,
    check,
    clear,
    remove,
    keepPlace,
    propose,
    openDialog,
    packOf,
    hasPacks: () => packs.length > 0,
    // Connexion : les copies du compte précédent ne restent pas sur l'appareil.
    async signedIn(user) {
      await load();
      if (packs.some((p) => p.user !== user.id)) await clear();
      writeStoredUser(user);
      await check();
    },
    confirmGone: (title) => confirm({ title: t('offline.gone.title', { title }), note: t('offline.gone.note'), action: t('offline.gone.action') }),
    // unsent : bivouacs et POI pas encore envoyés, perdus par la déconnexion.
    confirmLogout: ({ unsent = 0 } = {}) => confirm({
      title: t('offline.logout.title'),
      note: [
        unsent && t('offline.logout.unsent', { count: unsent }),
        packs.length && t('offline.logout.note', { count: hikeIds().length }),
      ].filter(Boolean).join(' '),
      action: t('offline.logout.action'),
    }),
    // Carte et photos lues sur l'appareil par la carte et les fiches (setDevice).
    deviceOf(pack) {
      const read = (path) => store.getFile(pack.key, path).catch(() => undefined);
      return {
        places: pack.places,
        isOnline: () => connection.isOnline(),
        async readTile(z, x, y) {
          const data = await read(`tile/${z}/${x}/${y}`);
          return data?.byteLength ? gunzip(data) : data;
        },
        readPhoto: (photoId, photoSize) => read(`photo/${photoId}/${photoSize}`),
      };
    },
    relocalize: renderLists,
  };
}
