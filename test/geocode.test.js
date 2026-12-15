// Géocodage (lot 3) : service ORS simulé, sans base de données.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { createGeocoder, GeocodingError, MAX_RESULTS } from '../server/services/geocoding.js';
import { geocodeRouter } from '../server/routes/geocode.js';

const CHAMONIX = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [6.8694, 45.9237] },
      properties: { label: 'Chamonix-Mont-Blanc, France', layer: 'locality' },
      bbox: [6.82, 45.86, 7.04, 46.0],
    },
    { type: 'Feature', geometry: { type: 'Point', coordinates: ['x', null] }, properties: { label: 'cassé' } },
  ],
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

test('le géocodeur appelle ORS avec la clé en en-tête et renvoie des lieux simplifiés', async () => {
  const fetchImpl = fakeFetch(() => json(200, CHAMONIX));
  const geocoder = createGeocoder({ apiKey: 'cle-secrete', fetchImpl });
  const places = await geocoder.search('Chamonix', { lang: 'fr' });

  assert.deepEqual(places, [
    { label: 'Chamonix-Mont-Blanc, France', lat: 45.9237, lon: 6.8694, layer: 'locality', bbox: [6.82, 45.86, 7.04, 46.0] },
  ]);
  const { url, options } = fetchImpl.calls[0];
  assert.equal(url.searchParams.get('text'), 'Chamonix');
  assert.equal(url.searchParams.get('size'), String(MAX_RESULTS));
  assert.equal(url.searchParams.get('lang'), 'fr');
  assert.equal(url.searchParams.get('api_key'), null, 'la clé ne passe pas dans l\'URL');
  assert.equal(options.headers.Authorization, 'cle-secrete');
});

test('le géocodeur transmet le point de priorité (focus) à ORS', async () => {
  const fetchImpl = fakeFetch(() => json(200, { features: [] }));
  await createGeocoder({ apiKey: 'k', fetchImpl }).search('Chamonix', { focus: { lat: 50.5, lon: 4.6 } });
  const { url } = fetchImpl.calls[0];
  assert.equal(url.searchParams.get('focus.point.lat'), '50.5');
  assert.equal(url.searchParams.get('focus.point.lon'), '4.6');
});

test('le géocodeur ignore une langue non prise en charge', async () => {
  const fetchImpl = fakeFetch(() => json(200, { features: [] }));
  await createGeocoder({ apiKey: 'k', fetchImpl }).search('Bruxelles', { lang: 'xx' });
  assert.equal(fetchImpl.calls[0].url.searchParams.get('lang'), null);
});

