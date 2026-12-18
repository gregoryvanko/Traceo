// Routage sur sentiers (A-12) : appel au serveur BRouter auto-hébergé (BROUTER_URL), uniquement par
// le backend. Profil officiel « hiking-mountain » ; ses paramètres (ADM-13) sont passés à chaque
// requête sous la forme profile:<nom>=<valeur>, ce que BRouter accepte sans modifier le profil.
//
// Réponses de BRouter (brouter-server, RouteServer.java, v1.7.8 et branche master, identiques) :
//   - 200 + GeoJSON : trace trouvée, coordonnées [lon, lat, altitude] ;
//   - 400 + texte : le calcul a échoué (« no track found », « target island detected »,
//     « position not mapped in existing datafile » hors des données…) → aucun chemin (A-21) ;
//   - autre statut, délai dépassé, réseau : BRouter ne répond pas (T-09).

export const BROUTER_PROFILE = 'hiking-mountain';
// Au-delà, BRouter est considéré comme muet : ligne droite (T-09) (décision de Gregory, 14/12/2026).
const TIMEOUT_MS = 10000;

// reason : 'not_found' (aucun chemin, A-21) ou 'unavailable' (BRouter ne répond pas, T-09).
export class RoutingError extends Error {
  constructor(reason, detail) {
    super(`Routage ${reason === 'not_found' ? 'sans chemin' : 'indisponible'}${detail ? ` (${detail})` : ''}`);
    this.name = 'RoutingError';
    this.reason = reason;
  }
}

const formatParam = (value) => (typeof value === 'boolean' ? (value ? '1' : '0') : String(value));

// Arrondi des coordonnées renvoyées : 6 décimales (≈ 10 cm), altitude au décimètre.
const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;

// fetchImpl : remplaçable dans les tests (BRouter simulé).
export function createRouter({ url, fetchImpl = fetch }) {
  return {
    // from, to : { lat, lon } ; settings : paramètres du profil (models/routing-settings.js).
    // Renvoie [[lon, lat, altitude?], …], du départ à l'arrivée.
    async route(from, to, settings = {}) {
      const params = new URLSearchParams({
        lonlats: `${from.lon},${from.lat}|${to.lon},${to.lat}`,
        profile: BROUTER_PROFILE,
        alternativeidx: '0',
        format: 'geojson',
      });
      for (const [name, value] of Object.entries(settings)) params.set(`profile:${name}`, formatParam(value));

      let response;
      try {
        response = await fetchImpl(`${url}/brouter?${params}`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (err) {
        throw new RoutingError('unavailable', err?.name === 'TimeoutError' ? 'délai dépassé' : 'réseau');
      }
      if (response.status === 400) {
        // Message de BRouter : court, sans donnée personnelle ; gardé pour le journal d'erreurs.
        const text = (await response.text().catch(() => '')).trim().slice(0, 200);
        throw new RoutingError('not_found', text || 'HTTP 400');
      }
      if (!response.ok) throw new RoutingError('unavailable', `HTTP ${response.status}`);

      let body;
      try {
        body = await response.json();
      } catch {
        throw new RoutingError('unavailable', 'réponse illisible');
      }
      const coords = body?.features?.[0]?.geometry?.coordinates;
      // Un seul point : les deux points sont accrochés au même endroit du sentier (points très
      // proches, constaté avec un vrai BRouter le 18/12/2026) ; c'est un trajet de 0 m, pas une panne.
      if (!Array.isArray(coords) || coords.length < 1) throw new RoutingError('unavailable', 'réponse inattendue');
      const out = [];
      for (const c of coords) {
        if (!Array.isArray(c) || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) {
          throw new RoutingError('unavailable', 'réponse inattendue');
        }
        const point = [round(c[0], 6), round(c[1], 6)];
        if (Number.isFinite(c[2])) point.push(round(c[2], 1));
        out.push(point);
      }
      if (out.length === 1) out.push([...out[0]]);
      return out;
    },

    // Altitude d'un bivouac ou d'un POI (A-51, décision de Gregory, 15/12/2026 : BRouter pour tout
    // bivouac, isolé compris). BRouter ne donne pas d'altitude pour un point seul : on lui demande
    // un très court trajet qui part du point, et on lit l'altitude de son premier point, c'est-à-dire
    // du point de sentier le plus proche où BRouter accroche le départ. Renvoie un nombre, ou null
    // si BRouter n'en donne pas. Lève RoutingError comme route().
    async elevation(point, settings = {}) {
      const to = { lat: Math.min(90, point.lat + ELEVATION_OFFSET), lon: point.lon };
      const coords = await this.route(point, to, settings);
      const altitude = coords[0]?.[2];
      return Number.isFinite(altitude) ? altitude : null;
    },
  };
}

// Écart du point d'arrivée du trajet demandé pour l'altitude : environ 20 m vers le nord, assez pour
// que BRouter calcule un trajet, assez peu pour rester sur le même sentier.
const ELEVATION_OFFSET = 0.0002;
