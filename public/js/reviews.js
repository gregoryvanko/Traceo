// Avis (B-30, B-31, B-35, lot B5) : section « Avis » d'une randonnée publique (carte des étapes) et d'un
// bivouac communautaire (sa fiche) : note moyenne, mon avis d'abord, puis ceux des autres, derniers écrits
// d'abord. Écrire et modifier passent par un dialogue commun ; supprimer (le mien, tous pour l'admin) se
// confirme. API : GET|POST|PATCH|DELETE /api/<hikes|bivouacs>/:id/reviews.

import { api } from './api.js';
import { loginLink } from './user-profile.js';

const $ = (id) => document.getElementById(id);
const PATHS = { hike: 'hikes', bivouac: 'bivouacs' };
const STAR = 'm12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z';
const ICONS = {
  add: '<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  more: '<path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export const starIcon = (full, size) => `<svg class="star${full ? ' star--full' : ''}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="${STAR}"/></svg>`;

// « ★ 4,3 (12) », ou null sans avis : résultats de la recherche, en-têtes. summary : { average, count }.
export function ratingBadge(summary, { t, getLanguage }) {
  if (!summary?.count) return null;
  const value = summary.average.toLocaleString(getLanguage(), { maximumFractionDigits: 1 });
  const badge = el('span', 'rating-badge');
  badge.innerHTML = starIcon(true, 14);
  badge.append(el('span', '', `${value} (${summary.count})`));
  badge.title = t(summary.count > 1 ? 'reviews.average' : 'reviews.averageOne', { value, count: summary.count });
  badge.setAttribute('role', 'img');
  badge.setAttribute('aria-label', badge.title);
  return badge;
}

// onOpenProfile(login) : pseudo de l'auteur d'un avis touché (B-40). requireAccount() : faux pour un visiteur,
// qui est alors invité à se connecter (LP-21).
export function setupReviews({ requireAccount, t, getLanguage, onUnauthorized, onMessage, onOpenProfile }) {
  const dialog = $('review-dialog');
  const form = dialog.querySelector('form');
  const deleteDialog = $('review-delete-dialog');
  let editing = null; // { section, review } : avis écrit (review null) ou modifié
  let deleting = null; // { section, review }

  function errorKey(code) {
    const key = `error.${code}`;
    return t(key) === key ? 'error.UNKNOWN' : key;
  }
  function showError(box, key) {
    box.hidden = !key;
    box.textContent = key ? t(key) : '';
    if (key) box.dataset.key = key;
    else delete box.dataset.key;
  }
  const errorBox = (container) => container.querySelector('[data-role="error"]');

  // ---- Dialogue : écrire ou modifier mon avis --------------------------------------------

  const radios = [...form.querySelectorAll('input[name="rating"]')];
  for (const radio of radios) radio.nextElementSibling.innerHTML = starIcon(true, 34);
  // Étoiles pleines jusqu'à la note choisie.
  function renderStars() {
    const value = Number(form.elements.rating.value) || 0;
    for (const radio of radios) radio.parentElement.classList.toggle('is-on', Number(radio.value) <= value);
  }
  for (const radio of radios) radio.addEventListener('change', renderStars);

  // Jour local, AAAA-MM-JJ : dernière date de passage possible.
  function today() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  function openForm(section, review) {
    editing = { section, review };
    $('review-title').textContent = t(review ? 'reviews.edit' : 'reviews.add');
    for (const radio of radios) radio.checked = Number(radio.value) === review?.rating;
    form.elements.comment.value = review?.comment ?? '';
    form.elements.visitedOn.max = today();
    form.elements.visitedOn.value = review?.visitedOn ?? '';
    renderStars();
    showError(errorBox(form), null);
    dialog.showModal();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!editing) return dialog.close();
    const { section, review } = editing;
    const box = errorBox(form);
    showError(box, null);
    const body = {
      rating: Number(form.elements.rating.value) || null,
      comment: form.elements.comment.value.trim(),
      visitedOn: form.elements.visitedOn.value || null,
    };
    if (!body.rating) return showError(box, 'error.INVALID_RATING');
    if (!body.comment) return showError(box, 'error.COMMENT_REQUIRED');
    if (!form.elements.visitedOn.validity.valid) return showError(box, 'error.INVALID_VISIT_DATE');
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    const res = await api(review ? 'PATCH' : 'POST', `${section.path}/reviews${review ? `/${review.id}` : ''}`, body);
    button.disabled = false;
    if (res.status === 401) {
      dialog.close();
      return onUnauthorized();
    }
    if (!res.ok) return showError(box, errorKey(res.code));
    dialog.close();
    return section.reload();
  });

  // ---- Suppression -----------------------------------------------------------------------

  function openDelete(section, review) {
    deleting = { section, review };
    $('review-delete-text').textContent = review.mine
      ? t('reviews.delete.mine')
      : t('reviews.delete.other', { login: review.author.login ?? t('admin.deletedUser') });
    showError(errorBox(deleteDialog), null);
    deleteDialog.showModal();
  }

  deleteDialog.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!deleting) return deleteDialog.close();
    const { section, review } = deleting;
    const button = deleteDialog.querySelector('button[type="submit"]');
    button.disabled = true;
    const res = await api('DELETE', `${section.path}/reviews/${review.id}`);
    button.disabled = false;
    if (res.status === 401) {
      deleteDialog.close();
      return onUnauthorized();
    }
    // Déjà supprimé ailleurs : le résultat est le même.
    if (!res.ok && res.status !== 404) return showError(errorBox(deleteDialog), errorKey(res.code));
    deleteDialog.close();
    return section.reload();
  });

  for (const d of [dialog, deleteDialog]) d.querySelector('[data-action="cancel"]').addEventListener('click', () => d.close());
  dialog.addEventListener('close', () => {
    editing = null;
  });
  deleteDialog.addEventListener('close', () => {
    deleting = null;
  });

  // ---- Section d'une fiche ---------------------------------------------------------------

  // root : élément vide, caché tant que le contenu n'a pas d'avis possibles. onSummary(summary | null) :
  // note moyenne connue ou changée.
  function createSection(root, { onSummary } = {}) {
    let target = null; // { kind, id }
    let data = null; // réponse de l'API, pages suivantes ajoutées
    let request = 0;

    const day = (value) => new Date(value).toLocaleDateString(getLanguage(), { day: '2-digit', month: '2-digit', year: 'numeric' });
    // Jour de passage : sans fuseau horaire, il ne doit pas changer de date à l'affichage.
    const visitDay = (value) => new Date(`${value}T00:00:00Z`).toLocaleDateString(getLanguage(), { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });

    function iconButton(icon, key, onClick, className = 'icon-button') {
      const button = el('button', className);
      button.type = 'button';
      button.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">${ICONS[icon]}</svg>`;
      button.title = t(key);
      button.setAttribute('aria-label', button.title);
      button.addEventListener('click', onClick);
      return button;
    }

    function reviewItem(review) {
      const li = el('li', 'review');
      li.classList.toggle('review--mine', review.mine);
      const head = el('div', 'review__head');
      const stars = el('span', 'review__stars');
      stars.innerHTML = [1, 2, 3, 4, 5].map((n) => starIcon(n <= review.rating, 15)).join('');
      stars.setAttribute('role', 'img');
      stars.setAttribute('aria-label', t('reviews.stars', { count: review.rating }));
      const author = el('span', 'review__author');
      if (review.mine) author.textContent = t('reviews.mine');
      else author.append(review.author.login ? loginLink(review.author.login, { t, onOpenProfile }) : t('admin.deletedUser'));
      head.append(stars, author);
      if (review.mine) head.append(iconButton('edit', 'reviews.edit', () => openForm(section, review)));
      if (review.canDelete) head.append(iconButton('trash', 'reviews.delete', () => openDelete(section, review)));
      const dates = [day(review.updatedAt)];
      if (review.visitedOn) dates.push(t('reviews.visited', { date: visitDay(review.visitedOn) }));
      li.append(head, el('p', 'review__text', review.comment), el('p', 'review__dates', dates.join(' · ')));
      return li;
    }

    function render() {
      root.hidden = !data;
      root.replaceChildren();
      if (!data) return;
      const head = el('div', 'reviews__head');
      head.append(el('h3', 'reviews__title', t('reviews.title')));
      const badge = ratingBadge(data.summary, { t, getLanguage });
      if (badge) head.append(badge);
      if (data.canReview) head.append(iconButton('add', 'reviews.add', () => requireAccount() && openForm(section, null), 'button button--secondary button--small button--icon reviews__add'));
      root.append(head);
      if (!data.summary.count) {
        root.append(el('p', 'hint', t('reviews.empty')));
        return;
      }
      // Fraîcheur de l'information sur un bivouac (B-31).
      if (target.kind === 'bivouac') root.append(el('p', 'hint', t('reviews.last', { date: day(data.summary.lastAt) })));
      const list = el('ul', 'reviews__list');
      list.append(...[data.mine, ...data.reviews].filter(Boolean).map(reviewItem));
      root.append(list);
      if (data.more) root.append(iconButton('more', 'reviews.more', () => load(data.page + 1), 'button button--secondary button--small button--icon admin-more'));
    }

    async function load(page = 1) {
      const current = ++request;
      const res = await api('GET', `${section.path}/reviews?page=${page}`);
      if (current !== request) return undefined; // autre fiche, ou chargement plus récent
      if (res.status === 401) return onUnauthorized();
      if (!res.ok) return onMessage(errorKey(res.code), 'error');
      const known = new Set(page > 1 ? data.reviews.map((r) => r.id) : []);
      const reviews = [...(page > 1 ? data.reviews : []), ...res.data.reviews.filter((r) => !known.has(r.id))];
      data = { ...res.data, reviews };
      onSummary?.(data.summary);
      render();
      return undefined;
    }

    const section = {
      get path() {
        return `/${PATHS[target.kind]}/${encodeURIComponent(target.id)}`;
      },
      // Avis d'un contenu ; le même contenu garde les siens affichés pendant qu'ils se rechargent.
      show(kind, id) {
        if (target?.kind !== kind || target.id !== id) section.clear();
        target = { kind, id };
        load();
      },
      reload() {
        if (target) load();
      },
      clear() {
        request += 1;
        // Un dialogue ouvert sur ces avis n'a plus d'objet (fiche quittée, déconnexion).
        if (editing?.section === section) dialog.close();
        if (deleting?.section === section) deleteDialog.close();
        target = null;
        data = null;
        onSummary?.(null);
        render();
      },
      relocalize() {
        if (data) onSummary?.(data.summary);
        render();
      },
    };
    return section;
  }

  return { createSection };
}
