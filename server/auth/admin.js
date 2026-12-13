// Administrateur unique, défini par ADMIN_LOGIN / ADMIN_PASSWORD dans le .env (ADM-01),
// créé ou mis à jour à chaque démarrage.
// - Pas encore d'admin en base : il est créé.
// - ADMIN_LOGIN a changé : le compte admin existant est renommé (il garde ses randonnées).
// - ADMIN_PASSWORD a changé : l'empreinte est remplacée et les connexions de l'admin sont révoquées.

import { hashPassword, verifyPassword } from './passwords.js';
import { AuthToken } from '../models/auth-token.js';
import { User } from '../models/user.js';

export class AdminLoginConflictError extends Error {
  constructor() {
    super('ADMIN_LOGIN est déjà le pseudo d\'un utilisateur inscrit.');
    this.name = 'AdminLoginConflictError';
  }
}

// Renvoie ce qui a été fait : 'created', 'updated' ou 'unchanged'.
export async function ensureAdmin({ login, password }) {
  const loginLower = login.toLowerCase();

  const holder = await User.findOne({ loginLower });
  if (holder && holder.role !== 'admin') throw new AdminLoginConflictError();

  const admin = holder ?? (await User.findOne({ role: 'admin' }));
  if (!admin) {
    await User.create({ login, loginLower, role: 'admin', passwordHash: await hashPassword(password) });
    return 'created';
  }

  const changes = {};
  if (admin.login !== login) Object.assign(changes, { login, loginLower });
  const passwordChanged = !(await verifyPassword(password, admin.passwordHash));
  if (passwordChanged) changes.passwordHash = await hashPassword(password);
  if (Object.keys(changes).length === 0) return 'unchanged';

  await User.updateOne({ _id: admin._id }, { $set: changes });
  if (passwordChanged) await AuthToken.deleteMany({ userId: admin._id });
  return 'updated';
}
