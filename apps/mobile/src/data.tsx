/** App-wide local data: the encrypted store, the sync engine, and a revision that bumps after every change. */
import NetInfo from '@react-native-community/netinfo';
import { syncIsStale } from '@msingi/shared';
import * as Crypto from 'expo-crypto';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { transport } from './api';
import { META_LAST_SYNC, SyncEngine, type Entity, type RunSummary } from './sync/engine';
import { SqliteStore } from './sync/sqlite';

export const newId = () => Crypto.randomUUID();
const SYNC_EVERY_MS = 5 * 60_000;

export interface SyncStatus {
  running: boolean;
  lastSyncAt: number | null;
  stale: boolean;
  queued: number;
  rejected: number;
  conflicts: number;
  photos: number;
  last: RunSummary | null;
  error: string | null;
}

interface AppData {
  store: SqliteStore;
  rev: number;
  status: SyncStatus;
  syncNow: () => Promise<void>;
  save: (entity: Entity, data: Record<string, unknown> & { id: string }, baseVersion?: number | null) => Promise<void>;
  refresh: () => void;
}

/** Exported for component tests, which supply a fake store and status. */
export const Ctx = createContext<AppData | null>(null);

export function useData(): AppData {
  const v = useContext(Ctx);
  if (!v) throw new Error('useData outside DataProvider');
  return v;
}

/** Re-runs a local query whenever data changes. Screens read only local data, so they answer instantly offline. */
export function useLocal<T>(query: (s: SqliteStore) => Promise<T>, initial: T): T {
  const { store, rev } = useData();
  const [value, setValue] = useState<T>(initial);
  const q = useRef(query);
  q.current = query;
  useEffect(() => {
    let live = true;
    void q.current(store).then((v) => live && setValue(v));
    return () => {
      live = false;
    };
  }, [store, rev]);
  return value;
}

export function DataProvider({ children, onSignedOut }: { children: ReactNode; onSignedOut: () => void }) {
  const [store, setStore] = useState<SqliteStore | null>(null);
  const [rev, setRev] = useState(0);
  const [status, setStatus] = useState<SyncStatus>({ running: false, lastSyncAt: null, stale: false, queued: 0, rejected: 0, conflicts: 0, photos: 0, last: null, error: null });
  const engine = useMemo(() => (store ? new SyncEngine(store, transport, newId) : null), [store]);

  useEffect(() => {
    void SqliteStore.open().then(setStore);
  }, []);

  const recount = useCallback(async (s: SqliteStore, patch: Partial<SyncStatus> = {}) => {
    const n = await s.outboxCounts();
    const lastSyncAt = Number(await s.getMeta(META_LAST_SYNC)) || null;
    setStatus((p) => ({
      ...p,
      ...patch,
      lastSyncAt,
      stale: syncIsStale(lastSyncAt, Date.now()),
      queued: (n.queued ?? 0) + (n.pushing ?? 0),
      rejected: n.rejected ?? 0,
      conflicts: n.conflict ?? 0,
    }));
    const photos = await s.pendingPhotos();
    setStatus((p) => ({ ...p, photos }));
    setRev((r) => r + 1);
  }, []);

  const syncNow = useCallback(async () => {
    if (!store || !engine) return;
    setStatus((p) => ({ ...p, running: true, error: null }));
    try {
      const last = await engine.run();
      await recount(store, { running: false, last });
    } catch (err) {
      const code = (err as { code?: string }).code;
      await recount(store, { running: false, error: code ?? 'internal_error' });
      if (code === 'unauthenticated') onSignedOut();
    }
  }, [store, engine, recount, onSignedOut]);

  // Sync on open, every few minutes while open, when the app comes to the front, and when the network returns.
  useEffect(() => {
    if (!store) return;
    void syncNow();
    const timer = setInterval(() => void syncNow(), SYNC_EVERY_MS);
    const app = AppState.addEventListener('change', (s) => s === 'active' && void syncNow());
    const net = NetInfo.addEventListener((s) => s.isConnected && void syncNow());
    return () => {
      clearInterval(timer);
      app.remove();
      net();
    };
  }, [store, syncNow]);

  const save = useCallback(
    async (entity: Entity, data: Record<string, unknown> & { id: string }, baseVersion: number | null = null) => {
      if (!store) return;
      await store.queue(entity, data, baseVersion);
      await recount(store);
      void syncNow();
    },
    [store, recount, syncNow],
  );

  const refresh = useCallback(() => {
    if (store) void recount(store);
  }, [store, recount]);

  if (!store) return null;
  return <Ctx.Provider value={{ store, rev, status, syncNow, save, refresh }}>{children}</Ctx.Provider>;
}
