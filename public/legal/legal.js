// Pages juridiques (lot 13) : complète la page avec la version en vigueur du texte et l'adresse de
// contact de l'éditeur, et le délai avant qu'un bivouac ou un POI devienne public et la durée de conservation
// des logs (ADM-16), lus sur l'API publique GET /api/legal (CONTACT_EMAIL reste hors du code).
// La page indique son texte par <body data-doc="terms|privacy"> et sa langue par <html lang>.

import { formatDelay } from '/js/delay.js';

const lang = document.documentElement.lang === 'en' ? 'en' : 'fr';
const doc = document.body.dataset.doc;

function formatVersion(version) {
  const date = /^(\d{4})-(\d{2})-(\d{2})/.exec(version ?? '');
  if (!date) return version ?? '';
  const d = new Date(Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3])));
  return d.toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

async function fill() {
  let info;
  try {
    const response = await fetch('/api/legal');
    if (!response.ok) return;
    info = await response.json();
  } catch {
    return; // hors ligne : la page reste lisible sans la date ni l'adresse
  }
  for (const el of document.querySelectorAll('[data-legal="version"]')) {
    el.textContent = formatVersion(info[doc]?.version);
  }
  for (const el of document.querySelectorAll('[data-legal="delay"]')) {
    if (info.placeDelayHours) el.textContent = formatDelay(info.placeDelayHours, lang);
  }
  for (const el of document.querySelectorAll('[data-legal="retention"]')) {
    if (info.logRetentionDays) el.textContent = formatDelay(info.logRetentionDays * 24, lang);
  }
  for (const el of document.querySelectorAll('[data-legal="contact"]')) {
    if (!info.contactEmail) continue;
    const link = document.createElement('a');
    link.href = `mailto:${info.contactEmail}`;
    link.textContent = info.contactEmail;
    el.replaceChildren(link);
  }
}

// Bouton « Retour » : revient à la page précédente de Traceo si elle existe, sinon à l'accueil.
for (const back of document.querySelectorAll('[data-legal="back"]')) {
  back.addEventListener('click', (event) => {
    if (history.length > 1 && document.referrer.startsWith(window.location.origin)) {
      event.preventDefault();
      history.back();
    }
  });
}

fill();
