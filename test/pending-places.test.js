import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPendingPlaces, findNear, isTemporary } from '../public/js/pending-places.js';

// Bivouacs et POI créés sans réseau (C-24) : gardés sur l'appareil, envoyés une seule fois.

const POINT = { kind: 'water', lat: 45, lon: 6, body: { type: 'water', name: 'Source' } };
const NETWORK = { ok: false, status: 0, code: 'NETWORK' };
const created = (id = 'p1', extra = {}) => ({ ok: true, status: 201, data: { poi: { id }, ...extra } });

function setup({ answers = [], user = 'alice', memory = new Map() } = {}) {
  const state = { user, online: true, full: false, calls: [], sent: [], rejected: [], onCall: null };
  const pending = createPendingPlaces({
    api: async (method, path, body) => {
      state.calls.push({ method, path, body });
      state.onCall?.(state.calls.length);
      return answers.shift() ?? NETWORK;
    },
    storage: () => ({
      getItem: (k) => memory.get(k) ?? null,
      setItem: (k, v) => { if (state.full) throw new Error('QuotaExceededError'); memory.set(k, v); },
      removeItem: (k) => memory.delete(k),
    }),
    getUserId: () => state.user,
    isOnline: () => state.online,
    onSent: (entry, place) => state.sent.push(place.id),
    onRejected: (entry) => state.rejected.push(entry.error.code),
    retryMs: 5,
  });
  return { pending, state, memory, answers };
}

test('gardé après la fermeture de l\'application, envoyé au retour du réseau, puis effacé', async () => {
  const first = setup();
  first.state.online = false;
  first.pending.add(POINT);
  await first.pending.sync();
  assert.equal(first.state.calls.length, 0, 'aucun appel sans réseau');
  const { pending, state } = setup({ memory: first.memory, answers: [created()] });
  assert.equal(pending.list().length, 1);
  await pending.sync();
  assert.equal(state.calls[0].path, '/pois');
  assert.equal(state.calls[0].body.name, 'Source');
  assert.match(state.calls[0].body.clientId, /^[0-9a-f]{32}$/);
  assert.deepEqual(state.sent, ['p1']);
  assert.equal(pending.list().length, 0);
});

test('réponse perdue : gardé, renvoyé seul avec le même clientId', async () => {
  const { pending, state } = setup({ answers: [NETWORK, created('p1', { known: true })] });
  pending.add(POINT);
  await pending.sync();
  assert.equal(pending.list().length, 1);
  await new Promise((resolve) => { setTimeout(resolve, 40); });
  assert.equal(state.calls.length, 2);
  assert.equal(state.calls[0].body.clientId, state.calls[1].body.clientId);
  assert.equal(pending.list().length, 0);
});

test('session expirée, panne, portail Wi-Fi : jamais effacé', async () => {
  for (const answer of [{ ok: false, status: 401, code: 'UNAUTHENTICATED' }, { ok: false, status: 502, code: 'UNKNOWN' }, { ok: true, status: 200, data: null }]) {
    assert.equal(isTemporary(answer), true);
    const { pending, state } = setup({ answers: [answer] });
    pending.add(POINT);
    await pending.sync();
    assert.equal(pending.list().length, 1);
    assert.equal(pending.list()[0].error, null);
    state.online = false;
  }
});

test('refusé : gardé avec la raison, les autres partent ; modifié, il repart', async () => {
  const near = { id: 'x', name: 'Fontaine' };
  const { pending, state, answers } = setup({ answers: [{ ok: false, status: 409, code: 'PLACE_TOO_CLOSE', data: { error: { near } } }, created('p2')] });
  const { clientId } = pending.add(POINT);
  pending.add({ ...POINT, lat: 46 });
  await pending.sync();
  assert.deepEqual([state.rejected, state.sent], [['PLACE_TOO_CLOSE'], ['p2']]);
  assert.deepEqual(pending.find(clientId).error, { code: 'PLACE_TOO_CLOSE', near });
  await pending.sync();
  assert.equal(state.calls.length, 2, 'pas renvoyé tel quel');
  pending.update(clientId, { lat: 45.01 });
  answers.push(created('p1'));
  await pending.sync();
  assert.equal(state.calls[2].body.lat, 45.01);
  assert.equal(state.calls[2].body.name, 'Source');
  assert.equal(pending.list().length, 0);
});

test('modifié pendant l\'envoi : la modification suit, rien n\'est perdu', async () => {
  const { pending, state } = setup({ answers: [created(), created('p1', { known: true }), { ok: true, status: 200, data: { poi: { id: 'p1' } } }] });
  const { clientId } = pending.add(POINT);
  state.onCall = (n) => { if (n === 1) pending.update(clientId, { body: { name: 'Source froide' } }); };
  await pending.sync();
  assert.deepEqual(state.calls.map((c) => c.method), ['POST', 'POST', 'PATCH']);
  assert.equal(state.calls[2].body.name, 'Source froide');
  assert.deepEqual(state.sent, ['p1']);
  assert.equal(pending.list().length, 0);
});

test('un autre compte ne voit, n\'envoie et n\'efface pas ces points', async () => {
  const { pending, state } = setup({ answers: [created()] });
  pending.add(POINT);
  state.user = 'bob';
  assert.equal(pending.list().length, 0);
  await pending.sync();
  pending.clear();
  assert.equal(state.calls.length, 0);
  state.user = 'alice';
  assert.equal(pending.list().length, 1);
  pending.clear();
  assert.equal(pending.list().length, 0);
});

test('mémoire de l\'appareil pleine : l\'erreur remonte', () => {
  const { pending, state } = setup();
  state.full = true;
  assert.throws(() => pending.add(POINT));
});

test('règle des 50 m sur l\'appareil, par type', () => {
  const known = [{ kind: 'water', lat: 45.0003, lon: 6 }];
  assert.equal(findNear(POINT, known), known[0]);
  assert.equal(findNear({ ...POINT, kind: 'danger' }, known), null);
  assert.equal(findNear({ ...POINT, lat: 45.001 }, known), null);
});
