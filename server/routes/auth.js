// API d'authentification : /api/auth/…
// Publiques : signup, login, verify-email, forgot-password, reset-password (voir PUBLIC_ROUTES).
// Authentifiées : logout, logout-others, change-password, me, resend-verification.
//
// Décisions de Gregory appliquées (13/12/2026) : connexion immédiate après l'inscription, sans
// attendre la vérification de l'e-mail ; la vérification sert au « mot de passe oublié ».
// Une même adresse peut servir à plusieurs comptes : le « mot de passe oublié » demande le pseudo.

import { Router } from 'express';
import { hashPassword, needsRehash, verifyPassword, verifyAgainstDummy } from '../auth/passwords.js';
import { generateToken, hashToken } from '../auth/tokens.js';
import {
  EMAIL_RESEND_SECONDS,
  LOCK_MINUTES,
  MAX_FAILED_LOGINS,
  RESET_LINK_HOURS,
  VERIFY_LINK_HOURS,
  emailLanguage,
  tokenDays,
  isValidEmail,
  isValidLogin,
  isValidPassword,
  normalizeEmail,
} from '../auth/rules.js';
import { CGU_VERSION } from '../legal.js';
import { ACTIVITIES } from '../logging/logger.js';
import { renderEmail } from '../mail/templates.js';
import { ApiError } from '../middleware/errors.js';
import { createCounter, LIMITS } from '../middleware/rate-limit.js';
import { AuthToken, EMAIL_TOKEN_PURPOSES, EmailToken } from '../models/auth-token.js';
import { User } from '../models/user.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const invalidCredentials = () =>
  // Message neutre : ne dit pas si c'est l'identifiant ou le mot de passe (LP-13).
  new ApiError(401, 'INVALID_CREDENTIALS', 'Identifiant ou mot de passe incorrect');
const invalidLink = () => new ApiError(400, 'INVALID_LINK', 'Lien invalide, expiré ou déjà utilisé');

// cguVersion : version des CGU acceptée à l'inscription (lot 13 : le front compare avec la version en
// vigueur pour informer d'un changement, CGU-04). helpSeen : aides du premier usage déjà ouvertes (T-17).
function userJSON(user) {
  return { ...user.toPublicJSON(), emailVerified: user.emailVerified, cguVersion: user.cgu?.version ?? null, helpSeen: [...(user.helpSeen ?? [])] };
}

function bodyOf(req) {
  return req.body && typeof req.body === 'object' ? req.body : {};
}

