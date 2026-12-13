// Landing page, authentification et coquille de l'application (lot 2).
// Vues : chargement, landing (connexion / inscription / mot de passe oublié), nouveau mot de passe,
// application (« Mes randonnées »). Les liens reçus par e-mail arrivent avec le jeton dans le
// fragment de l'URL (#verify-email=… ou #reset-password=…), jamais envoyé au serveur par le navigateur.

import { initI18n, setLanguage, getLanguage, onLanguageChange, t } from './i18n.js';
import { api, getToken, setToken } from './api.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['view-loading', 'view-landing', 'view-reset', 'view-app'];

let currentUser = null;
let resetToken = null;
let notice = null; // { key, kind: 'ok' | 'error' }

// ---- Affichage -------------------------------------------------------------

function showView(id) {
  for (const view of VIEWS) $(view).hidden = view !== id;
}

function renderNotice() {
  const el = $('notice');
  el.hidden = !notice;
  if (!notice) return;
  el.textContent = t(notice.key);
  el.className = `notice notice--${notice.kind}`;
}

function setNotice(key, kind = 'ok') {
  notice = key ? { key, kind } : null;
  renderNotice();
}

function renderUser() {
  $('user-area').hidden = !currentUser;
  if (!currentUser) return;
  $('user-login').textContent = currentUser.login;
  $('verify-banner').hidden = currentUser.role === 'admin' || currentUser.emailVerified;
  $('admin-note').hidden = currentUser.role !== 'admin';
}

function renderLanguageButtons() {
  for (const button of document.querySelectorAll('.lang-button')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === getLanguage()));
  }
}

// Onglets de la carte d'authentification : login, signup, forgot.
function showTab(name) {
  for (const tab of document.querySelectorAll('.tab')) {
    tab.setAttribute('aria-selected', String(tab.dataset.tab === name || (name === 'forgot' && tab.dataset.tab === 'login')));
  }
  for (const panel of document.querySelectorAll('[data-panel]')) {
    panel.hidden = panel.dataset.panel !== name;
    clearError(panel);
  }
}

// Erreurs : le code stable de l'API est traduit (clé error.<CODE>) ; message générique sinon.
function errorKey(code) {
  const key = `error.${code}`;
  return t(key) === key ? 'error.UNKNOWN' : key;
}

function showError(form, key) {
  const box = form.querySelector('[data-role="error"]');
  box.dataset.key = key;
  box.textContent = t(key);
  box.hidden = false;
}

function clearError(form) {
  const box = form.querySelector('[data-role="error"]');
  if (!box) return;
  box.hidden = true;
  delete box.dataset.key;
}

function retranslateErrors() {
  for (const box of document.querySelectorAll('[data-role="error"][data-key]')) {
    box.textContent = t(box.dataset.key);
  }
}

// Empêche le double envoi pendant un appel.
async function submitting(form, action) {
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  clearError(form);
  try {
    await action();
  } finally {
    button.disabled = false;
  }
}

// ---- Session ---------------------------------------------------------------

function enterApp(user, token) {
  if (token) setToken(token);
  currentUser = user;
  renderUser();
  showView('view-app'); // LP-12 : après connexion ou inscription, « Mes randonnées »
}

function leaveApp() {
  setToken(null);
  currentUser = null;
  renderUser();
  showTab('login');
  showView('view-landing');
}

// ---- Formulaires -----------------------------------------------------------

$('login-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  submitting(form, async () => {
    const res = await api('POST', '/auth/login', { login: form.login.value.trim(), password: form.password.value });
    if (!res.ok) return showError(form, errorKey(res.code));
    form.reset();
    setNotice(null);
    enterApp(res.data.user, res.data.token);
  });
});

