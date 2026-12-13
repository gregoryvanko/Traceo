// Masquage des données sensibles avant journalisation.
// Règle de CLAUDE.md : on ne journalise jamais les mots de passe, les jetons ni le contenu du .env,
// y compris dans les requêtes enregistrées.

export const MASK = '***';

// Noms de champs (corps JSON) ou de paramètres (query string) dont la valeur est toujours masquée.
// « pass » seul n'est pas retenu : il masquerait aussi « passage » (points de passage).
const SENSITIVE_KEY = /(password|passwd|pwd|token|secret|authorization|cookie|api[-_]?key|mongodb[-_]?uri)/i;

export function isSensitiveKey(key) {
  return SENSITIVE_KEY.test(String(key));
}

// Remplace dans un texte toutes les occurrences des valeurs secrètes connues
// (valeurs des variables secrètes du .env : MONGODB_URI, ADMIN_PASSWORD, clés…).
export function maskSecretValues(text, secretValues = []) {
  if (typeof text !== 'string' || text === '') return text;
  let out = text;
  for (const secret of secretValues) {
    // Une valeur trop courte masquerait n'importe quoi : on l'ignore.
    if (typeof secret === 'string' && secret.length >= 4) {
      out = out.split(secret).join(MASK);
    }
  }
  // Identifiants intégrés à une URI (mongodb://utilisateur:motdepasse@hote) : toujours masqués.
  return out.replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, `$1${MASK}:${MASK}@`);
}

// Copie profonde d'une valeur JSON avec les champs sensibles masqués.
export function maskObject(value, secretValues = [], depth = 0) {
  if (depth > 20) return MASK;
  if (Array.isArray(value)) return value.map((v) => maskObject(v, secretValues, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, v] of Object.entries(value)) {
      out[key] = isSensitiveKey(key) ? MASK : maskObject(v, secretValues, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string') return maskSecretValues(value, secretValues);
  return value;
}

// URL avec les paramètres sensibles de la query string masqués.
export function maskUrl(url, secretValues = []) {
  const q = url.indexOf('?');
  if (q === -1) return maskSecretValues(url, secretValues);
  const path = url.slice(0, q);
  const params = url
    .slice(q + 1)
    .split('&')
    .map((pair) => {
      const eq = pair.indexOf('=');
      if (eq === -1) return pair;
      let key = pair.slice(0, eq);
      try {
        key = decodeURIComponent(key);
      } catch {
        // clé mal encodée : on teste la forme brute
      }
      return isSensitiveKey(key) ? `${pair.slice(0, eq)}=${MASK}` : pair;
    })
    .join('&');
  return maskSecretValues(`${path}?${params}`, secretValues);
}
