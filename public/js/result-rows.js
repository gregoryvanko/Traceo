// Lignes de résultat du contenu public, communes à la page « Rechercher » (search.js) et au profil public
// (user-profile.js) : une randonnée, ou un bivouac / POI, sous la forme courte renvoyée par l'API.

import { placeIcon } from './places.js';
import { ratingBadge } from './reviews.js';

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Chaque fonction renvoie un <li> dont le bouton appelle onOpen().
export function resultRows({ t, getLanguage }) {
  const number = (value, digits = 0) => value.toLocaleString(getLanguage(), { maximumFractionDigits: digits });

  function addRating(meta, item) {
    const badge = ratingBadge(item.reviews, { t, getLanguage });
    if (badge) meta.append(' · ', badge);
  }

  function row(open, onOpen) {
    const li = el('li', 'admin-row');
    open.type = 'button';
    open.title = t('records.places.open');
    open.addEventListener('click', onOpen);
    li.append(open);
    return li;
  }

  return {
    // withAuthor : faux sur un profil, dont l'auteur est toujours le même.
    hike(hike, onOpen, { withAuthor = true } = {}) {
      const open = el('button', 'admin-row__body admin-row__open');
      open.append(el('span', 'admin-row__title', hike.title));
      let author = t('hikes.byDeleted');
      if (hike.mine) author = t('find.mine');
      else if (hike.author.login) author = t('hikes.by', { login: hike.author.login });
      const meta = el('span', 'admin-row__meta', [
        ...(withAuthor ? [author] : []),
        t(hike.stageCount > 1 ? 'find.stages' : 'find.stage', { count: hike.stageCount }),
        t('hikes.km', { value: number(hike.distance / 1000, 1) }),
        `↑ ${t('hikes.meters', { value: number(Math.round(hike.ascent)) })}`,
      ].join(' · '));
      addRating(meta, hike);
      open.append(meta);
      return row(open, onOpen);
    },

    place(place, onOpen) {
      const open = el('button', 'admin-row__body admin-row__open admin-row__open--place');
      const icon = el('span', `place-card__icon place-marker--${place.kind}`);
      icon.innerHTML = placeIcon(place, 18);
      const text = el('span', 'place-card__body');
      text.append(el('span', 'admin-row__title', place.name));
      const meta = [t(`places.kind.${place.kind}`)];
      if (place.elevation !== null) meta.push(t('hikes.meters', { value: number(place.elevation) }));
      const line = el('span', 'admin-row__meta', meta.join(' · '));
      if (place.kind === 'bivouac') addRating(line, place);
      text.append(line);
      open.append(icon, text);
      return row(open, onOpen);
    },
  };
}
