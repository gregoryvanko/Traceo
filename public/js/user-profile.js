// Profil public d'un utilisateur (B-40, lot B6) : initiale, pseudo, mois d'inscription, randonnées
// publiques, bivouacs et POI communautaires qu'il a créés (GET /api/users/:login). Page par-dessus la carte,
// comme « Rechercher ». Ouverte en touchant un pseudo (barre et fiche d'une randonnée, fiche d'un point,
// avis) ou, pour le sien, depuis « Mon compte ». Fermée, elle laisse voir la fiche d'où l'on vient.
// À ne pas confondre avec le profil altimétrique (profile.js).

import { api } from './api.js';
import { el, resultRows } from './result-rows.js';

const $ = (id) => document.getElementById(id);

// Pseudo à toucher : bouton présenté comme un lien, ouvre le profil.
export function loginLink(login, { t, onOpenProfile }) {
  const link = el('button', 'login-link', login);
  link.type = 'button';
  link.title = t('profilePage.open', { login });
  link.addEventListener('click', () => onOpenProfile(login));
  return link;
}

// Texte traduit dont {login} devient un pseudo à toucher (simple texte sans onOpenProfile) : liste de
// nœuds.
export function textWithLogin(key, login, params, { t, onOpenProfile }) {
  const [before, after = ''] = t(key, { ...params, login: '\u0000' }).split('\u0000');
  return [before, onOpenProfile ? loginLink(login, { t, onOpenProfile }) : login, after];
}

// onOpenHike(id), onOpenPlace(kind, id) : contenu touché ; la page se ferme avant.
export function setupUserProfile({ t, getLanguage, onUnauthorized, onOpenHike, onOpenPlace }) {
  const view = $('profile-view');
  const rows = resultRows({ t, getLanguage });
  let login = null;
  let user = null;
  let tab = 'hikes';
  let items = [];
  let page = 0;
  let more = false;
  let status = null; // clé du message affiché
  let request = 0;
  let opener = null; // élément qui avait le focus

  function setStatus(key) {
    status = key;
    $('profile-status').textContent = key ? t(key) : '';
    $('profile-status').hidden = !key;
  }

  function renderHead() {
    const name = user?.login ?? login ?? '';
    $('profile-login').textContent = name;
    $('profile-initial').textContent = name.slice(0, 1).toUpperCase();
    $('profile-since').textContent = user
      ? t('profilePage.since', { date: new Date(`${user.since}-01T00:00:00Z`).toLocaleDateString(getLanguage(), { month: 'long', year: 'numeric', timeZone: 'UTC' }) })
      : '';
    for (const button of view.querySelectorAll('[data-profile-tab]')) {
      const name = button.dataset.profileTab;
      button.setAttribute('aria-selected', String(name === tab));
      button.querySelector('[data-count]').textContent = user ? user[name].toLocaleString(getLanguage()) : '';
      button.setAttribute('aria-label', user ? `${t(`profilePage.${name}`)} (${user[name]})` : t(`profilePage.${name}`));
      button.title = t(`profilePage.${name}`);
    }
    $('profile-section').textContent = t(`profilePage.${tab}`);
  }

  function renderList() {
    $('profile-results').replaceChildren(...items.map((item) => (tab === 'hikes'
      ? rows.hike(item, () => leaveTo(() => onOpenHike(item.id)), { withAuthor: false })
      : rows.place(item, () => leaveTo(() => onOpenPlace(item.kind, item.id))))));
    $('profile-more').hidden = !more;
  }

  // Un contenu s'ouvre à la place de la fiche d'où l'on vient : le focus n'y revient pas.
  function leaveTo(action) {
    opener = null;
    close();
    action();
  }

  function failed(res) {
    if (res.status === 401) return onUnauthorized();
    const key = `error.${res.code}`;
    return setStatus(t(key) === key ? 'error.UNKNOWN' : key);
  }

  async function load({ next = false } = {}) {
    const current = ++request;
    const path = `/users/${encodeURIComponent(login)}`;
    if (!next) {
      items = [];
      page = 0;
      more = false;
      renderList();
      setStatus('app.loading');
    }
    $('profile-more').disabled = true;
    const [head, res] = await Promise.all([
      user ? null : api('GET', path),
      api('GET', `${path}/${tab}?page=${page + 1}`),
    ]);
    if (current !== request) return undefined;
    $('profile-more').disabled = false;
    if (head && !head.ok) return failed(head);
    if (head) {
      user = head.data.user;
      renderHead();
    }
    if (!res.ok) return failed(res);
    page += 1;
    // La liste a pu bouger entre deux pages : aucun élément en double.
    const known = new Set(items.map((item) => item.id));
    items = [...items, ...res.data[tab].filter((item) => !known.has(item.id))];
    more = res.data.more;
    setStatus(items.length ? null : `profilePage.empty.${tab}`);
    renderList();
    return undefined;
  }

  function showTab(name) {
    tab = name;
    renderHead();
    load();
  }

  for (const button of view.querySelectorAll('[data-profile-tab]')) {
    button.addEventListener('click', () => showTab(button.dataset.profileTab));
  }
  $('profile-more').addEventListener('click', () => load({ next: true }));
  $('profile-close').addEventListener('click', () => close());
  view.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented) close();
  });

  function open(name) {
    if (view.hidden) opener = document.activeElement;
    login = name;
    user = null;
    view.hidden = false;
    view.scrollTop = 0;
    showTab('hikes');
    $('profile-close').focus({ preventScroll: true });
  }

  function close() {
    if (view.hidden) return;
    view.hidden = true;
    request += 1; // une réponse en route ne doit rien afficher
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }

  return {
    open,
    close,
    relocalize() {
      if (view.hidden) return;
      renderHead();
      setStatus(status);
      renderList();
    },
    // Déconnexion : rien ne reste pour le compte suivant.
    reset() {
      opener = null;
      close();
      login = null;
      user = null;
      items = [];
      more = false;
      setStatus(null);
      renderHead();
      renderList();
    },
  };
}
