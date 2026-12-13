// Test d'intégration avec une vraie base MongoDB.
// Ignoré sauf si TEST_MONGODB_URI est défini, par exemple avec le docker-compose de dev :
//   TEST_MONGODB_URI=mongodb://localhost:27017/traceo-test npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectDatabase, disconnectDatabase, isDatabaseConnected } from '../server/db.js';

const uri = process.env.TEST_MONGODB_URI;

test('se connecte à MongoDB puis se déconnecte', { skip: !uri && 'TEST_MONGODB_URI non défini' }, async () => {
  await connectDatabase(uri);
  assert.equal(isDatabaseConnected(), true);
  await disconnectDatabase();
  assert.equal(isDatabaseConnected(), false);
});