export function authRouter({ tokenTtlDays, appUrl, adminLogin, mailer, logger, mailLimit = LIMITS.mailPerAddress }) {
  const router = Router();
  const mailHit = createCounter(mailLimit);

  async function issueAuthToken(user) {
    const token = generateToken();
    const now = new Date();
    await AuthToken.create({
      tokenHash: hashToken(token),
      userId: user._id,
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + tokenDays(user.role, tokenTtlDays) * DAY_MS),
    });
    return token;
  }

  // Crée un lien à usage unique et envoie l'e-mail. L'envoi n'est pas attendu : la réponse ne doit
  // pas dépendre du serveur SMTP (ni révéler par sa durée qu'un compte existe). Échec → journal.
  // Renvoie false si un e-mail du même type vient déjà d'être envoyé (anti-spam).
  async function sendLink(user, purpose, lang, req) {
    const recent = await EmailToken.exists({
      userId: user._id,
      purpose,
      createdAt: { $gt: new Date(Date.now() - EMAIL_RESEND_SECONDS * 1000) },
    });
    if (recent) return false;
    // Une même adresse peut servir à plusieurs comptes : elle ne reçoit pas pour autant des e-mails sans fin.
    if (mailHit(`${purpose}:${user.email.toLowerCase()}`)) return false;

    const hours = purpose === EMAIL_TOKEN_PURPOSES.RESET_PASSWORD ? RESET_LINK_HOURS : VERIFY_LINK_HOURS;
    const token = generateToken();
    await EmailToken.create({
      tokenHash: hashToken(token),
      userId: user._id,
      purpose,
      expiresAt: new Date(Date.now() + hours * HOUR_MS),
    });
    // Le jeton est dans le fragment (#…) : il n'est jamais envoyé au serveur en ouvrant la page.
    // Le front l'envoie ensuite en POST à /api/auth/<purpose>/<jeton> (chemin masqué dans les logs).
    const link = `${appUrl}/#${purpose}=${token}`;
    const template = purpose === EMAIL_TOKEN_PURPOSES.RESET_PASSWORD ? 'resetPassword' : 'verifyEmail';
    const message = renderEmail(template, emailLanguage(lang), { login: user.login, link, hours });
    Promise.resolve()
      .then(() => mailer.send({ to: user.email, ...message }))
      .catch((err) => logger.error(err, { req }));
    return true;
  }

  // Lit et supprime un lien à usage unique valide ; renvoie son utilisateur ou lève INVALID_LINK.
  async function consumeLink(token, purpose) {
    const record = await EmailToken.findOneAndDelete({
      tokenHash: hashToken(token),
      purpose,
      expiresAt: { $gt: new Date() },
    });
    if (!record) throw invalidLink();
    const user = await User.findById(record.userId);
    if (!user) throw invalidLink();
    return user;
  }

  // POST /api/auth/signup { login, email, password, acceptCgu, lang } → 201 { token, user }
  router.post('/signup', async (req, res) => {
    const { login, password, acceptCgu, lang } = bodyOf(req);
    const email = normalizeEmail(bodyOf(req).email);

    if (!isValidLogin(login)) {
      throw new ApiError(400, 'INVALID_LOGIN', 'Pseudo invalide : 3 à 30 caractères, lettres, chiffres, _ et -');
    }
    if (!isValidEmail(email)) throw new ApiError(400, 'INVALID_EMAIL', 'Adresse e-mail invalide');
    if (!isValidPassword(password)) {
      throw new ApiError(400, 'INVALID_PASSWORD', 'Le mot de passe doit contenir au moins 8 caractères');
    }
    if (acceptCgu !== true) throw new ApiError(400, 'CGU_NOT_ACCEPTED', 'Les CGU doivent être acceptées');

    const loginTaken = () => new ApiError(409, 'LOGIN_TAKEN', 'Ce pseudo est déjà pris');
    // Le pseudo de l'administrateur est réservé (ADM-01), même s'il n'est pas encore créé.
    if (login.toLowerCase() === adminLogin.toLowerCase()) throw loginTaken();
    if (await User.exists({ loginLower: login.toLowerCase() })) throw loginTaken();

    let user;
    try {
      user = await User.create({
        login,
        loginLower: login.toLowerCase(),
        email,
        passwordHash: await hashPassword(password),
        cgu: { version: CGU_VERSION, acceptedAt: new Date() },
      });
    } catch (err) {
      // Deux inscriptions simultanées : l'index unique tranche.
      if (err?.code === 11000) throw loginTaken();
      throw err;
    }

    req.user = { id: user._id.toString(), login: user.login, role: user.role };
    logger.activity(ACTIVITIES.SIGNUP, { req, details: { cguVersion: CGU_VERSION } });
    const sent = await sendLink(user, EMAIL_TOKEN_PURPOSES.VERIFY_EMAIL, lang, req);
    if (sent) logger.activity(ACTIVITIES.EMAIL_VERIFICATION_SENT, { req });

    const token = await issueAuthToken(user);
    res.status(201).json({ token, user: userJSON(user) });
  });

  // Vérifie le mot de passe d'un compte ou lève une erreur. L'essai est compté AVANT la vérification, et le
  // compte bloqué dès le 5e : des essais envoyés en même temps ne passent pas tous. Un essai réussi
  // efface le compteur et le blocage.
  async function checkPassword(user, password, req, res, failure) {
    const now = new Date();
    const lockedUntil = new Date(now.getTime() + LOCK_MINUTES * 60 * 1000);
    const reached = { $gte: [{ $add: [{ $ifNull: ['$failedLogins', 0] }, 1] }, MAX_FAILED_LOGINS] };
    const counted = await User.findOneAndUpdate(
      { _id: user._id, $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] },
      [{ $set: {
        failedLogins: { $cond: [reached, 0, { $add: [{ $ifNull: ['$failedLogins', 0] }, 1] }] },
        lockedUntil: { $cond: [reached, lockedUntil, null] },
      } }],
      { returnDocument: 'after', updatePipeline: true },
    );
    if (!counted) {
      const until = (await User.findById(user._id).select('lockedUntil'))?.lockedUntil ?? lockedUntil;
      res.set('Retry-After', String(Math.max(1, Math.ceil((until - now) / 1000))));
      logger.activity(ACTIVITIES.LOGIN_FAILED, { req, userId: user._id, details: { reason: 'locked' } });
      throw new ApiError(429, 'ACCOUNT_LOCKED', `Trop d'échecs de connexion : réessayez dans ${LOCK_MINUTES} minutes au plus`);
    }
    if (!(await verifyPassword(password, user.passwordHash))) {
      if (counted.lockedUntil) logger.activity(ACTIVITIES.LOCKED, { req, userId: user._id });
      logger.activity(ACTIVITIES.LOGIN_FAILED, { req, userId: user._id, details: { reason: 'wrong_password' } });
      throw failure;
    }
    await User.updateOne({ _id: user._id }, { $set: { failedLogins: 0, lockedUntil: null } });
  }

  // POST /api/auth/login { login, password } → 200 { token, user }
  router.post('/login', async (req, res) => {
    const { login, password } = bodyOf(req);
    if (typeof login !== 'string' || typeof password !== 'string' || login.length > 100) {
      throw invalidCredentials();
    }

    const user = await User.findOne({ loginLower: login.toLowerCase() });
    if (!user) {
      await verifyAgainstDummy(password);
      logger.activity(ACTIVITIES.LOGIN_FAILED, { req, details: { reason: 'unknown_login' } });
      throw invalidCredentials();
    }

    await checkPassword(user, password, req, res, invalidCredentials());
    // Remplacée seulement si elle n'a pas changé entre-temps (réinitialisation en même temps).
    if (needsRehash(user.passwordHash)) {
      await User.updateOne({ _id: user._id, passwordHash: user.passwordHash }, { $set: { passwordHash: await hashPassword(password) } });
    }
    await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
    req.user = { id: user._id.toString(), login: user.login, role: user.role };
    logger.activity(ACTIVITIES.LOGIN, { req });
    const token = await issueAuthToken(user);
    res.json({ token, user: userJSON(user) });
  });

  // POST /api/auth/logout → 204 : révoque le jeton utilisé (supprimé de la base).
  router.post('/logout', async (req, res) => {
    await AuthToken.deleteOne({ _id: req.authTokenId });
    logger.activity(ACTIVITIES.LOGOUT, { req });
    res.status(204).end();
  });

  const revokeOthers = (req) => AuthToken.deleteMany({ userId: req.userDoc._id, _id: { $ne: req.authTokenId } });

  // POST /api/auth/logout-others → 200 { revoked } : déconnecte ses autres appareils.
  router.post('/logout-others', async (req, res) => {
    const { deletedCount } = await revokeOthers(req);
    logger.activity(ACTIVITIES.LOGOUT_OTHERS, { req, details: { revoked: deletedCount } });
    res.json({ revoked: deletedCount });
  });

  // POST /api/auth/change-password { currentPassword, newPassword } → 200 { status: 'changed' }
  // Déconnecte les autres appareils et annule les liens de réinitialisation en attente. Un mot de passe
  // actuel faux compte comme un échec de connexion. L'administrateur change le sien dans le .env.
  router.post('/change-password', async (req, res) => {
    const { currentPassword, newPassword } = bodyOf(req);
    const user = req.userDoc;
    if (user.role === 'admin') throw new ApiError(400, 'ADMIN_PASSWORD_IN_ENV', 'Mot de passe défini dans le fichier .env');
    if (!isValidPassword(newPassword)) {
      throw new ApiError(400, 'INVALID_PASSWORD', 'Le mot de passe doit contenir au moins 8 caractères');
    }
    // 400 et non 401 : la session, elle, reste valable.
    const wrong = new ApiError(400, 'WRONG_PASSWORD', 'Mot de passe actuel incorrect');
    if (typeof currentPassword !== 'string') throw wrong;
    await checkPassword(user, currentPassword, req, res, wrong);
    await User.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(newPassword) } });
    await Promise.all([
      revokeOthers(req),
      EmailToken.deleteMany({ userId: user._id, purpose: EMAIL_TOKEN_PURPOSES.RESET_PASSWORD }),
    ]);
    logger.activity(ACTIVITIES.PASSWORD_CHANGED, { req });
    res.json({ status: 'changed' });
  });

  // GET /api/auth/me → 200 { user }
  router.get('/me', (req, res) => {
    res.json({ user: userJSON(req.userDoc) });
  });

  // POST /api/auth/resend-verification { lang } → 202 (utilisateur connecté, e-mail non vérifié)
  router.post('/resend-verification', async (req, res) => {
    const user = req.userDoc;
    if (!user.email) throw new ApiError(400, 'NO_EMAIL', 'Ce compte n\'a pas d\'adresse e-mail');
    if (user.emailVerified) throw new ApiError(409, 'ALREADY_VERIFIED', 'Adresse e-mail déjà vérifiée');
    const sent = await sendLink(user, EMAIL_TOKEN_PURPOSES.VERIFY_EMAIL, bodyOf(req).lang, req);
    if (!sent) {
      throw new ApiError(429, 'EMAIL_RECENTLY_SENT', `Un e-mail vient d'être envoyé : réessayez dans une minute`);
    }
    logger.activity(ACTIVITIES.EMAIL_VERIFICATION_SENT, { req });
    res.status(202).json({ status: 'sent' });
  });

  // POST /api/auth/verify-email/:token → 200 { status: 'verified' }
  router.post('/verify-email/:token', async (req, res) => {
    const user = await consumeLink(req.params.token, EMAIL_TOKEN_PURPOSES.VERIFY_EMAIL);
    await User.updateOne({ _id: user._id }, { $set: { emailVerified: true } });
    logger.activity(ACTIVITIES.EMAIL_VERIFIED, { req, userId: user._id });
    res.json({ status: 'verified' });
  });

  // POST /api/auth/forgot-password { login, lang } → 202, toujours la même réponse
  // (ne révèle ni si le compte existe, ni si son adresse est vérifiée). Le lien part à l'adresse
  // du compte, seulement si elle est vérifiée (T-16).
  router.post('/forgot-password', async (req, res) => {
    const { login } = bodyOf(req);
    if (!isValidLogin(login)) throw new ApiError(400, 'INVALID_LOGIN', 'Pseudo invalide');

    const user = await User.findOne({ loginLower: login.toLowerCase(), role: 'user', emailVerified: true });
    if (user) {
      const sent = await sendLink(user, EMAIL_TOKEN_PURPOSES.RESET_PASSWORD, bodyOf(req).lang, req);
      if (sent) logger.activity(ACTIVITIES.PASSWORD_RESET_REQUESTED, { req, userId: user._id });
    }
    res.status(202).json({ status: 'accepted' });
  });

  // POST /api/auth/reset-password/:token { password } → 200 { status: 'reset' }
  // Le lien sert une fois ; toutes les connexions du compte sont révoquées (validé par Gregory, 13/12/2026).
  router.post('/reset-password/:token', async (req, res) => {
    const { password } = bodyOf(req);
    if (!isValidPassword(password)) {
      throw new ApiError(400, 'INVALID_PASSWORD', 'Le mot de passe doit contenir au moins 8 caractères');
    }
    const user = await consumeLink(req.params.token, EMAIL_TOKEN_PURPOSES.RESET_PASSWORD);
    await User.updateOne(
      { _id: user._id },
      { $set: { passwordHash: await hashPassword(password), failedLogins: 0, lockedUntil: null } },
    );
    await Promise.all([
      AuthToken.deleteMany({ userId: user._id }),
      EmailToken.deleteMany({ userId: user._id, purpose: EMAIL_TOKEN_PURPOSES.RESET_PASSWORD }),
    ]);
    logger.activity(ACTIVITIES.PASSWORD_RESET, { req, userId: user._id });
    res.json({ status: 'reset' });
  });

  return router;
}
