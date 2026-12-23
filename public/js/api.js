// Appels à l'API Traceo. Le jeton de connexion est gardé dans le navigateur (localStorage)
// et envoyé dans l'en-tête Authorization, comme le fera la future app iOS.

import { connection } from './connection.js';

const TOKEN_KEY = 'traceo.token';

// Réponse de Traceo : en ligne. Pas de réponse, ou réponse d'un autre (proxy en erreur, portail Wi-Fi) :
// l'état de la connexion est vérifié (C-15).
function noteResponse(fromTraceo) {
  if (fromTraceo) connection.answered();
  else connection.check();
}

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
// timeout : attente maximale en ms ; au-delà, NETWORK. retryAfter (réponse 429) : attente demandée, en ms.
export async function api(method, path, body, { timeout } = {}) {
  const headers = { Accept: 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: timeout ? AbortSignal.timeout(timeout) : undefined });
  } catch {
    noteResponse(false);
    return { ok: false, status: 0, code: 'NETWORK' };
  }
  let data = null;
  try {
    data = response.status === 204 ? null : await response.json();
  } catch {
    // réponse non JSON (proxy en erreur…)
  }
  noteResponse(response.status === 204 || data !== null);
  const result = { ok: response.ok, status: response.status, data, code: data?.error?.code ?? (response.ok ? null : 'UNKNOWN') };
  if (response.status === 429) result.retryAfter = (Number(response.headers.get('Retry-After')) || 60) * 1000;
  return result;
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
    noteResponse(false);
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
export async function apiBlob(path, { signal } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const response = await fetch(`/api${path}`, { headers, signal });
    return { ok: response.ok, status: response.status, blob: response.ok ? await response.blob() : null };
  } catch {
    noteResponse(false);
    return { ok: false, status: 0, blob: null };
  }
}

// Fichier à enregistrer (export GPX, lot 10) : { ok, status, code, blob, filename }. Le nom vient de
// l'en-tête Content-Disposition ; une erreur garde la forme JSON de l'API.
export async function apiDownload(path) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`/api${path}`, { headers });
  } catch {
    noteResponse(false);
    return { ok: false, status: 0, code: 'NETWORK', blob: null, filename: null };
  }
  if (!response.ok) {
    let data = null;
    try {
      data = await response.json();
    } catch {
      // réponse non JSON
    }
    return { ok: false, status: response.status, code: data?.error?.code ?? 'UNKNOWN', blob: null, filename: null };
  }
  const match = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '');
  return { ok: true, status: response.status, code: null, blob: await response.blob(), filename: match ? match[1] : 'traceo.gpx' };
}

// Enregistre un fichier téléchargé : lien temporaire « download » (sur iPhone et iPad, Safari propose
// de l'ouvrir ou de l'enregistrer dans Fichiers).
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
