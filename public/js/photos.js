// Photos d'un bivouac ou d'un POI (lot 9, A-52) : rangée de vignettes dans la fiche, envoi, visionneuse.
//
// Décisions de Gregory (16/12/2026) :
//   - une rangée de vignettes dans la fiche, un bouton « + » (icône appareil photo) qui disparaît
//     quand la limite MAX_PHOTOS est atteinte ; ordre d'envoi, sans légende ;
//   - toucher une vignette ouvre la visionneuse plein écran (précédente / suivante, supprimer avec
//     confirmation) ;
//   - les images sont téléchargées par fetch avec le jeton (pas d'exception à l'authentification),
//     puis affichées depuis la mémoire du navigateur (URL blob:, libérée en quittant la fiche) ;
//   - le serveur réduit l'image, retire toutes ses métadonnées (GPS compris) et l'enregistre en JPEG.
// Une photo s'envoie tout de suite, sans attendre « Enregistrer » de la fiche.
// Bivouacs et POI communautaires (décisions de Gregory, 18/12/2026) : tout utilisateur connecté
// ajoute des photos (limite partagée) ; chacun retire les siennes ; celle d'un autre fait l'objet
// d'une demande de retrait validée par l'administrateur (onRequestRemoval).
// Fiche en lecture (demande de Gregory, 19/12/2026) : photos montrées seulement s'il y en a, sans
// ajout ni suppression ; ajouter ou retirer une photo se fait en modification (setEditable).

import { apiBlob, apiUpload, api } from './api.js';

const $ = (id) => document.getElementById(id);
const MAX_BYTES = 10 * 1024 * 1024; // même limite que le serveur (PHOTO_MAX_BYTES)
const TYPES = ['image/jpeg', 'image/png'];
const pathOf = (kind) => (kind === 'bivouac' ? 'bivouacs' : 'pois');

