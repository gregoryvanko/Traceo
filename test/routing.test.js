// Routage (lot 5) : BRouter simulé, sans base de données.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { createRouter, RoutingError, BROUTER_PROFILE } from '../server/services/routing.js';
import { routeRouter } from '../server/routes/route.js';
import { ROUTING_DEFAULTS } from '../server/models/routing-settings.js';

const TRACK = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: [[5.1234567, 50.1, 301.27], [5.2, 50.2, 350], [5.3, 50.3]] } }],
};

function fakeFetch(handler) {
  const calls = [];
  const impl = async (url, options) => {
    calls.push({ url: new URL(url), options });
    return handler(url, options);
  };
  impl.calls = calls;
  return impl;
}

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const A = { lat: 50.1, lon: 5.1 };
const B = { lat: 50.3, lon: 5.3 };

test('le routeur appelle BRouter avec le profil hiking-mountain et ses paramètres', async () => {
  const fetchImpl = fakeFetch(() => json(200, TRACK));
  const coords = await createRouter({ url: 'http://brouter:17777', fetchImpl }).route(A, B, ROUTING_DEFAULTS);

  assert.deepEqual(coords, [[5.123457, 50.1, 301.3], [5.2, 50.2, 350], [5.3, 50.3]]);
  const { url } = fetchImpl.calls[0];
  assert.equal(url.origin + url.pathname, 'http://brouter:17777/brouter');
  assert.equal(url.searchParams.get('lonlats'), '5.1,50.1|5.3,50.3');
  assert.equal(url.searchParams.get('profile'), BROUTER_PROFILE);
  assert.equal(url.searchParams.get('format'), 'geojson');
  assert.equal(url.searchParams.get('profile:hiking_routes_preference'), '0.2');
  assert.equal(url.searchParams.get('profile:SAC_scale_limit'), '3');
  assert.equal(url.searchParams.get('profile:iswet'), '0');
  assert.equal(url.searchParams.get('profile:allow_steps'), '1');
});

test('le routeur distingue « aucun chemin » (400) et « BRouter ne répond pas »', async () => {
  const cases = [
    [() => new Response('no track found', { status: 400 }), 'not_found'],
    [() => new Response('target island detected for section 0', { status: 400 }), 'not_found'],
    [() => new Response('oops', { status: 500 }), 'unavailable'],
    [() => { throw new TypeError('fetch failed'); }, 'unavailable'],
    [() => new Response('pas du json', { status: 200 }), 'unavailable'],
    [() => json(200, { features: [] }), 'unavailable'],
    [() => json(200, { features: [{ geometry: { coordinates: [[1, 2], ['x', 3]] } }] }), 'unavailable'],
  ];
  for (const [handler, reason] of cases) {
    const router = createRouter({ url: 'http://b', fetchImpl: fakeFetch(handler) });
    await assert.rejects(router.route(A, B), (err) => err instanceof RoutingError && err.reason === reason);
  }
});

// ---- API -----------------------------------------------------------------------------------

