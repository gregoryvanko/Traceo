// Mon compte (lot 12, T-07) : dialogue ouvert par l'entrée « Mon compte » du menu hamburger.
//   - pseudo, et e-mail (jamais affiché ailleurs) ;
//   - « Voir mon profil public » (B-40, lot B6) : la page que voient les autres ;
//   - « Exporter mes données » : archive ZIP (GET /api/account/export) ;
//   - « Supprimer mon compte » (pas pour l'administrateur, défini dans le .env) : second dialogue
//     qui dit ce qui sera effacé (GET /api/account/footprint) et demande de retaper son pseudo
//     (POST /api/account/delete, décision de Gregory, 17/12/2026). Après la suppression, retour à la landing page.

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

  function showError(box, code) {
    const key = `error.${code}`;
    box.textContent = t(t(key) === key ? 'error.UNKNOWN' : key);
    box.hidden = false;
  }

  function open() {
    const user = getUser();
    if (!user) return;
    $('account-login').textContent = user.login;
    $('account-email').textContent = user.email ?? '-';
    $('account-email-unverified').hidden = !user.email || user.emailVerified;
    const isAdmin = user.role === 'admin';
    $('account-delete-area').hidden = isAdmin;
    $('account-admin-note').hidden = !isAdmin;
    error.hidden = true;
    status.hidden = true;
    dialog.showModal();
  }

  dialog.querySelector('[data-action="cancel"]').addEventListener('click', () => dialog.close());

  $('account-profile').addEventListener('click', () => {
    dialog.close();
    onOpenProfile(getUser().login);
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
      if (deleteDialog.open) deleteDialog.close();
      if (dialog.open) dialog.close();
    },
  };
}
