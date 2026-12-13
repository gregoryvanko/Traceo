// Règles du compte (T-15, T-16, validées par Gregory le 12/12/2026).

export const LOGIN_PATTERN = /^[A-Za-z0-9_-]{3,30}$/;
export const PASSWORD_MIN_LENGTH = 8;
// Au-delà, le hachage coûterait cher pour rien (protection contre les mots de passe géants).
export const PASSWORD_MAX_LENGTH = 200;
export const EMAIL_MAX_LENGTH = 254;
// Forme simple : quelque chose@domaine.extension. La vraie vérification est le lien envoyé.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Blocage après des échecs de connexion.
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

// Durée de validité des liens envoyés par e-mail.
export const RESET_LINK_HOURS = 1; // T-16
export const VERIFY_LINK_HOURS = 24; // hypothèse (non précisé dans les specs)
// Délai minimal entre deux e-mails du même type pour un même compte (anti-spam).
export const EMAIL_RESEND_SECONDS = 60;

export const SUPPORTED_EMAIL_LANGUAGES = ['fr', 'en'];

export function isValidLogin(login) {
  return typeof login === 'string' && LOGIN_PATTERN.test(login);
}

export function isValidPassword(password) {
  return typeof password === 'string' && password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH;
}

export function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim() : '';
}

export function isValidEmail(email) {
  return typeof email === 'string' && email.length <= EMAIL_MAX_LENGTH && EMAIL_PATTERN.test(email);
}

export function emailLanguage(lang) {
  return SUPPORTED_EMAIL_LANGUAGES.includes(lang) ? lang : 'fr';
}
