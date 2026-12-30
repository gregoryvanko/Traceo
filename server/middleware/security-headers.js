// En-têtes de sécurité, posés sur toutes les réponses (audit de sécurité, 30/12/2026).
// La politique de contenu (CSP) n'autorise que les scripts de Traceo : un script glissé dans un contenu ne
// s'exécute pas. Toute nouvelle source (fond de carte, tuiles) s'ajoute ici.
// Pas de « Referrer-Policy: no-referrer » : OpenFreeMap identifie l'application par le Referer.

const originOf = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

// vectorTilesUrl : VECTOR_TILES_URL ; appUrl : APP_URL (HSTS seulement si l'application est en HTTPS).
export function securityHeaders({ vectorTilesUrl, appUrl } = {}) {
  const tiles = [...new Set(['https://tiles.openfreemap.org', originOf(vectorTilesUrl)])].filter(Boolean);
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'", // Leaflet et Chart.js posent des styles
    `img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.opentopomap.org https://server.arcgisonline.com ${tiles.join(' ')}`,
    `connect-src 'self' ${tiles.join(' ')}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  const headers = {
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'geolocation=(self), camera=(), microphone=()',
    ...(appUrl?.startsWith('https://') ? { 'Strict-Transport-Security': 'max-age=15552000' } : {}),
  };
  return (req, res, next) => {
    res.set(headers);
    next();
  };
}
