const TOKEN_KEY = 'qb.memberToken.v1';
let memoryToken = null;
let storageWorks = true;

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function newKey() {
  return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : randomToken().slice(0, 36);
}

/** The browser's private member key. Stored only in this browser. */
export function getToken() {
  try {
    let t = localStorage.getItem(TOKEN_KEY);
    if (!t) { t = randomToken(); localStorage.setItem(TOKEN_KEY, t); }
    return t;
  } catch {
    storageWorks = false;
    memoryToken ??= randomToken();
    return memoryToken;
  }
}

export const isStoragePersistent = () => { getToken(); return storageWorks; };

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || 'Something went wrong.');
    this.status = status;
    this.fields = body?.fields || {};
    this.body = body || {};
  }
}

async function request(method, path, body, { key } = {}) {
  const headers = { 'X-Member-Token': getToken(), Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method === 'POST') headers['Idempotency-Key'] = key || newKey();
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, { error: 'Could not reach the server. Check your connection, then try again. Nothing was saved.' });
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new ApiError(res.status, data || { error: `The server responded with an error (${res.status}). Please try again.` });
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b, o) => request('POST', p, b ?? {}, o),
  put: (p, b) => request('PUT', p, b ?? {}),
  patch: (p, b) => request('PATCH', p, b ?? {}),
  del: (p) => request('DELETE', p),
};
