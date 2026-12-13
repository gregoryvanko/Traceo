import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLogger } from '../server/logging/logger.js';
import { MASK } from '../server/logging/mask.js';

function memoryStore() {
  const entries = [];
  return { entries, insert: async (entry) => { entries.push(entry); } };
}

test('un appel est enregistré avec URL, méthode, statut, durée, utilisateur et date', async () => {
  const store = memoryStore();
  const logger = createLogger({ store });
  await logger.request(
    { method: 'POST', originalUrl: '/api/x?token=abc', user: { id: 'u1' }, requestId: 'r1', ip: '203.0.113.5', headers: { 'user-agent': 'Safari iOS' }, body: { password: 'secret123', titre: 'GR20' } },
    { status: 201, durationMs: 12.5 },
  );
  const [entry] = store.entries;
  assert.equal(entry.type, 'request');
  assert.equal(entry.method, 'POST');
  assert.equal(entry.url, `/api/x?token=${MASK}`);
  assert.equal(entry.status, 201);
  assert.equal(entry.durationMs, 12.5);
  assert.equal(entry.userId, 'u1');
  assert.equal(entry.requestId, 'r1');
  assert.equal(entry.ip, '203.0.113.5');
  assert.equal(entry.userAgent, 'Safari iOS');
  assert.ok(entry.date instanceof Date);
  assert.equal('body' in entry, false, 'le corps de la requête n\'est jamais conservé');
  assert.doesNotMatch(JSON.stringify(entry), /secret123|abc/);
});

test('une activité est enregistrée avec ses détails masqués', async () => {
  const store = memoryStore();
  await createLogger({ store }).activity('user.login', { userId: 'u2', details: { token: 't', via: 'web' } });
  assert.deepEqual(
    { type: store.entries[0].type, action: store.entries[0].action, userId: store.entries[0].userId, details: store.entries[0].details },
    { type: 'activity', action: 'user.login', userId: 'u2', details: { token: MASK, via: 'web' } },
  );
});

test('une erreur est enregistrée sans les valeurs secrètes', async () => {
  const store = memoryStore();
  const logger = createLogger({ store, secretValues: ['mongodb://u:pw@h/db', 'AdminPass!'] });
  await logger.error(new Error('connexion à mongodb://u:pw@h/db refusée pour AdminPass!'), {
    req: { method: 'GET', originalUrl: '/api/y', requestId: 'r9' },
  });
  const [entry] = store.entries;
  assert.equal(entry.type, 'error');
  assert.equal(entry.url, '/api/y');
  assert.equal(entry.requestId, 'r9');
  assert.equal(entry.message, `connexion à ${MASK} refusée pour ${MASK}`);
  assert.doesNotMatch(entry.stack, /AdminPass!|pw@/);
});

test('un échec d\'écriture (base injoignable) est abandonné sans lever d\'erreur', async () => {
  const logger = createLogger({
    store: { insert: () => Promise.reject(new Error('MongoDB injoignable')) },
  });
  await logger.request({ method: 'GET', originalUrl: '/' }, { status: 200, durationMs: 1 });
  const throwing = createLogger({ store: { insert: () => { throw new Error('boom'); } } });
  await throwing.error(new Error('x'));
});
