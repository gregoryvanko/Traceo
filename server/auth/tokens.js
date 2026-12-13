// Jetons opaques : jeton de connexion, lien de vérification d'e-mail, lien de réinitialisation.
// Seule l'empreinte SHA-256 est stockée en base (CLAUDE.md : jetons stockés hachés).
// SHA-256 sans sel suffit ici : le jeton est aléatoire (256 bits), il ne se devine pas.

import { createHash, randomBytes } from 'node:crypto';

export function generateToken() {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

// Jeton lu dans l'en-tête « Authorization: Bearer <jeton> », ou null.
export function bearerToken(req) {
  const header = req.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/.exec(header.trim());
  return match ? match[1] : null;
}
