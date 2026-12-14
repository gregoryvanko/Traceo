// Recherche de lieux (A-02, A-05) : la recherche part à la validation du formulaire, sans
// suggestions pendant la frappe. L'API Traceo appelle OpenRouteService (clé côté serveur).
// Un seul résultat : la carte s'y rend directement ; plusieurs : liste à choisir.

import { api } from './api.js';

// form : formulaire de recherche (champ « q »). list : liste des résultats. message : zone de texte.
// onPlace(place) : lieu choisi. onUnauthorized() : session expirée. t, getLanguage : i18n.
export function setupPlaceSearch({ form, list, message, onPlace, onUnauthorized, t, getLanguage }) {
  let messageKey = null;
  let places = [];

  function setMessage(key, kind = 'info') {
    messageKey = key;
    message.hidden = !key;
    message.className = `search-message search-message--${kind}`;
    message.textContent = key ? t(key) : '';
  }

  function renderPlaces() {
    list.replaceChildren();
    list.hidden = places.length === 0;
    for (const place of places) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-result';
      button.textContent = place.label;
      button.addEventListener('click', () => choose(place));
      item.append(button);
      list.append(item);
    }
  }

  function choose(place) {
    places = [];
    renderPlaces();
    onPlace(place);
  }

  function clear() {
    places = [];
    renderPlaces();
    setMessage(null);
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const q = form.q.value.trim();
    if (!q) return clear();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    clear();
    setMessage('search.searching');
    try {
      const res = await api('GET', `/geocode?q=${encodeURIComponent(q)}&lang=${getLanguage()}`);
      if (res.status === 401) {
        setMessage(null);
        return onUnauthorized();
      }
      if (!res.ok) {
        const known = ['GEOCODING_QUOTA', 'GEOCODING_UNAVAILABLE', 'NETWORK'];
        return setMessage(known.includes(res.code) ? `error.${res.code}` : 'error.UNKNOWN', 'error');
      }
      places = res.data.places;
      if (places.length === 0) return setMessage('search.noResult');
      setMessage(null);
      if (places.length === 1) return choose(places[0]);
      renderPlaces();
    } finally {
      button.disabled = false;
    }
  });

  // Effacer le champ efface aussi les résultats.
  form.q.addEventListener('input', () => {
    if (!form.q.value) clear();
  });
  form.q.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') clear();
  });

  return {
    relocalize() {
      if (messageKey) message.textContent = t(messageKey);
    },
    reset() {
      form.reset();
      clear();
    },
  };
}
