/**
 * Phone-side sync engine (docs/ARCHITECTURE.md §6). No React Native imports: storage and network are
 * passed in, so the whole state machine runs under Vitest.
 *
 * One run: push due outbox records → upload due photos → pull changes until `more` is false.
 * Records move queued → pushing → synced | rejected | conflict via the shared `nextSyncState`.
 */
import { backoffMs, nextSyncState, type SyncResult, type SyncState } from '@msingi/shared';

export type Entity = 'daily_log' | 'incident' | 'issue';

export interface OutboxItem {
  id: string;
  entity: Entity;
  baseVersion: number | null;
  data: Record<string, unknown>;
  state: SyncState;
  attempts: number;
  nextAt: number;
  error: string | null;
  /** Server copy when the push came back as a conflict, for the "which version to keep" screen. */
  server: unknown;
  /** Bumped on every local edit. A push result only lands if nobody edited the record meanwhile. */
  rev: number;
}

export type OutboxPatch = Partial<Pick<OutboxItem, 'state' | 'attempts' | 'nextAt' | 'error' | 'server' | 'baseVersion'>>;

export type PhotoStep = 'register' | 'upload' | 'confirm' | 'done' | 'rejected';
export interface PhotoJob {
  id: string;
  meta: Record<string, unknown> & { mime: string };
  uri: string;
  step: PhotoStep;
  attempts: number;
  nextAt: number;
  error: string | null;
  upload: { url: string; fields: Record<string, string> } | null;
}

export interface PullResponse {
  token: string;
  more: boolean;
  changes: Record<string, Record<string, unknown>[]>;
  stock: { storeId: string; materialId: string; balance: number }[];
}

export interface LocalStore {
  /** Records in state queued or pushing (a push cut off by the app closing) whose nextAt has passed. */
  dueOutbox(now: number, limit: number): Promise<OutboxItem[]>;
  getOutbox(ids: string[]): Promise<OutboxItem[]>;
  /**
   * Updates sync fields only, never `data`. If the stored rev is no longer `rev` (edited during the push),
   * the store keeps the edit and sets state 'queued', nextAt 0, so the newer data goes out next.
   */
  markOutbox(id: string, rev: number, patch: OutboxPatch): Promise<void>;
  duePhotos(now: number): Promise<PhotoJob[]>;
  savePhoto(job: PhotoJob): Promise<void>;
  /** Writes pulled rows. Must skip rows that still have unsent local edits (state queued, pushing or conflict). */
  applyPull(p: PullResponse): Promise<void>;
  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;
}

/** Thrown by a transport when the request never got an HTTP answer (offline, timeout). */
export class NetworkError extends Error {}
/** Thrown by a transport for an HTTP error answer. */
export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export interface Transport {
  /** `beforeSubmit`: a transport that submits logs in a second step calls it in between, so photos (which need the
   *  log on the server) arrive before the submit (which needs them, e.g. for a work stoppage). */
  push(records: { entity: Entity; baseVersion: number | null; data: Record<string, unknown> }[], idempotencyKey: string, beforeSubmit?: () => Promise<void>): Promise<{ results: SyncResult[] }>;
  pull(since: string | null): Promise<PullResponse>;
  registerPhoto(meta: PhotoJob['meta']): Promise<{ uploadStatus: string; upload?: { url: string; fields: Record<string, string> } }>;
  uploadPhoto(uri: string, mime: string, upload: { url: string; fields: Record<string, string> }): Promise<void>;
  confirmPhoto(id: string): Promise<{ uploadStatus: string }>;
}

export interface RunSummary {
  pushed: number;
  rejected: number;
  conflicts: number;
  photos: number;
  pulled: number;
  offline: boolean;
}

const BATCH = 50;
const MAX_PULL_PAGES = 20;
export const META_TOKEN = 'sync.token';
export const META_LAST_SYNC = 'sync.lastAt';

const META_INFLIGHT = 'sync.inflight';

export class SyncEngine {
  private running: Promise<RunSummary> | null = null;

  constructor(
    private readonly store: LocalStore,
    private readonly transport: Transport,
    private readonly newId: () => string,
    private readonly now: () => number = Date.now,
  ) {}

