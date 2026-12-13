// Traductions de l'interface (T-04) : français par défaut, anglais au choix.
// Les textes sont dans /i18n/<langue>.json ; le choix est mémorisé dans le navigateur.
//
// Dans le HTML :
//   data-i18n="cle"                    → remplace le texte de l'élément
//   data-i18n-attr="attribut:cle;..."  → remplace un ou plusieurs attributs
// En JavaScript : t('cle', { nom: 'valeur' }) remplace {nom} dans le texte.

export const SUPPORTED_LANGUAGES = ['fr', 'en'];
export const DEFAULT_LANGUAGE = 'fr';
const STORAGE_KEY = 'traceo.lang';

let currentLanguage = DEFAULT_LANGUAGE;
let messages = {};
const listeners = new Set();

function readStoredLanguage() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return SUPPORTED_LANGUAGES.includes(stored) ? stored : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE; // stockage indisponible (navigation privée stricte)
  }
}

function storeLanguage(lang) {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Pas de mémorisation possible : la langue reste valable pour la page en cours.
  }
}

async function loadMessages(lang) {
  const response = await fetch(`/i18n/${lang}.json`);
  if (!response.ok) throw new Error(`Traductions ${lang} introuvables`);
  return response.json();
}

export function getLanguage() {
  return currentLanguage;
}

export function t(key, params = {}) {
  const text = messages[key];
  if (text === undefined) return key; // clé manquante : visible, donc facile à repérer
  return text.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
}

export function translatePage(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n);
  }
  for (const el of root.querySelectorAll('[data-i18n-attr]')) {
    for (const pair of el.dataset.i18nAttr.split(';')) {
      const [attr, key] = pair.split(':').map((s) => s.trim());
      if (attr && key) el.setAttribute(attr, t(key));
    }
  }
  document.documentElement.lang = currentLanguage;
}

export async function setLanguage(lang) {
  if (!SUPPORTED_LANGUAGES.includes(lang)) lang = DEFAULT_LANGUAGE;
  messages = await loadMessages(lang);
  currentLanguage = lang;
  storeLanguage(lang);
  translatePage();
  for (const listener of listeners) listener(lang);
}

// Appelé quand la langue change (pour retraduire les textes construits en JavaScript).
export function onLanguageChange(listener) {
  listeners.add(listener);
}

export async function initI18n() {
  await setLanguage(readStoredLanguage());
}