async function withApp(options, run) {
  const app = createApp({ isDatabaseConnected: () => true, ...options });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}/api`);
  } finally {
    server.close();
  }
}

const asUser = (api) => api.use((req, res, next) => { req.user = { id: 'u1', login: 'marcheur', role: 'user' }; next(); });
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function mount({ route, settings = { SAC_scale_limit: 5 }, logger = { error() {} } }) {
  const calls = [];
  const brouter = { async route(from, to, s) { calls.push({ from, to, settings: s }); return route(); } };
  const routes = (api) => { asUser(api); api.use('/route', routeRouter({ router: brouter, logger, loadSettings: async () => settings })); };
  return { calls, routes };
}

test('POST /api/route renvoie la géométrie calculée avec les paramètres en vigueur', async () => {
  const { calls, routes } = mount({ route: () => [[5.1, 50.1], [5.3, 50.3]] });
  await withApp({ routes }, async (api) => {
    const res = await post(`${api}/route`, { from: A, to: B });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { coordinates: [[5.1, 50.1], [5.3, 50.3]] });
    assert.deepEqual(calls[0], { from: A, to: B, settings: { SAC_scale_limit: 5 } });
  });
});

test('POST /api/route refuse des points invalides', async () => {
  const { routes } = mount({ route: () => [] });
  await withApp({ routes }, async (api) => {
    for (const body of [{}, { from: A }, { from: A, to: { lat: 91, lon: 0 } }, { from: A, to: { lat: '50', lon: 5 } }]) {
      const res = await post(`${api}/route`, body);
      assert.equal(res.status, 400);
      assert.equal((await res.json()).error.code, 'INVALID_POINTS');
    }
  });
});

test('POST /api/route : aucun chemin → 422, BRouter muet → 503 journalisée', async () => {
  const errors = [];
  const logger = { error: (err) => errors.push(err) };
  const notFound = mount({ route: () => { throw new RoutingError('not_found', 'no track found'); }, logger });
  await withApp({ routes: notFound.routes }, async (api) => {
    const res = await post(`${api}/route`, { from: A, to: B });
    assert.equal(res.status, 422);
    assert.equal((await res.json()).error.code, 'ROUTE_NOT_FOUND');
  });
  assert.equal(errors.length, 0, 'aucun chemin n\'est pas une erreur serveur');

  const down = mount({ route: () => { throw new RoutingError('unavailable', 'réseau'); }, logger });
  await withApp({ routes: down.routes }, async (api) => {
    const res = await post(`${api}/route`, { from: A, to: B });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error.code, 'ROUTING_UNAVAILABLE');
  });
  assert.equal(errors.length, 1);
});

// ---- Altitude d'un bivouac ou d'un POI (lot 8, A-51) ---------------------------------------

test('altitude : premier point du court trajet calculé par BRouter (sentier le plus proche)', async () => {
  const fetchImpl = fakeFetch(() => json(200, TRACK));
  const router = createRouter({ url: 'http://brouter:17777', fetchImpl });
  assert.equal(await router.elevation({ lat: 50.1, lon: 5.1 }, ROUTING_DEFAULTS), 301.3);
  const lonlats = fetchImpl.calls[0].url.searchParams.get('lonlats').split('|');
  assert.equal(lonlats[0], '5.1,50.1');
  const [lon, lat] = lonlats[1].split(',').map(Number);
  assert.equal(lon, 5.1);
  assert.ok(lat > 50.1 && lat < 50.101, 'arrivée à quelques mètres au nord');

  // Pas d'altitude dans la réponse : null.
  const flat = createRouter({ url: 'http://b', fetchImpl: fakeFetch(() => json(200, { features: [{ geometry: { coordinates: [[5, 50], [5, 50.1]] } }] })) });
  assert.equal(await flat.elevation({ lat: 50, lon: 5 }), null);
});

test('altitude : ne lève jamais, journalise une panne mais pas « aucun chemin »', async () => {
  const { createElevation } = await import('../server/services/elevation.js');
  const errors = [];
  const logger = { error: (err) => errors.push(err) };
  const loadSettings = async () => ({});
  const make = (impl) => createElevation({ router: createRouter({ url: 'http://b', fetchImpl: fakeFetch(impl) }), logger, loadSettings });

  assert.equal(await make(() => new Response('no track found', { status: 400 }))({ lat: 50, lon: 5 }), null);
  assert.equal(errors.length, 0);
  assert.equal(await make(() => new Response('', { status: 500 }))({ lat: 50, lon: 5 }), null);
  assert.equal(errors.length, 1);
  assert.equal(await createElevation({ logger })({ lat: 50, lon: 5 }), null, 'sans BRouter');
});

test('le routeur accepte un trajet d\'un seul point (deux points accrochés au même endroit)', async () => {
  // Réponse réelle de BRouter pour deux points à 1 m l'un de l'autre (18/12/2026).
  const one = { features: [{ geometry: { coordinates: [[6.10861, 50.48634, 608.5]] } }] };
  const router = createRouter({ url: 'http://b', fetchImpl: fakeFetch(() => json(200, one)) });
  assert.deepEqual(await router.route(A, B), [[6.10861, 50.48634, 608.5], [6.10861, 50.48634, 608.5]]);
  const none = createRouter({ url: 'http://b', fetchImpl: fakeFetch(() => json(200, { features: [{ geometry: { coordinates: [] } }] })) });
  await assert.rejects(none.route(A, B), (err) => err.reason === 'unavailable');
});
