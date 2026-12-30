// Mon compte (lot 12, T-07) : dialogue ouvert par l'entrée « Mon compte » du menu hamburger.
//   - pseudo, mois d'inscription, et e-mail (jamais affiché ailleurs) ;
//   - mes chiffres, privés compris (GET /api/account/summary, demande de Gregory, 23/12/2026) ;
//   - « Voir mon profil public » (B-40, lot B6) : la page que voient les autres ;
//   - « Exporter mes données » : archive ZIP (GET /api/account/export) ;
//   - « Changer mon mot de passe » (pas pour l'administrateur) et « Déconnecter mes autres appareils » (30/12/2026) ;
//   - « Supprimer mon compte » (pas pour l'administrateur, défini dans le .env) : second dialogue
//     qui dit ce qui sera effacé (GET /api/account/footprint) et demande de retaper son pseudo
//     (POST /api/account/delete, décision de Gregory, 17/12/2026). Après la suppression, retour à la landing page.
// L'administrateur ouvre la même fiche pour un autre utilisateur (demande de Gregory, 23/12/2026) : en
// lecture, sans e-mail, ni export, ni suppression (GET /api/admin/users/:id/summary).

import { api, apiDownload, saveBlob } from './api.js';

const $ = (id) => document.getElementById(id);

// getUser() : utilisateur connecté { login, email, emailVerified, role } ; onUnauthorized() : jeton
// expiré ; onOpenProfile(login) : son profil public ; onDeleted() : compte supprimé (quitter l'application).
export function setupAccount({ t, getLanguage, getUser, onUnauthorized, onOpenProfile, onDeleted }) {
  const dialog = $('account-dialog');
  const error = dialog.querySelector('[data-role="error"]');
  const status = $('account-export-status');
  const deleteDialog = $('account-delete-dialog');
  const deleteForm = deleteDialog.querySelector('form');
  const deleteError = deleteForm.querySelector('[data-role="error"]');

  const passwordDialog = $('account-password-dialog');
  const passwordForm = passwordDialog.querySelector('form');
  const passwordError = passwordForm.querySelector('[data-role="error"]');

  let other = null; // utilisateur consulté par l'administrateur ; null : mon compte
  let summaryRequest = 0; // une réponse en retard ne remplace pas la suivante

  function showError(box, code) {
    const key = `error.${code}`;
    box.textContent = t(t(key) === key ? 'error.UNKNOWN' : key);
    box.hidden = false;
  }

  // target : utilisateur { id, login, role } consulté par l'administrateur ; sans lui, mon compte.
  function open(target = null) {
    const user = target ?? getUser();
    if (!user) return;
    other = target;
    // « Mes randonnées » ou « Ses randonnées ».
    for (const el of dialog.querySelectorAll('[data-other]')) {
      el.dataset.own ??= el.dataset.i18n;
      el.dataset.i18n = other ? el.dataset.other : el.dataset.own;
      el.textContent = t(el.dataset.i18n);
    }
    $('account-login').textContent = user.login;
    $('account-initial').textContent = user.login.slice(0, 1).toUpperCase();
    // L'administrateur, défini dans le .env, n'a pas d'e-mail.
    $('account-email').textContent = other ? '' : user.email ?? '';
    $('account-email-line').hidden = Boolean(other) || !user.email;
    $('account-email-unverified').hidden = Boolean(other) || user.emailVerified;
    const isAdmin = user.role === 'admin';
    $('account-role').hidden = !isAdmin;
    $('account-export-area').hidden = Boolean(other);
    $('account-password').hidden = isAdmin || Boolean(other);
    $('account-logout-others').hidden = Boolean(other);
    $('account-delete-area').hidden = isAdmin || Boolean(other);
    $('account-admin-note').hidden = !isAdmin || Boolean(other);
    error.hidden = true;
    status.hidden = true;
    renderSummary(null);
    dialog.showModal();
    loadSummary();
  }

  // Chiffres relus à chaque ouverture. summary null : en cours de lecture, un tiret à la place.
  function renderSummary(summary) {
    const number = (value) => value.toLocaleString(getLanguage(), { maximumFractionDigits: 0 });
    const set = (id, value) => { $(`account-${id}`).textContent = summary ? number(value) : '–'; };
    set('hikes-public', summary?.hikes.public);
    set('hikes-private', summary?.hikes.private);
    set('bivouacs', summary?.bivouacs);
    set('pois', summary?.pois);
    set('favorites', summary?.favorites);
    set('reviews', summary?.reviews);
    // Espace insécable : la ligne garde sa hauteur pendant la lecture.
    $('account-since').textContent = summary
      ? t('profilePage.since', { date: new Date(`${summary.since}-01T00:00:00Z`).toLocaleDateString(getLanguage(), { month: 'long', year: 'numeric', timeZone: 'UTC' }) })
      : '\u00a0';
    $('account-hikes-totals').textContent = summary
      ? t('account.hikes.totals', { distance: number(summary.hikes.distance / 1000), ascent: number(summary.hikes.ascent) })
      : '\u00a0';
    $('account-pending').textContent = summary?.pending ? t('account.pending', { count: number(summary.pending) }) : '';
    $('account-pending').hidden = !summary?.pending;
  }

  async function loadSummary() {
    const request = ++summaryRequest;
    const res = await api('GET', other ? `/admin/users/${encodeURIComponent(other.id)}/summary` : '/account/summary');
    if (request !== summaryRequest || !dialog.open) return;
    if (res.status === 401) {
      dialog.close();
      onUnauthorized();
      return;
    }
    if (!res.ok) {
      showError(error, res.code);
      return;
    }
    renderSummary(res.data);
  }

  dialog.querySelector('[data-action="cancel"]').addEventListener('click', () => dialog.close());

  $('account-profile').addEventListener('click', () => {
    dialog.close();
    onOpenProfile((other ?? getUser()).login);
  });

  $('account-export').addEventListener('click', async () => {
    const button = $('account-export');
    button.disabled = true;
    error.hidden = true;
    status.textContent = t('account.export.running');
    status.hidden = false;
    const res = await apiDownload(`/account/export?lang=${getLanguage()}`);
    button.disabled = false;
    status.hidden = true;
    if (res.status === 401) {
      dialog.close();
      onUnauthorized();
      return;
    }
    if (!res.ok) {
      showError(error, res.code);
      return;
    }
    saveBlob(res.blob, res.filename);
  });

  $('account-logout-others').addEventListener('click', async () => {
    const button = $('account-logout-others');
    button.disabled = true;
    error.hidden = true;
    status.hidden = true;
    const res = await api('POST', '/auth/logout-others');
    button.disabled = false;
    if (res.status === 401) {
      dialog.close();
      onUnauthorized();
      return;
    }
    if (!res.ok) {
      showError(error, res.code);
      return;
    }
    status.textContent = t(res.data.revoked ? 'account.logoutOthers.done' : 'account.logoutOthers.none');
    status.hidden = false;
  });

  $('account-password').addEventListener('click', () => {
    passwordForm.reset();
    passwordForm.elements.username.value = getUser()?.login ?? '';
    passwordError.hidden = true;
    dialog.close(); // un seul dialogue à la fois
    passwordDialog.showModal();
  });
  passwordDialog.querySelector('[data-action="cancel"]').addEventListener('click', () => passwordDialog.close());
  passwordDialog.addEventListener('close', () => passwordForm.reset());
  passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { current, next } = passwordForm.elements;
    const button = passwordForm.querySelector('button[type="submit"]');
    passwordError.hidden = true;
    button.disabled = true;
    const res = await api('POST', '/auth/change-password', { currentPassword: current.value, newPassword: next.value });
    button.disabled = false;
    if (res.status === 401) {
      passwordDialog.close();
      onUnauthorized();
      return;
    }
    if (!res.ok) {
      showError(passwordError, res.code);
      (res.code === 'INVALID_PASSWORD' ? next : current).select();
      return;
    }
    passwordDialog.close();
    open();
    status.textContent = t('account.password.done');
    status.hidden = false;
  });

  $('account-delete').addEventListener('click', async () => {
    error.hidden = true;
    const res = await api('GET', '/account/footprint');
    if (res.status === 401) {
      dialog.close();
      onUnauthorized();
      return;
    }
    if (!res.ok) {
      showError(error, res.code);
      return;
    }
    const f = res.data;
    $('account-delete-detail').textContent = t('account.delete.detail', { hikes: f.hikes, bivouacs: f.bivouacs + (f.pois ?? 0) })
      + (f.reviews ? ` ${t('account.delete.reviews', { count: f.reviews })}` : '')
      + (f.keptHikes ? ` ${t('account.delete.keptHikes', { count: f.keptHikes })}` : '')
      + (f.kept ? ` ${t('account.delete.kept', { count: f.kept })}` : '');
    $('account-delete-extra').textContent = f.otherHikes ? t('account.delete.shared', { count: f.otherHikes }) : '';
    $('account-delete-extra').hidden = !f.otherHikes;
    $('account-delete-login-label').textContent = t('account.delete.login', { login: getUser()?.login ?? '' });
    deleteForm.reset();
    deleteError.hidden = true;
    dialog.close(); // un seul dialogue à la fois
    deleteDialog.showModal();
  });

  deleteDialog.querySelector('[data-action="cancel"]').addEventListener('click', () => deleteDialog.close());
  deleteForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const login = deleteForm.elements.login.value.trim();
    if (login.toLowerCase() !== (getUser()?.login ?? '').toLowerCase()) {
      showError(deleteError, 'LOGIN_MISMATCH');
      deleteForm.elements.login.select();
      return;
    }
    const button = deleteForm.querySelector('button[type="submit"]');
    button.disabled = true;
    const res = await api('POST', '/account/delete', { login });
    button.disabled = false;
    if (res.status === 401) {
      deleteDialog.close();
      dialog.close();
      onUnauthorized();
      return;
    }
    if (!res.ok) {
      showError(deleteError, res.code);
      deleteForm.elements.login.select();
      return;
    }
    deleteForm.reset();
    deleteDialog.close();
    dialog.close();
    onDeleted();
  });

  return {
    open,
    reset() {
      if (passwordDialog.open) passwordDialog.close();
      if (deleteDialog.open) deleteDialog.close();
      if (dialog.open) dialog.close();
    },
  };
}
