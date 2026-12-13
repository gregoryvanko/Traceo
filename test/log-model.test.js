// Tests d'intégration du modèle de logs avec une vraie base MongoDB.
// Ignorés sauf si TEST_MONGODB_URI est défini, par exemple avec le docker-compose de dev :
//   TEST_MONGODB_URI=mongodb://localhost:27017/traceo-test npm test

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../server/db.js';
import { Log, ensureLogRetention, deleteLogsOfUser, TTL_INDEX_NAME } from '../server/models/log.js';
import { createLogger } from '../server/logging/logger.js';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri && 'TEST_MONGODB_URI non défini';

before(async () => {
  if (skip) return;
  await connectDatabase(uri);
  await mongoose.connection.db.collection('logs').drop().catch(() => {});
});

after(async () => {
  if (skip) return;
  await mongoose.connection.db.collection('logs').drop().catch(() => {});
  await disconnectDatabase();
});

async function ttlIndex() {
  const indexes = await mongoose.connection.db.collection('logs').indexes();
  return indexes.find((i) => i.name === TTL_INDEX_NAME);
}

test('l\'index TTL existe avec la durée de LOG_RETENTION_DAYS', { skip }, async () => {
  await ensureLogRetention(90);
  const index = await ttlIndex();
  assert.deepEqual(index.key, { date: 1 });
  assert.equal(index.expireAfterSeconds, 90 * 86400);
});

test('changer LOG_RETENTION_DAYS met à jour l\'index sans le recréer à la main', { skip }, async () => {
  await ensureLogRetention(7);
  assert.equal((await ttlIndex()).expireAfterSeconds, 7 * 86400);
  await ensureLogRetention(90);
  assert.equal((await ttlIndex()).expireAfterSeconds, 90 * 86400);
});

test('le journal écrit dans MongoDB et les logs d\'un utilisateur se suppriment', { skip }, async () => {
  const logger = createLogger({ store: { insert: (e) => Log.create(e) } });
  const alice = new mongoose.Types.ObjectId();
  const bob = new mongoose.Types.ObjectId();
  await logger.activity('user.login', { userId: alice });
  await logger.request({ method: 'GET', originalUrl: '/api/x', user: { id: alice } }, { status: 200, durationMs: 3 });
  await logger.activity('user.login', { userId: bob });

  assert.equal(await Log.countDocuments({ userId: alice }), 2);
  assert.equal(await deleteLogsOfUser(alice), 2);
  assert.equal(await Log.countDocuments({ userId: alice }), 0);
  assert.equal(await Log.countDocuments({ userId: bob }), 1);
});