$('signup-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  // Vérifications locales (l'API refait les mêmes).
  if (!/^[A-Za-z0-9_-]{3,30}$/.test(form.login.value.trim())) return showError(form, 'error.INVALID_LOGIN');
  if (!form.email.checkValidity() || !form.email.value.trim()) return showError(form, 'error.INVALID_EMAIL');
  if (form.password.value.length < 8) return showError(form, 'error.INVALID_PASSWORD');
  if (!form.acceptCgu.checked) return showError(form, 'error.CGU_NOT_ACCEPTED');
  submitting(form, async () => {
    const res = await api('POST', '/auth/signup', {
      login: form.login.value.trim(),
      email: form.email.value.trim(),
      password: form.password.value,
      acceptCgu: true,
      lang: getLanguage(),
    });
    if (!res.ok) return showError(form, errorKey(res.code));
    form.reset();
    setNotice('signup.done');
    enterApp(res.data.user, res.data.token);
  });
});

$('forgot-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  submitting(form, async () => {
    const res = await api('POST', '/auth/forgot-password', { login: form.login.value.trim(), lang: getLanguage() });
    if (!res.ok) return showError(form, errorKey(res.code));
    form.reset();
    setNotice('forgot.sent');
    showTab('login');
  });
});

$('reset-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (form.password.value.length < 8) return showError(form, 'error.INVALID_PASSWORD');
  submitting(form, async () => {
    const res = await api('POST', `/auth/reset-password/${encodeURIComponent(resetToken)}`, { password: form.password.value });
    if (!res.ok) return showError(form, errorKey(res.code));
    form.reset();
    resetToken = null;
    // Toutes les connexions ont été révoquées : on se reconnecte avec le nouveau mot de passe.
    setNotice('reset.done');
    leaveApp();
  });
});

$('logout-button').addEventListener('click', async () => {
  await api('POST', '/auth/logout');
  setNotice(null);
  leaveApp();
});

$('resend-button').addEventListener('click', async () => {
  const res = await api('POST', '/auth/resend-verification', { lang: getLanguage() });
  if (res.ok) setNotice('verify.resent');
  else if (res.code === 'ALREADY_VERIFIED') {
    currentUser.emailVerified = true;
    renderUser();
  } else setNotice(errorKey(res.code), 'error');
});

for (const el of document.querySelectorAll('[data-tab]')) {
  el.addEventListener('click', () => showTab(el.dataset.tab));
}
for (const button of document.querySelectorAll('.lang-button')) {
  button.addEventListener('click', () => setLanguage(button.dataset.lang));
}

onLanguageChange(() => {
  renderLanguageButtons();
  renderNotice();
  retranslateErrors();
});

// ---- Démarrage -------------------------------------------------------------

// Lit un jeton reçu par e-mail dans le fragment, puis l'efface de l'URL et de l'historique.
function takeLinkFromHash() {
  const match = /^#(verify-email|reset-password)=([A-Za-z0-9_-]+)$/.exec(window.location.hash);
  if (!match) return null;
  history.replaceState(null, '', window.location.pathname + window.location.search);
  return { purpose: match[1], token: match[2] };
}

// Traite un lien reçu par e-mail. Renvoie true si l'écran « nouveau mot de passe » est affiché.
async function handleLink() {
  const link = takeLinkFromHash();
  if (link?.purpose === 'verify-email') {
    const res = await api('POST', `/auth/verify-email/${encodeURIComponent(link.token)}`);
    setNotice(res.ok ? 'verify.done' : errorKey(res.code), res.ok ? 'ok' : 'error');
    if (res.ok && currentUser) {
      currentUser.emailVerified = true;
      renderUser();
    }
  }
  if (link?.purpose === 'reset-password') {
    // Le lien de réinitialisation passe avant une éventuelle session ouverte.
    resetToken = link.token;
    showView('view-reset');
    return true;
  }
  return false;
}

async function start() {
  await initI18n();
  renderLanguageButtons();
  showTab('login');

  if (await handleLink()) return;

  // LP-15 : déjà connecté → directement dans l'application.
  if (getToken()) {
    const res = await api('GET', '/auth/me');
    if (res.ok) return enterApp(res.data.user);
    if (res.status === 401) setToken(null);
    else if (res.code === 'NETWORK') setNotice('error.NETWORK', 'error');
  }
  leaveApp();
}

// Lien ouvert dans un onglet où Traceo est déjà chargé : seul le fragment change.
window.addEventListener('hashchange', handleLink);

start();
