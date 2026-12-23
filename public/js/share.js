// Lien de partage (B-27, lot B7) d'une randonnée publique, d'un bivouac ou d'un POI communautaire :
// <adresse de Traceo>/#hike=<id>, #bivouac=<id>, #poi=<id>. Il ouvre la fiche, sans compte aussi. Rien n'est
// secret dans ce lien : un contenu redevenu privé ou supprimé ne s'ouvre plus.
// Téléphone et tablette : feuille de partage du système ; ailleurs : lien copié.

import { saveBlob } from './api.js';

const LINK = /^#(hike|bivouac|poi)=([0-9a-f]{24})$/i;

export const shareUrl = ({ kind, id }) => `${window.location.origin}${window.location.pathname}#${kind}=${id}`;

// Lien de partage dans l'adresse de la page : { kind, id }, retiré de l'adresse pour que le même lien
// puisse être rouvert ; null sinon.
export function takeSharedLink() {
  const match = LINK.exec(window.location.hash);
  if (!match) return null;
  history.replaceState(null, '', window.location.pathname + window.location.search);
  return { kind: match[1].toLowerCase(), id: match[2].toLowerCase() };
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Presse-papiers refusé, ou page sans HTTPS : ancienne méthode.
    const field = document.createElement('textarea');
    field.value = text;
    field.readOnly = true;
    field.className = 'share-copy';
    document.body.append(field);
    field.select();
    const done = document.execCommand('copy');
    field.remove();
    return done;
  }
}

// target : { kind, id, title }.
export async function share(target, { onMessage }) {
  const url = shareUrl(target);
  if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: target.title, url });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return; // feuille refermée sans partager
    }
  }
  if (await copy(url)) onMessage('share.copied');
  else onMessage('share.failed', 'error');
}

export const isAppleMobile = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// Fichier fabriqué sur l'appareil (export GPX sans réseau, C-14) : feuille de partage sur iPhone et iPad,
// téléchargement ailleurs. Faux si le partage est annulé. À appeler directement sur un toucher.
export async function shareFile(blob, filename) {
  const data = { files: [new File([blob], filename, { type: blob.type })] };
  if (isAppleMobile() && navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return true;
    } catch (error) {
      if (error.name === 'AbortError') return false;
    }
  }
  saveBlob(blob, filename);
  return true;
}
