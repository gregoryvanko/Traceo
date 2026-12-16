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

// Envoi d'un fichier brut (photo, lot 9) : le corps est le fichier lui-même, pas du JSON.
// Renvoie la même forme que api().
export async function apiUpload(path, file) {
  const headers = { Accept: 'application/json', 'Content-Type': file.type || 'application/octet-stream' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`/api${path}`, { method: 'POST', headers, body: file });
  } catch {
    return { ok: false, status: 0, code: 'NETWORK' };
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    // réponse non JSON
  }
  return { ok: response.ok, status: response.status, data, code: data?.error?.code ?? (response.ok ? null : 'UNKNOWN') };
}

// Image protégée par le jeton (photo, lot 9) : une balise <img> ne peut pas envoyer l'en-tête
// Authorization, on la télécharge donc par fetch (décision de Gregory, 16/12/2026).
// Renvoie { ok, status, blob }.
export async function apiBlob(path) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const response = await fetch(`/api${path}`, { headers });
    return { ok: response.ok, status: response.status, blob: response.ok ? await response.blob() : null };
  } catch {
    return { ok: false, status: 0, blob: null };
  }
}
