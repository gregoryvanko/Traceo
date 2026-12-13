import { test } from 'node:test';
import assert from 'node:assert/strict';
import { errorHandler, ApiError } from '../server/middleware/errors.js';

function fakeResponse() {
  return {
    headersSent: false,
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('une erreur inattendue donne un 500 sans détail interne et est signalée', () => {
  const reported = [];
  const handler = errorHandler({ onError: (err) => reported.push(err) });
  const res = fakeResponse();
  handler(new Error('détail interne : mongodb://u:secret@hote'), {}, res, () => {});
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { error: { code: 'INTERNAL_ERROR', message: 'Erreur interne du serveur' } });
  assert.equal(reported.length, 1);
});

test('une ApiError garde son statut et son code, sans être signalée comme erreur serveur', () => {
  const reported = [];
  const handler = errorHandler({ onError: (err) => reported.push(err) });
  const res = fakeResponse();
  handler(new ApiError(403, 'FORBIDDEN', 'Accès refusé'), {}, res, () => {});
  assert.equal(res.statusCode, 403);
  assert.deepEqual(res.body, { error: { code: 'FORBIDDEN', message: 'Accès refusé' } });
  assert.equal(reported.length, 0);
});

test('une panne de la journalisation n\'empêche pas de répondre', () => {
  const handler = errorHandler({ onError: () => { throw new Error('journal KO'); } });
  const res = fakeResponse();
  handler(new Error('boom'), {}, res, () => {});
  assert.equal(res.statusCode, 500);
});
