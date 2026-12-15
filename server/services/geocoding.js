// Géocodage (A-02) : recherche de lieux par nom via OpenRouteService Geocoding.
// Appelé uniquement par le backend : la clé ORS_API_KEY n'est jamais envoyée au navigateur.
// Réponse d'ORS : GeoJSON (moteur Pelias), un « feature » par lieu trouvé.

// Adresse HeiGIT : api.openrouteservice.org (ancienne adresse, /geocode/search) est fermée depuis
// début novembre 2026 (https://ask.openrouteservice.org/t/7912) ; même moteur Pelias, mêmes
// paramètres, clé toujours dans l'en-tête Authorization (client officiel openrouteservice-py).
// Point d'accès choisi par GEOCODING_ENDPOINT (.env) : « search » (défaut) ou « autocomplete ».
// « search » passe le texte dans un analyseur d'adresses qui peut le découper à tort (« Ballon
// d'Alsace » → « Ballon » + région « d'Alsace », d'où Ballon dans la Sarthe) ; « autocomplete » ne le
// découpe pas. Même réponse GeoJSON, mêmes paramètres text, size, lang et focus.point.
// Appelé une seule fois, à l'envoi du formulaire : pas d'autocomplétion dans l'interface.
export const ORS_GEOCODE_BASE_URL = 'https://api.heigit.org/pelias/v1';
export const GEOCODING_ENDPOINTS = Object.freeze(['search', 'autocomplete']);
export const MAX_RESULTS = 5;
const TIMEOUT_MS = 8000;
const SUPPORTED_LANGS = ['fr', 'en'];

// Erreur du service externe. reason : 'quota' (quota ORS atteint) ou 'unavailable' (le reste :
// réseau, délai dépassé, clé refusée, erreur ORS, réponse illisible).
export class GeocodingError extends Error {
  constructor(reason, detail) {
    super(`Géocodage ${reason === 'quota' ? 'quota atteint' : 'indisponible'}${detail ? ` (${detail})` : ''}`);
    this.name = 'GeocodingError';
    this.reason = reason;
  }
}

function toPlace(feature) {
  const [lon, lat] = feature?.geometry?.coordinates ?? [];
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const props = feature.properties ?? {};
  const place = { label: String(props.label ?? props.name ?? ''), lat, lon, layer: props.layer ?? null };
  // bbox : [ouest, sud, est, nord], présent pour les lieux étendus (ville, région…).
  if (Array.isArray(feature.bbox) && feature.bbox.length === 4 && feature.bbox.every(Number.isFinite)) {
    place.bbox = feature.bbox;
  }
  return place;
}

// fetchImpl : remplaçable dans les tests (ORS simulé).
export function createGeocoder({ apiKey, fetchImpl = fetch, endpoint = 'search', baseUrl = ORS_GEOCODE_BASE_URL }) {
  if (!GEOCODING_ENDPOINTS.includes(endpoint)) throw new Error(`Point d'accès de géocodage inconnu : ${endpoint}`);
  const url = `${baseUrl}/${endpoint}`;
  return {
    // focus : { lat, lon } facultatif ; ORS classe d'abord les lieux proches de ce point, sans
    // exclure les autres (décision de Gregory, 14/12/2026 : le front envoie le centre de la carte).
    async search(text, { lang, focus } = {}) {
      const params = new URLSearchParams({ text, size: String(MAX_RESULTS) });
      if (SUPPORTED_LANGS.includes(lang)) params.set('lang', lang);
      if (focus) {
        params.set('focus.point.lat', String(focus.lat));
        params.set('focus.point.lon', String(focus.lon));
      }

      let response;
      try {
        // La clé passe dans l'en-tête Authorization (accepté par ORS) plutôt que dans l'URL.
        response = await fetchImpl(`${url}?${params}`, {
          headers: { Authorization: apiKey, Accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (err) {
        throw new GeocodingError('unavailable', err?.name === 'TimeoutError' ? 'délai dépassé' : 'réseau');
      }
      if (response.status === 429) throw new GeocodingError('quota', 'HTTP 429');
      if (!response.ok) throw new GeocodingError('unavailable', `HTTP ${response.status}`);

      let body;
      try {
        body = await response.json();
      } catch {
        throw new GeocodingError('unavailable', 'réponse illisible');
      }
      if (!Array.isArray(body?.features)) throw new GeocodingError('unavailable', 'réponse inattendue');
      return body.features.map(toPlace).filter(Boolean).slice(0, MAX_RESULTS);
    },
  };
}
