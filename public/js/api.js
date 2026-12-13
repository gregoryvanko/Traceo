// Appels à l'API Traceo. Le jeton de connexion est gardé dans le navigateur (localStorage)
// et envoyé dans l'en-tête Authorization, comme le fera la future app iOS.

const TOKEN_KEY = 'traceo.token';

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Stockage indisponible : la connexion ne survivra pas au rechargement.
  }
}

// Renvoie { ok, status, data, code }. code : code d'erreur stable de l'API, ou NETWORK.
export async function api(method, path, body) {
  const headers = { Accept: 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    return { ok: false, status: 0, code: 'NETWORK' };
  }
  let data = null;
  try {
    data = response.status === 204 ? null : await response.json();
  } catch {
    // réponse non JSON (proxy en erreur…)
  }
  return { ok: response.ok, status: response.status, data, code: data?.error?.code ?? (response.ok ? null : 'UNKNOWN') };
}