test('le géocodeur distingue quota atteint et service indisponible', async () => {
  const cases = [
    [() => json(429, {}), 'quota'],
    [() => json(403, {}), 'unavailable'],
    [() => json(502, {}), 'unavailable'],
    [() => new Response('pas du json', { status: 200 }), 'unavailable'],
    [() => json(200, { oups: true }), 'unavailable'],
    [() => { throw new TypeError('fetch failed'); }, 'unavailable'],
  ];
  for (const [handler, reason] of cases) {
    const geocoder = createGeocoder({ apiKey: 'k', fetchImpl: fakeFetch(handler) });
    await assert.rejects(geocoder.search('x'), (err) => err instanceof GeocodingError && err.reason === reason);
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

// Utilisateur simulé, comme le ferait le middleware d'authentification.
const asUser = (api) => api.use((req, res, next) => { req.user = { id: 'u1', login: 'marcheur', role: 'user' }; next(); });

function stubGeocoder(result) {
  const calls = [];
  return {
    calls,
    async search(text, options) {
      calls.push({ text, options });
      if (result instanceof Error) throw result;
      return result;
    },
  };
}

test('GET /api/geocode sans jeton est refusé, sans appeler ORS', async () => {
  const geocoder = stubGeocoder([]);
  const auth = { tokenTtlDays: 30, appUrl: 'http://traceo.test', adminLogin: 'chef', mailer: { send: async () => {} } };
  await withApp({ auth, geocoder }, async (api) => {
    const res = await fetch(`${api}/geocode?q=Chamonix`);
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error.code, 'UNAUTHENTICATED');
    assert.equal(geocoder.calls.length, 0);
  });
});

test('GET /api/geocode renvoie les lieux trouvés', async () => {
  const geocoder = stubGeocoder([{ label: 'Chamonix', lat: 45.9, lon: 6.8, layer: 'locality' }]);
  // Utilisateur simulé avant la route : on monte le géocodage nous-mêmes derrière lui.
  await withApp({ routes: (api) => { asUser(api); api.use('/geocode', geocodeRouter({ geocoder, logger: { error() {} } })); } }, async (api) => {
    const res = await fetch(`${api}/geocode?q=${encodeURIComponent('  Chamonix ')}&lang=en`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { places: [{ label: 'Chamonix', lat: 45.9, lon: 6.8, layer: 'locality' }] });
    assert.deepEqual(geocoder.calls.at(-1), { text: 'Chamonix', options: { lang: 'en', focus: undefined } });

    const withFocus = await fetch(`${api}/geocode?q=Chamonix&lat=50.5&lon=4.6`);
    assert.equal(withFocus.status, 200);
    assert.deepEqual(geocoder.calls.at(-1).options.focus, { lat: 50.5, lon: 4.6 });
  });
});

test('GET /api/geocode : texte vide ou trop long → 400 INVALID_QUERY', async () => {
  const geocoder = stubGeocoder([]);
  await withApp({ routes: (api) => { asUser(api); api.use('/geocode', geocodeRouter({ geocoder, logger: { error() {} } })); } }, async (api) => {
    const bad = ['q=', 'q=%20%20', `q=${'x'.repeat(201)}`, 'q=a&lat=50', 'q=a&lat=91&lon=4', 'q=a&lat=abc&lon=4', 'q=a&lat=&lon=4'];
    for (const query of bad) {
      const res = await fetch(`${api}/geocode?${query}`);
      assert.equal(res.status, 400);
      assert.equal((await res.json()).error.code, 'INVALID_QUERY');
    }
    assert.equal(geocoder.calls.length, 0);
  });
});

test('GET /api/geocode : panne ou quota ORS → 503 avec un code stable, erreur journalisée', async () => {
  for (const [reason, code] of [['quota', 'GEOCODING_QUOTA'], ['unavailable', 'GEOCODING_UNAVAILABLE']]) {
    const errors = [];
    const geocoder = stubGeocoder(new GeocodingError(reason));
    const logger = { error: (err) => errors.push(err) };
    await withApp({ routes: (api) => { asUser(api); api.use('/geocode', geocodeRouter({ geocoder, logger })); } }, async (api) => {
      const res = await fetch(`${api}/geocode?q=Chamonix`);
      assert.equal(res.status, 503);
      assert.equal((await res.json()).error.code, code);
      assert.equal(errors.length, 1);
    });
  }
});

test('Leaflet est servi depuis node_modules sous /vendor/leaflet', async () => {
  await withApp({}, async (api) => {
    const base = api.replace(/\/api$/, '');
    for (const file of ['leaflet.js', 'leaflet.css', 'images/marker-icon.png']) {
      const res = await fetch(`${base}/vendor/leaflet/${file}`);
      assert.equal(res.status, 200, file);
    }
  });
});

test('le géocodeur appelle /search par défaut et /autocomplete si GEOCODING_ENDPOINT le demande', async () => {
  const fetchSearch = fakeFetch(() => json(200, CHAMONIX));
  await createGeocoder({ apiKey: 'k', fetchImpl: fetchSearch }).search('Ballon d\'Alsace');
  assert.equal(fetchSearch.calls[0].url.pathname, '/pelias/v1/search');

  const fetchAuto = fakeFetch(() => json(200, CHAMONIX));
  await createGeocoder({ apiKey: 'k', fetchImpl: fetchAuto, endpoint: 'autocomplete' })
    .search('Ballon d\'Alsace', { lang: 'fr', focus: { lat: 50.5, lon: 4.6 } });
  const { url } = fetchAuto.calls[0];
  assert.equal(url.pathname, '/pelias/v1/autocomplete');
  assert.equal(url.searchParams.get('text'), 'Ballon d\'Alsace');
  assert.equal(url.searchParams.get('lang'), 'fr');
  assert.equal(url.searchParams.get('focus.point.lat'), '50.5');

  assert.throws(() => createGeocoder({ apiKey: 'k', endpoint: 'reverse' }));
});