// t : traduction. onUnauthorized() : jeton refusé. errorKey(code) : clé de message d'erreur.
// readLocal(photoId, size) : image gardée sur l'appareil (lot C1-5), ou undefined.
// onRequestRemoval(photo) : demander le retrait d'une photo envoyée par un autre.
export function setupPhotos({ readLocal = async () => undefined, t, onUnauthorized, errorKey, onRequestRemoval }) {
  const box = $('place-photos');
  const list = $('place-photos-list');
  const addButton = $('place-photo-add');
  const input = $('place-photo-input');
  const status = $('place-photos-status');
  const viewer = $('photo-viewer');
  const viewerImage = $('photo-viewer-image');
  const deleteDialog = $('photo-delete-dialog');

  let owner = null; // { kind, id } : contenu dont la fiche est ouverte
  let photos = [];
  let limit = 0;
  let uploading = 0;
  let editable = false; // fiche en modification : ajout et suppression permis
  let viewing = -1; // index de la photo ouverte dans la visionneuse
  let generation = 0; // change à chaque fiche : ignore les réponses d'une fiche quittée
  const urls = new Map(); // `${photoId}/${size}` → URL blob:

  const base = () => `/${pathOf(owner.kind)}/${encodeURIComponent(owner.id)}/photos`;

  async function imageUrl(photoId, size) {
    const key = `${photoId}/${size}`;
    if (urls.has(key)) return urls.get(key);
    const gen = generation;
    const path = `${base()}/${encodeURIComponent(photoId)}/${size}`;
    const local = await readLocal(photoId, size);
    const res = local ? { ok: true, blob: new Blob([local], { type: 'image/jpeg' }) } : await apiBlob(path);
    if (res.status === 401) {
      onUnauthorized();
      return null;
    }
    if (!res.ok || gen !== generation) return null;
    const url = URL.createObjectURL(res.blob);
    urls.set(key, url);
    return url;
  }

  function releaseUrls() {
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
  }

  let shown = null; // message affiché : { key, params, kind }, retraduit au changement de langue
  function setStatus(key, params, kind = 'info') {
    shown = key ? { key, params, kind } : null;
    status.textContent = key ? t(key, params) : '';
    status.classList.toggle('is-error', kind === 'error');
    status.hidden = !key;
  }

  function render() {
    list.replaceChildren();
    photos.forEach((photo, index) => {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'place-photo';
      const label = t('places.photos.open', { n: index + 1 });
      button.title = label;
      button.setAttribute('aria-label', label);
      const img = document.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      button.append(img);
      button.addEventListener('click', () => openViewer(index));
      li.append(button);
      list.append(li);
      imageUrl(photo.id, 'thumb').then((url) => {
        if (url) img.src = url;
        else button.classList.add('is-broken');
      });
    });
    for (let i = 0; i < uploading; i += 1) {
      const li = document.createElement('li');
      li.className = 'place-photo place-photo--pending';
      li.setAttribute('aria-hidden', 'true');
      list.append(li);
    }
    addButton.hidden = !editable || photos.length + uploading >= limit;
    $('place-photos-count').textContent = t('places.photos.count', { n: photos.length, max: limit });
    $('place-photos-count').hidden = !editable;
    box.hidden = !owner || !limit || (!editable && !photos.length && !uploading);
  }

  // Une seule photo à la fois (décision de Gregory, 16/12/2026).
  async function upload(file) {
    setStatus(null);
    if (photos.length + uploading >= limit) return undefined;
    // Vérifications rapides avant l'envoi ; le serveur refait les siennes sur le contenu.
    if (!TYPES.includes(file.type)) return setStatus('error.UNSUPPORTED_PHOTO_FORMAT', {}, 'error');
    if (file.size > MAX_BYTES) return setStatus('error.PHOTO_TOO_LARGE', {}, 'error');
    const gen = generation;
    uploading += 1;
    render();
    const res = await apiUpload(base(), file);
    if (gen !== generation) return undefined; // fiche quittée pendant l'envoi
    uploading -= 1;
    if (res.status === 401) return onUnauthorized();
    if (!res.ok) setStatus(errorKey(res.code), {}, 'error');
    else {
      photos = res.data.photos;
      limit = res.data.limit;
    }
    render();
    return undefined;
  }

  addButton.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (file && owner) upload(file);
  });

  // ---- Visionneuse plein écran --------------------------------------------------------------

  async function showInViewer(index) {
    viewing = index;
    const photo = photos[index];
    $('photo-viewer-position').textContent = t('places.photos.position', { n: index + 1, total: photos.length });
    $('photo-viewer-prev').disabled = index === 0;
    $('photo-viewer-next').disabled = index === photos.length - 1;
    const remove = $('photo-viewer-delete');
    remove.hidden = !editable;
    const label = t(photo.canDelete ? 'places.photos.delete' : 'places.photos.requestRemoval');
    remove.title = label;
    remove.setAttribute('aria-label', label);
    // La vignette, déjà chargée, s'affiche en attendant la grande image.
    viewerImage.src = urls.get(`${photo.id}/thumb`) ?? '';
    const url = await imageUrl(photo.id, 'full');
    if (url && viewing === index && photos[index]?.id === photo.id) viewerImage.src = url;
  }

  function openViewer(index) {
    if (!photos[index]) return;
    viewer.showModal();
    showInViewer(index);
  }

  function step(delta) {
    const next = viewing + delta;
    if (next >= 0 && next < photos.length) showInViewer(next);
  }

  $('photo-viewer-prev').addEventListener('click', () => step(-1));
  $('photo-viewer-next').addEventListener('click', () => step(1));
  $('photo-viewer-close').addEventListener('click', () => viewer.close());
  viewer.addEventListener('close', () => {
    viewing = -1;
    viewerImage.removeAttribute('src');
  });
  viewer.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') step(-1);
    if (event.key === 'ArrowRight') step(1);
  });
  // Balayer vers la gauche ou la droite sur téléphone et iPad.
  let touchX = null;
  viewer.addEventListener('touchstart', (event) => {
    touchX = event.touches.length === 1 ? event.touches[0].clientX : null;
  }, { passive: true });
  viewer.addEventListener('touchend', (event) => {
    if (touchX === null) return;
    const dx = event.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
  });

  // Suppression, après confirmation (dialogue d'action, décision de Gregory, 15/12/2026).
  $('photo-viewer-delete').addEventListener('click', () => {
    if (viewing < 0 || !editable) return;
    const photo = photos[viewing];
    if (!photo.canDelete) {
      onRequestRemoval?.(photo);
      return;
    }
    deleteDialog.querySelector('[data-role="error"]').hidden = true;
    deleteDialog.showModal();
  });
  deleteDialog.querySelector('[data-action="cancel"]').addEventListener('click', () => deleteDialog.close());
  deleteDialog.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const photo = photos[viewing];
    if (!photo || !owner) return deleteDialog.close();
    const res = await api('DELETE', `${base()}/${encodeURIComponent(photo.id)}`);
    if (res.status === 401) {
      deleteDialog.close();
      viewer.close();
      return onUnauthorized();
    }
    if (!res.ok && res.status !== 404) {
      const errorBox = deleteDialog.querySelector('[data-role="error"]');
      errorBox.textContent = t(errorKey(res.code));
      errorBox.hidden = false;
      return undefined;
    }
    photos = res.ok ? res.data.photos : photos.filter((p) => p.id !== photo.id);
    deleteDialog.close();
    render();
    if (!photos.length) viewer.close();
    else showInViewer(Math.min(viewing, photos.length - 1));
    return undefined;
  });

  return {
    // Fiche ouverte : data.photos et data.photoLimit viennent de la fiche (GET du contenu).
    show(kind, data) {
      const same = owner?.kind === kind && owner?.id === data.id;
      if (!same) {
        generation += 1;
        releaseUrls();
        uploading = 0;
        setStatus(null);
      }
      owner = { kind, id: data.id };
      photos = data.photos ?? [];
      limit = data.photoLimit ?? 0;
      render();
    },
    // Lecture (false) ou modification (true) de la fiche.
    setEditable(on) {
      editable = Boolean(on);
      if (owner) render();
    },
    // Fiche quittée.
    clear() {
      generation += 1;
      owner = null;
      photos = [];
      uploading = 0;
      releaseUrls();
      setStatus(null);
      list.replaceChildren();
      if (viewer.open) viewer.close();
    },
    relocalize() {
      if (owner) render();
      if (shown) setStatus(shown.key, shown.params, shown.kind);
    },
  };
}
