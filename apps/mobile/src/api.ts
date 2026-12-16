import { fromSpringPull, fromSpringPush, springStockSnapshot, springSubmits, submitClientId, toApiError, toSpringLogin, toSpringPhoto, toSpringPush, type ApiError, type SpringItemResult, type SpringPull, type TokenPair } from '@msingi/shared';
import * as SecureStore from './secure';
import { HttpError, NetworkError, type Transport } from './sync/engine';

const BASE = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8080/api/v1';
const REFRESH_KEY = 'msingi.refresh';
const TIMEOUT_MS = 30_000;

/** Kept for the sign-in screen: an HTTP error answer with the API's error body. */
export class ApiRequestError extends HttpError {
  constructor(readonly body: ApiError, status: number) {
    super(status, body.code, body.message);
  }
}

let accessToken: string | null = null;

/** Refresh token lives only in the OS keystore (SecureStore), never in SQLite. */
export async function saveSession(pair: TokenPair): Promise<void> {
  accessToken = pair.accessToken;
  await SecureStore.setItemAsync(REFRESH_KEY, pair.refreshToken, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}

/** Sign out: revoke on the server when reachable, always forget locally. */
export async function clearSession(): Promise<void> {
  const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
  if (refreshToken) await post('/auth/logout', { refreshToken }).catch(() => undefined);
  accessToken = null;
  await SecureStore.deleteItemAsync(REFRESH_KEY);
}

async function send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  try {
    return await fetch(`${BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Msingi-Client': 'mobile', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new NetworkError(err instanceof Error ? err.message : 'offline');
  }
}

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
    if (!refreshToken) return false;
    const res = await send('POST', '/auth/refresh', { refreshToken });
    if (!res.ok) return false;
    await saveSession((await res.json()) as TokenPair);
    return true;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** Every API call: one silent token refresh on 401, typed errors (network vs HTTP). */
export async function request<T>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  let res = await send(method, path, body, headers);
  if (res.status === 401 && !path.startsWith('/auth/') && (await refresh())) res = await send(method, path, body, headers);
  const json: unknown = res.status === 204 ? undefined : await res.json().catch(() => null);
  if (!res.ok) throw new ApiRequestError(toApiError(json, res.status), res.status);
  return json as T;
}

export const post = <T>(path: string, body: object = {}) => request<T>('POST', path, body);
export const get = <T>(path: string) => request<T>('GET', path);

/** Phone + PIN sign-in. */
export const login = (phone: string, pin: string) => post<TokenPair>('/auth/login', toSpringLogin({ phone, pin }));

/**
 * "Keep mine" / "keep the office version" for a record the server holds as a conflict.
 * Spring only records the choice and does not apply the phone's copy, so for "keep mine" this returns the server
 * version to send the phone's copy again on top of. null = drop the local copy; the next pull brings the kept one.
 */
export async function resolveConflict(recordId: string, keep: 'client' | 'server'): Promise<number | null> {
    const open = (await get<{ id: string; entityId: string; status: string; serverSyncVersion: number }[]>('/sync/conflicts')).filter((x) => x.entityId === recordId && x.status === 'OPEN');
    for (const c of open) await post(`/sync/conflicts/${c.id}/resolve`, { resolution: keep === 'client' ? 'KEPT_CLIENT' : 'KEPT_SERVER' });
    return keep === 'client' && open.length ? Math.max(...open.map((c) => c.serverSyncVersion)) : null;
}

/** On app start: swap the stored refresh token for a fresh session. Offline → stay signed in on local data. */
export async function restoreSession(): Promise<'signedIn' | 'signedOut' | 'offline'> {
  const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
  if (!refreshToken) return 'signedOut';
  try {
    await saveSession(await post<TokenPair>('/auth/refresh', { refreshToken }));
    return 'signedIn';
  } catch (err) {
    if (err instanceof NetworkError) return 'offline';
    await SecureStore.deleteItemAsync(REFRESH_KEY); // revoked remotely (lost phone) or expired
    return 'signedOut';
  }
}

/** Stock for the user's sites: stores (for their names) and one balance list per site. */
async function springStock() {
  const projects = await get<{ id: string }[]>('/projects');
  const sites = (await Promise.all(projects.map((p) => get<{ id: string }[]>(`/projects/${p.id}/sites`)))).flat();
  const perSite = await Promise.all(sites.map((st) => Promise.all([get<{ id: string; siteId: string; name: string }[]>(`/sites/${st.id}/stores`), get<Record<string, unknown>[]>(`/sites/${st.id}/balances`)])));
  const balances = new Map<string, Record<string, unknown>[]>();
  for (const [, lines] of perSite) for (const l of lines) balances.set(String(l.storeId), [...(balances.get(String(l.storeId)) ?? []), l]);
  return springStockSnapshot(perSite.flatMap(([stores]) => stores), balances);
}

/** The Spring API: the sync engine's transport, its envelope translated by the shared adapter. */
export const transport: Transport = {
  async push(records, key, beforeSubmit) {
    const items = toSpringPush(records);
    const send = (batch: Record<string, unknown>[], k: string) => request<{ results: SpringItemResult[] }>('POST', '/sync/push', { items: batch }, { 'Idempotency-Key': k });
    const first = items.length ? (await send(items, key)).results : [];
    const submits = springSubmits(records, first);
    // The logs now exist on the server: send their photos, then submit (a work stoppage is refused without one).
    if (submits.length) await beforeSubmit?.();
    // Spring wants a UUID key: derive a stable one, so a retried batch replays both pushes.
    const second = submits.length ? (await send(submits, submitClientId(key))).results : [];
    return { results: fromSpringPush(records, [...first, ...second]) };
  },
  pull: async (since) => {
    const page = fromSpringPull(await get<SpringPull>(`/sync/pull?since=${encodeURIComponent(since ?? '0')}&limit=500`));
    if (page.more) return page;
    // Spring's pull has no stock: after the last page, read stores and balances for the user's sites.
    // ponytail: two requests per site each sync; move into the pull if Spring adds stock to it.
    const snap = await springStock();
    return { ...page, changes: { ...page.changes, stores: [...(page.changes.stores ?? []), ...snap.stores], materials: [...(page.changes.materials ?? []), ...snap.materials] }, stock: snap.stock };
  },
  // A photo is registered (a 409 means an earlier try already did), then its file is sent; Spring has no confirm step.
  async registerPhoto(meta) {
    await post(`/sites/${String(meta.siteId)}/photos`, toSpringPhoto(meta)).catch((e: unknown) => {
      if (e instanceof HttpError && e.status === 409) return;
      // 422 here is almost always "the log is not on the server yet" (INVALID_LOG): retry later instead of dropping the photo.
      // ponytail: a photo the server will never take retries with backoff forever; split on Spring's code if that shows up.
      if (e instanceof HttpError && e.status === 422) throw new HttpError(422, 'retry_later', e.message);
      throw e;
    });
    return { uploadStatus: 'pending', upload: { url: `/photos/${String(meta.id)}/file`, fields: {} } };
  },
  async uploadPhoto(uri, mime, upload) {
    const form = new FormData();
    // React Native's FormData takes a file as { uri, name, type }.
    form.append('file', { uri, name: 'photo.jpg', type: mime } as unknown as Blob);
    const put = () => fetch(`${BASE}${upload.url}`, { method: 'PUT', headers: { 'X-Msingi-Client': 'mobile', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) }, body: form, signal: AbortSignal.timeout(120_000) });
    let res = await put().catch((e: unknown) => { throw new NetworkError(e instanceof Error ? e.message : 'offline'); });
    if (res.status === 401 && (await refresh())) res = await put().catch((e: unknown) => { throw new NetworkError(e instanceof Error ? e.message : 'offline'); });
    if (!res.ok) throw new ApiRequestError(toApiError(await res.json().catch(() => null), res.status), res.status);
  },
  confirmPhoto: () => Promise.resolve({ uploadStatus: 'uploaded' }),
};


/** Online-only store movements (the ledger is server-side; the phone never types a balance). Idempotent on retry. */
export function moveStock(kind: 'issue' | 'return', storeId: string, m: { id: string; materialId: string; qty: number; receivedBy: string; activityId?: string }) {
  const headers = { 'Idempotency-Key': m.id };
  const extra = m.activityId ? { activityId: m.activityId } : {};
  return request('POST', `/stores/${storeId}/${kind}`, { materialId: m.materialId, qty: m.qty, receivedByName: m.receivedBy, ...extra }, headers);
}

/** Forecast for a site, kept on the phone so the last known one shows offline (blueprint 9.2). */
export async function refreshForecast(store: { setMeta: (k: string, v: string) => Promise<void> }, siteId: string): Promise<boolean> {
  try {
    const raw = await get<unknown>(`/sites/${siteId}/forecast`);
    await store.setMeta(`forecast:${siteId}`, JSON.stringify({ at: Date.now(), raw }));
    return true;
  } catch {
    return false;
  }
}
