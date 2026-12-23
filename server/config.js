// Chargement et validation de la configuration.
// Toute la configuration vient de l'environnement (fichier .env ou variables du container).
// Les messages d'erreur citent uniquement le NOM des variables, jamais leur valeur.

import { existsSync } from 'node:fs';

// Description de chaque variable attendue.
// required : le serveur refuse de démarrer si elle manque.
// Les variables optionnelles du lot 0 deviennent obligatoires dans le lot qui les utilise
// (ORS_API_KEY depuis le lot 3, BROUTER_URL depuis le lot 5). SMTP_HOST et MAIL_FROM le sont depuis le lot 2
// (SMTP_USER et SMTP_PASSWORD restent facultatifs : un relais local n'en demande pas).
const SCHEMA = {
  PORT: { type: 'port', default: 3000 },
  APP_URL: { type: 'url', required: true },
  MONGODB_URI: { type: 'mongodbUri', required: true, secret: true },
  // Même forme qu'un pseudo (3 à 30 lettres, chiffres, _ ou -) : il est réservé à l'inscription.
  ADMIN_LOGIN: { type: 'login', required: true },
  ADMIN_PASSWORD: { type: 'string', required: true, minLength: 8, secret: true },
  ORS_API_KEY: { type: 'string', required: true, secret: true },
  // Point d'accès Pelias de HeiGIT pour la recherche de lieux : « search » découpe le texte en nom +
  // lieu administratif (« Ballon d'Alsace » → « Ballon » en « Alsace »), « autocomplete » ne le découpe
  // pas. Réglage de test (demande de Gregory, 15/12/2026).
  GEOCODING_ENDPOINT: { type: 'enum', values: Object.freeze(['search', 'autocomplete']), default: 'search' },
  BROUTER_URL: { type: 'url', required: true },
  // Source des tuiles du fond vectoriel (lot C1-2) : description TileJSON, schéma OpenMapTiles, lue
  // directement par le navigateur. Facultative : OpenFreeMap (décision de Gregory, 23/12/2026).
  VECTOR_TILES_URL: { type: 'url', default: 'https://tiles.openfreemap.org/planet' },
  TOKEN_TTL_DAYS: { type: 'integer', min: 1, default: 30 },
  LOG_RETENTION_DAYS: { type: 'integer', min: 1, default: 90 },
  MAX_PHOTOS: { type: 'integer', min: 1, default: 3 },
  SMTP_HOST: { type: 'string', required: true },
  SMTP_PORT: { type: 'port', default: 587 },
  SMTP_USER: { type: 'string' },
  SMTP_PASSWORD: { type: 'string', secret: true },
  MAIL_FROM: { type: 'string', required: true },
  // Adresse de contact de l'éditeur, affichée dans les CGU et la politique de confidentialité
  // (lot 13). Pas dans le code : le dépôt et l'image Docker sont publics. Facultative : à défaut,
  // l'adresse de MAIL_FROM (décision de Gregory, 17/12/2026).
  CONTACT_EMAIL: { type: 'email' },
  // Proxys inverses dont Express croit l'en-tête X-Forwarded-For (adresse IP réelle du client).
  // Par défaut : réseaux privés et local (proxy dans le même hôte ou réseau Docker).
  TRUST_PROXY: { type: 'trustProxy', default: Object.freeze(['loopback', 'linklocal', 'uniquelocal']) },
};