  /** Concurrent callers share one run: a tap on "Sync now" during a timer run does not double-push. */
  run(): Promise<RunSummary> {
    this.running ??= this.runOnce().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async runOnce(): Promise<RunSummary> {
    const s: RunSummary = { pushed: 0, rejected: 0, conflicts: 0, photos: 0, pulled: 0, offline: false };
    try {
      await this.pushAll(s);
      await this.uploadPhotos(s);
      await this.pullAll(s);
      await this.store.setMeta(META_LAST_SYNC, String(this.now()));
    } catch (err) {
      if (!(err instanceof NetworkError)) throw err;
      s.offline = true;
    }
    return s;
  }

  /**
   * A batch keeps its idempotency key until the server answers. If the answer was lost, the exact same
   * batch is sent again with the same key, so the server replays its stored answer instead of seeing
   * a stale baseVersion and reporting a false conflict.
   */
  private async pushAll(s: RunSummary): Promise<void> {
    for (;;) {
      const inflight = JSON.parse((await this.store.getMeta(META_INFLIGHT)) || 'null') as { key: string; ids: string[] } | null;
      let items: OutboxItem[];
      let key: string;
      if (inflight) {
        items = (await this.store.getOutbox(inflight.ids)).filter((i) => i.state === 'queued' || i.state === 'pushing');
        if (items.some((i) => i.nextAt > this.now())) return; // still backing off
        key = inflight.key;
      } else {
        items = await this.store.dueOutbox(this.now(), BATCH);
        key = this.newId();
      }
      if (items.length === 0) {
        if (inflight) await this.store.setMeta(META_INFLIGHT, '');
        return;
      }
      await this.store.setMeta(META_INFLIGHT, JSON.stringify({ key, ids: items.map((i) => i.id) }));
      items = items.map((i) => (i.state === 'queued' ? { ...i, state: nextSyncState('queued', 'push_started') } : i));
      for (const i of items) await this.store.markOutbox(i.id, i.rev, { state: i.state });
      let results: SyncResult[];
      try {
        ({ results } = await this.transport.push(items.map((i) => ({ entity: i.entity, baseVersion: i.baseVersion, data: i.data })), key, () => this.uploadPhotos(s)));
      } catch (err) {
        if (err instanceof HttpError && err.status === 409) {
          // The key was used for other data (a record was edited between tries): start a fresh batch.
          await this.store.setMeta(META_INFLIGHT, '');
          for (const i of items) await this.store.markOutbox(i.id, i.rev, { state: nextSyncState('pushing', 'network_error') });
          continue;
        }
        // Nothing was decided: every record goes back in the queue with a backoff; the batch keeps its key.
        for (const i of items) await this.store.markOutbox(i.id, i.rev, this.retry(i, err));
        throw err instanceof HttpError && err.status >= 500 ? new NetworkError(err.message) : err;
      }
      await this.store.setMeta(META_INFLIGHT, '');
      for (const i of items) {
        const r = results.find((x) => x.id === i.id && x.entity === i.entity);
        await this.store.markOutbox(i.id, i.rev, this.apply(i, r, s));
      }
    }
  }

  private apply(i: OutboxItem, r: SyncResult | undefined, s: RunSummary): OutboxPatch {
    if (!r) return this.retry(i, new Error('The server did not answer for this record'));
    if (r.status === 'accepted') {
      s.pushed += 1;
      return { state: nextSyncState('pushing', 'accepted'), baseVersion: r.rowVersion ?? i.baseVersion, error: null, attempts: 0, server: null };
    }
    if (r.status === 'conflict') {
      s.conflicts += 1;
      return { state: nextSyncState('pushing', 'conflict'), server: r.server ?? null, error: 'conflict' };
    }
    s.rejected += 1;
    // Part of a record can be applied before the rest is refused (Spring: content saved, submit refused).
    return { state: nextSyncState('pushing', 'rejected'), error: r.code ?? 'rejected', baseVersion: r.rowVersion ?? i.baseVersion };
  }

  private retry(i: { attempts: number }, err: unknown): { state: SyncState; attempts: number; nextAt: number; error: string } {
    const attempts = i.attempts + 1;
    return { state: nextSyncState('pushing', 'network_error'), attempts, nextAt: this.now() + backoffMs(attempts), error: err instanceof Error ? err.message : 'network' };
  }

  private photoRetry(j: PhotoJob, err: unknown): PhotoJob {
    const attempts = j.attempts + 1;
    return { ...j, attempts, nextAt: this.now() + backoffMs(attempts), error: err instanceof Error ? err.message : 'network' };
  }

  /** register → upload → confirm. Each step is idempotent on the server, so any step can repeat after a drop. */
  private async uploadPhotos(s: RunSummary): Promise<void> {
    for (const job of await this.store.duePhotos(this.now())) {
      let j = job;
      try {
        if (j.step === 'register') {
          const r = await this.transport.registerPhoto(j.meta);
          j = r.upload ? { ...j, step: 'upload', upload: r.upload } : { ...j, step: r.uploadStatus === 'rejected' ? 'rejected' : 'done' };
        }
        if (j.step === 'upload' && j.upload) {
          await this.transport.uploadPhoto(j.uri, j.meta.mime, j.upload);
          j = { ...j, step: 'confirm' };
        }
        if (j.step === 'confirm') {
          const r = await this.transport.confirmPhoto(j.id);
          j = { ...j, step: r.uploadStatus === 'uploaded' ? 'done' : 'rejected' };
        }
        if (j.step === 'done') s.photos += 1;
        await this.store.savePhoto({ ...j, error: null, attempts: 0 });
      } catch (err) {
        if (err instanceof HttpError && err.status < 500 && err.code === 'validation_failed') {
          await this.store.savePhoto({ ...j, step: 'rejected', error: err.message });
          continue;
        }
        await this.store.savePhoto(this.photoRetry(j, err));
        if (err instanceof NetworkError) throw err;
      }
    }
  }

  private async pullAll(s: RunSummary): Promise<void> {
    for (let page = 0; page < MAX_PULL_PAGES; page += 1) {
      const p = await this.transport.pull(await this.store.getMeta(META_TOKEN));
      await this.store.applyPull(p);
      await this.store.setMeta(META_TOKEN, p.token);
      s.pulled += Object.values(p.changes).reduce((n, rows) => n + rows.length, 0);
      if (!p.more) return;
    }
  }
}
