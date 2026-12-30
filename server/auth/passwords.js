// Hachage des mots de passe (CLAUDE.md : stockés hachés, jamais en clair, jamais renvoyés par l'API).
// Algorithme : scrypt, intégré à Node (aucune dépendance native à compiler dans l'image Docker).
// Format stocké : scrypt$N$r$p$sel$empreinte (sel et empreinte en base64url), pour pouvoir
// changer les paramètres plus tard sans invalider les anciens mots de passe.

import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// Paramètres recommandés par l'OWASP pour scrypt : N = 2^15, r = 8, p = 3 (~32 Mo).
const PARAMS = Object.freeze({ N: 2 ** 15, r: 8, p: 3 });
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

function derive(password, salt, { N, r, p }) {
  return new Promise((resolve, reject) => {
    // maxmem : 128 * N * r octets nécessaires, plus une marge.
    scrypt(password, salt, KEY_LENGTH, { N, r, p, maxmem: 256 * N * r }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

export async function hashPassword(password) {
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(password, salt, PARAMS);
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const [algo, N, r, p, salt, key] = stored.split('$');
  if (algo !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64url');
  const actual = await derive(password, Buffer.from(salt, 'base64url'), { N: Number(N), r: Number(r), p: Number(p) });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Empreinte calculée avec d'anciens paramètres : à refaire à la prochaine connexion réussie.
export function needsRehash(stored) {
  return !String(stored).startsWith(`scrypt$${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$`);
}

// Empreinte factice : vérifiée quand l'identifiant n'existe pas, pour que la réponse prenne
// le même temps qu'avec un vrai compte (ne pas révéler l'existence d'un compte, LP-13).
let dummyHash;
export async function verifyAgainstDummy(password) {
  dummyHash ??= await hashPassword('mot-de-passe-factice');
  await verifyPassword(String(password ?? ''), dummyHash);
  return false;
}
