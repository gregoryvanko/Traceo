// Recherche de lieux (A-02, A-05) : la recherche part à la validation du formulaire, sans
// suggestions pendant la frappe. L'API Traceo appelle OpenRouteService (clé côté serveur).
// Un seul résultat : la carte s'y rend directement ; plusieurs : liste à choisir.
// Le message (erreur, « aucun lieu ») s'efface quand on modifie le champ, quand on touche ou
// déplace la carte (dismissMessage, appelé par main.js) ou avec son bouton × (décision de
// Gregory, 14/12/2026). « Recherche… » n'a pas de × et ne s'efface pas avant la réponse.
// Vider le champ (effacement, × du champ, Échap, réinitialisation) retire aussi le repère
// du lieu trouvé (onEmpty, demande de Gregory, 14/12/2026).

import { api } from './api.js';

// form : formulaire de recherche (champ « traceo-place », nom propre à Traceo pour que le
// navigateur ne propose pas l'historique d'un champ « q » d'autres sites). list : liste des résultats.
// message : zone du message, avec un <span> pour le texte et un bouton × de fermeture.
// getFocus() : { lat, lon } (centre de la carte) ou null, pour favoriser les lieux proches.
// onPlace(place) : lieu choisi. onEmpty() : champ vidé. onUnauthorized() : session expirée. t, getLanguage : i18n.
export function setupPlaceSearch({ form, list, message, getFocus, onPlace, onEmpty, onUnauthorized, t, getLanguage }) {
  const input = form.elements['traceo-place'];
  let messageKey = null;
  let places = [];

  const messageText = message.querySelector('span');
  const closeButton = message.querySelector('button');
  const SEARCHING = 'search.searching';

  function setMessage(key, kind = 'info') {
    messageKey = key;
    message.hidden = !key;
    message.className = `search-message search-message--${kind}`;
    messageText.textContent = key ? t(key) : '';
    closeButton.hidden = key === SEARCHING;
  }

  // Efface le message, sauf « Recherche… » : la réponse attendue le remplacera.
  function dismissMessage() {
    if (messageKey && messageKey !== SEARCHING) setMessage(null);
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

  // Champ vide : plus de résultats, plus de message, plus de repère sur la carte.
  function emptied() {
    clear();
    onEmpty?.();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const q = input.value.trim();
    if (!q) return emptied();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    clear();
    setMessage(SEARCHING);
    try {
      const params = new URLSearchParams({ q, lang: getLanguage() });
      const focus = getFocus?.();
      if (focus) {
        params.set('lat', focus.lat.toFixed(4));
        params.set('lon', focus.lon.toFixed(4));
      }
      const res = await api('GET', `/geocode?${params}`);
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

  // Modifier le champ efface le message ; le vider efface aussi les résultats.
  input.addEventListener('input', () => {
    if (!input.value) emptied();
    else dismissMessage();
  });
  closeButton.addEventListener('click', () => {
    dismissMessage();
    input.focus();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    // Échap vide aussi le champ de type « search » dans la plupart des navigateurs.
    if (input.value) clear();
    else emptied();
  });

  return {
    relocalize() {
      if (messageKey) messageText.textContent = t(messageKey);
    },
    dismissMessage,
    reset() {
      form.reset();
      emptied();
    },
  };
}
