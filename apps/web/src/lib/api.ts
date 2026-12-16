import { fromSpringRole, toApiError, toSpringLogin, type ApiError, type ErrorCode } from '@msingi/shared';

/** Thrown for any non-2xx response. `code` maps to a translated message via `error.<code>`. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiError,
  ) {
    super(body.message);
  }
  get code(): ErrorCode {
    return this.body.code;
  }
}

// The access token lives only in memory. The Spring API returns the refresh token in the body, so it is kept in
// sessionStorage: gone when the tab closes (DECISIONS D37).
// Once Spring supports X-Refresh-Mode: cookie (docs/api/spring-openapi-proposed.json) it keeps the refresh token in an
// HttpOnly cookie instead and leaves it out of the body; then only this flag is stored, never the token.
const REFRESH_KEY = 'msingi.refresh';
const COOKIE_MODE = 'msingi.refresh.cookie';
let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};
export const hasAccessToken = () => accessToken !== null;

/** The signed-in user's role, for display choices (which columns to offer). The server decides. */
export async function mySpringRole(): Promise<string | null> {
  const me = await api<{ role?: string }>('/auth/me');
  return me.role ? fromSpringRole(me.role) : null;
}

/** The signed-in user's id, for display choices only (e.g. hiding Approve from a log's author); the server decides. */
export async function myUserId(): Promise<string | null> {
  return (await api<{ id?: string }>('/auth/me')).id ?? null;
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  // A FormData body (file upload) sets its own multipart type and boundary.
  if (!(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  headers.set('X-Msingi-CSRF', '1');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  if (path.startsWith('/auth/')) headers.set('X-Refresh-Mode', 'cookie');
  return fetch(`/api/v1${path}`, { ...init, headers, credentials: 'same-origin' });
}

/** Swap the refresh cookie for a new access token. Concurrent callers share one refresh. */
export function refreshSession(): Promise<boolean> {
  const refreshToken = sessionStorage.getItem(REFRESH_KEY);
  if (!refreshToken && !sessionStorage.getItem(COOKIE_MODE)) return Promise.resolve(false);
  refreshing ??= send('/auth/refresh', { method: 'POST', body: JSON.stringify(refreshToken ? { refreshToken } : {}) })
    .then(async (r) => {
      if (!r.ok) return false;
      acceptTokens((await r.json()) as TokenBody);
      return true;
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

interface TokenBody { accessToken: string; refreshToken?: string }

/** Keep a new token pair. Spring rotates the refresh token on every use, so the newest one replaces the last. */
export function acceptTokens(t: TokenBody): void {
  setAccessToken(t.accessToken);
  if (t.refreshToken) {
    sessionStorage.setItem(REFRESH_KEY, t.refreshToken);
    sessionStorage.removeItem(COOKIE_MODE);
  } else {
    sessionStorage.setItem(COOKIE_MODE, '1');
    sessionStorage.removeItem(REFRESH_KEY);
  }
}

/** Email + password or phone + PIN, sent as Spring's `{login, secret}`. */
const LOGIN_KEY = 'msingi.login';
/** The email or phone this tab signed in with. */
export const myLogin = () => sessionStorage.getItem(LOGIN_KEY);

export async function login(body: { email?: string; password?: string; totp?: string; phone?: string; pin?: string }) {
  const sent = toSpringLogin(body);
  const tokens = await post<TokenBody>('/auth/login', sent);
  // Spring's /auth/me has no name or phone: keep what the user signed in with, to show who is signed in.
  sessionStorage.setItem(LOGIN_KEY, sent.login);
  return tokens;
}


export async function logout(): Promise<void> {
  const refreshToken = sessionStorage.getItem(REFRESH_KEY);
  await post('/auth/logout', refreshToken ? { refreshToken } : {}).catch(() => undefined);
  sessionStorage.removeItem(REFRESH_KEY);
  sessionStorage.removeItem(COOKIE_MODE);
  sessionStorage.removeItem(LOGIN_KEY);
  setAccessToken(null);
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await send(path, init);
  if (res.status === 401 && !path.startsWith('/auth/') && (await refreshSession())) res = await send(path, init);
  if (res.status === 204) return undefined as T;
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new ApiRequestError(res.status, toApiError(body, res.status));
  return body as T;
}

export const post = <T>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });
export const patch = <T>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
export const del = <T>(path: string) => api<T>(path, { method: 'DELETE' });
export const put = <T>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body: JSON.stringify(body) });

/** A file as multipart/form-data, with the record's fields in the query string (Spring's upload endpoints). */
export const upload = <T>(path: string, file: File) => {
  const body = new FormData();
  body.append('file', file);
  return api<T>(path, { method: 'POST', body });
};

/** Raw download (CSV, print HTML) with the same auth; returns a Blob for an object URL. */
export async function download(path: string): Promise<Blob> {
  let res = await send(path, { method: 'GET' });
  if (res.status === 401 && (await refreshSession())) res = await send(path, { method: 'GET' });
  if (!res.ok) throw new ApiRequestError(res.status, toApiError(await res.json().catch(() => null), res.status));
  return res.blob();
}