export class ConfigError extends Error {
  constructor(problems) {
    super(`Configuration invalide : ${problems.join(' ; ')}.`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

// Charge le fichier .env s'il existe. Les variables déjà définies dans
// l'environnement (par exemple celles du container Docker) ne sont pas écrasées.
export function loadEnvFile(path = '.env') {
  if (existsSync(path)) {
    process.loadEnvFile(path);
  }
}

function parseValue(name, raw, rule) {
  switch (rule.type) {
    case 'string': {
      if (rule.minLength && raw.length < rule.minLength) {
        return { error: `${name} doit contenir au moins ${rule.minLength} caractères` };
      }
      if (rule.maxLength && raw.length > rule.maxLength) {
        return { error: `${name} doit contenir au plus ${rule.maxLength} caractères` };
      }
      return { value: raw };
    }
    case 'enum': {
      if (!rule.values.includes(raw)) {
        return { error: `${name} doit valoir ${rule.values.join(' ou ')}` };
      }
      return { value: raw };
    }
    case 'email': {
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(raw)) {
        return { error: `${name} doit être une adresse e-mail (nom@domaine)` };
      }
      return { value: raw };
    }
    case 'login': {
      if (!/^[A-Za-z0-9_-]{3,30}$/.test(raw)) {
        return { error: `${name} doit contenir 3 à 30 caractères : lettres, chiffres, _ ou -` };
      }
      return { value: raw };
    }
    case 'integer':
    case 'port': {
      if (!/^\d+$/.test(raw)) {
        return { error: `${name} doit être un nombre entier` };
      }
      const n = Number(raw);
      const min = rule.type === 'port' ? 1 : rule.min ?? 0;
      const max = rule.type === 'port' ? 65535 : Number.MAX_SAFE_INTEGER;
      if (n < min || n > max) {
        return { error: `${name} doit être compris entre ${min} et ${max}` };
      }
      return { value: n };
    }
    case 'url': {
      let url;
      try {
        url = new URL(raw);
      } catch {
        return { error: `${name} doit être une adresse valide (http:// ou https://)` };
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return { error: `${name} doit commencer par http:// ou https://` };
      }
      // Pas de « / » final, pour construire les liens simplement.
      return { value: raw.replace(/\/+$/, '') };
    }
    case 'trustProxy': {
      // Valeurs acceptées par le réglage « trust proxy » d'Express.
      if (raw === 'true') return { value: true };
      if (raw === 'false') return { value: false };
      if (/^\d+$/.test(raw)) return { value: Number(raw) };
      const entries = raw.split(',').map((e) => e.trim()).filter(Boolean);
      const valid = entries.every(
        (e) => ['loopback', 'linklocal', 'uniquelocal'].includes(e) || /^[0-9a-fA-F:.]+(\/\d{1,3})?$/.test(e),
      );
      if (entries.length === 0 || !valid) {
        return { error: `${name} doit valoir true, false, un nombre de proxys, ou une liste d'adresses (IP, sous-réseau, loopback, linklocal, uniquelocal)` };
      }
      return { value: Object.freeze(entries) };
    }
    case 'mongodbUri': {
      if (!/^mongodb(\+srv)?:\/\/.+/.test(raw)) {
        return { error: `${name} doit commencer par mongodb:// ou mongodb+srv://` };
      }
      return { value: raw };
    }
    default:
      throw new Error(`Type inconnu pour ${name}`);
  }
}

// Adresse seule d'un expéditeur « Nom <adresse> » ou « adresse » ; null si elle n'en contient pas.
function emailOf(from) {
  const match = /<([^<>\s]+@[^<>\s]+\.[^<>\s]+)>/.exec(from ?? '') ?? /^([^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)$/.exec(from ?? '');
  return match ? match[1] : null;
}

// Valide un objet d'environnement et renvoie la configuration typée.
// Lève une ConfigError listant tous les problèmes d'un coup.
export function buildConfig(env = process.env) {
  const problems = [];
  const values = {};

  for (const [name, rule] of Object.entries(SCHEMA)) {
    const raw = env[name]?.trim();
    if (raw === undefined || raw === '') {
      if (rule.required) {
        problems.push(`${name} est obligatoire`);
      } else {
        values[name] = rule.default ?? null;
      }
      continue;
    }
    const { value, error } = parseValue(name, raw, rule);
    if (error) problems.push(error);
    else values[name] = value;
  }

  if (problems.length > 0) {
    throw new ConfigError(problems);
  }

  return Object.freeze({
    port: values.PORT,
    appUrl: values.APP_URL,
    mongodbUri: values.MONGODB_URI,
    admin: Object.freeze({ login: values.ADMIN_LOGIN, password: values.ADMIN_PASSWORD }),
    orsApiKey: values.ORS_API_KEY,
    geocodingEndpoint: values.GEOCODING_ENDPOINT,
    brouterUrl: values.BROUTER_URL,
    vectorTilesUrl: values.VECTOR_TILES_URL,
    tokenTtlDays: values.TOKEN_TTL_DAYS,
    logRetentionDays: values.LOG_RETENTION_DAYS,
    maxPhotos: values.MAX_PHOTOS,
    contactEmail: values.CONTACT_EMAIL ?? emailOf(values.MAIL_FROM),
    trustProxy: values.TRUST_PROXY,
    smtp: Object.freeze({
      host: values.SMTP_HOST,
      port: values.SMTP_PORT,
      user: values.SMTP_USER,
      password: values.SMTP_PASSWORD,
      from: values.MAIL_FROM,
    }),
  });
}

// Noms des variables secrètes : leurs valeurs sont masquées dans les logs (voir server/logging/).
export const SECRET_VARIABLES = Object.freeze(
  Object.entries(SCHEMA)
    .filter(([, rule]) => rule.secret)
    .map(([name]) => name),
);
