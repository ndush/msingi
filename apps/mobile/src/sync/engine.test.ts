import type { SyncResult } from '@msingi/shared';
import { describe, expect, it } from 'vitest';
import { HttpError, META_LAST_SYNC, META_TOKEN, NetworkError, SyncEngine, type LocalStore, type OutboxItem, type OutboxPatch, type PhotoJob, type PullResponse, type Transport } from './engine';

class MemoryStore implements LocalStore {
  outbox = new Map<string, OutboxItem>();
  photos = new Map<string, PhotoJob>();
  meta = new Map<string, string>();
  pulls: PullResponse[] = [];
  async dueOutbox(now: number, limit: number) {
    return [...this.outbox.values()].filter((i) => (i.state === 'queued' || i.state === 'pushing') && i.nextAt <= now).slice(0, limit);
  }
  async getOutbox(ids: string[]) {
    return ids.flatMap((id) => this.outbox.get(id) ?? []);
  }
  async markOutbox(id: string, rev: number, patch: OutboxPatch) {
    const cur = this.outbox.get(id);
    if (!cur) return;
    this.outbox.set(id, cur.rev === rev ? { ...cur, ...patch } : { ...cur, ...patch, state: 'queued', nextAt: 0 });
  }
  async duePhotos(now: number) {
    return [...this.photos.values()].filter((j) => j.step !== 'done' && j.step !== 'rejected' && j.nextAt <= now);
  }
  async savePhoto(j: PhotoJob) {
    this.photos.set(j.id, j);
  }
  async applyPull(p: PullResponse) {
    this.pulls.push(p);
  }
  async getMeta(k: string) {
    return this.meta.get(k) ?? null;
  }
  async setMeta(k: string, v: string) {
    this.meta.set(k, v);
  }
  queue(id: string, extra: Partial<OutboxItem> = {}) {
    this.outbox.set(id, { id, entity: 'daily_log', baseVersion: null, data: { id }, state: 'queued', attempts: 0, nextAt: 0, error: null, server: null, rev: 1, ...extra });
  }
}

const emptyPull: PullResponse = { token: '5.100', more: false, changes: {}, stock: [] };

function fakeTransport(over: Partial<Transport> = {}): Transport & { keys: string[] } {
  const keys: string[] = [];
  return {
    keys,
    push: async (records, key) => {
      keys.push(key);
      return { results: records.map((r) => ({ entity: r.entity, id: (r.data as { id: string }).id, status: 'accepted', rowVersion: 7 }) as SyncResult) };
    },
    pull: async () => emptyPull,
    registerPhoto: async () => ({ uploadStatus: 'pending', upload: { url: 'u', fields: {} } }),
    uploadPhoto: async () => undefined,
    confirmPhoto: async () => ({ uploadStatus: 'uploaded' }),
    ...over,
  };
}

let n = 0;
const ids = () => `key-${++n}`;

describe('SyncEngine push', () => {
  it('pushes queued records, marks them synced with the server version, then pulls', async () => {
    const store = new MemoryStore();
    store.queue('a');
    const s = await new SyncEngine(store, fakeTransport(), ids, () => 1000).run();
    expect(s).toMatchObject({ pushed: 1, offline: false });
    expect(store.outbox.get('a')).toMatchObject({ state: 'synced', baseVersion: 7, error: null });
    expect(store.meta.get(META_TOKEN)).toBe('5.100');
    expect(store.meta.get(META_LAST_SYNC)).toBe('1000');
    expect(store.meta.get('sync.inflight')).toBe('');
  });

  it('goes back to the queue with backoff when offline, and retries the same batch with the same key', async () => {
    const store = new MemoryStore();
    store.queue('a');
    let fail = true;
    const t = fakeTransport();
    const push = t.push;
    t.push = async (r, k) => {
      t.keys.push(k);
      if (fail) throw new NetworkError('offline');
      return push(r, k);
    };
    let now = 0;
    const engine = new SyncEngine(store, t, ids, () => now);
    expect((await engine.run()).offline).toBe(true);
    expect(store.outbox.get('a')).toMatchObject({ state: 'queued', attempts: 1, nextAt: 10_000 });
    store.queue('b'); // a new record arrives while backing off
    now = 5_000;
    await engine.run();
    expect(t.keys).toHaveLength(1); // the in-flight batch waits for its backoff; nothing else jumps in under a new key
    fail = false;
    now = 20_000;
    await engine.run();
    expect(t.keys[1]).toBe(t.keys[0]);
    expect(store.outbox.get('a')?.state).toBe('synced');
    expect(store.outbox.get('b')?.state).toBe('synced');
  });

  it('starts a fresh batch when the server says the key was used for different data', async () => {
    const store = new MemoryStore();
    store.queue('a');
    store.meta.set('sync.inflight', JSON.stringify({ key: 'old', ids: ['a'] }));
    const t = fakeTransport();
    const push = t.push;
    t.push = async (r, k) => {
      if (k === 'old') throw new HttpError(409, 'conflict', 'key reused');
      return push(r, k);
    };
    await new SyncEngine(store, t, ids, () => 0).run();
    expect(store.outbox.get('a')?.state).toBe('synced');
  });

  it('keeps conflicts with the server copy, and rejections with their code', async () => {
    const store = new MemoryStore();
    store.queue('c');
    store.queue('r');
    const t = fakeTransport({
      push: async () => ({
        results: [
          { entity: 'daily_log', id: 'c', status: 'conflict', server: { notes: 'office edit' } },
          { entity: 'daily_log', id: 'r', status: 'rejected', code: 'record_locked' },
        ],
      }),
    });
    const s = await new SyncEngine(store, t, ids, () => 0).run();
    expect(s).toMatchObject({ conflicts: 1, rejected: 1 });
    expect(store.outbox.get('c')).toMatchObject({ state: 'conflict', server: { notes: 'office edit' } });
    expect(store.outbox.get('r')).toMatchObject({ state: 'rejected', error: 'record_locked' });
  });

  it('a rejection after part of the record was applied keeps the new server version', async () => {
    const store = new MemoryStore();
    store.queue('r', { baseVersion: 9 });
    const t = fakeTransport({ push: async () => ({ results: [{ entity: 'daily_log', id: 'r', status: 'rejected', code: 'validation_failed', rowVersion: 10 }] }) });
    await new SyncEngine(store, t, ids, () => 0).run();
    expect(store.outbox.get('r')).toMatchObject({ state: 'rejected', baseVersion: 10 });
  });

  it('never marks an edit made during the push as synced', async () => {
    const store = new MemoryStore();
    store.queue('a');
    const t = fakeTransport();
    const push = t.push;
    t.push = async (r, k) => {
      const cur = store.outbox.get('a');
      if (cur) store.outbox.set('a', { ...cur, data: { id: 'a', notes: 'newer' }, rev: 2 });
      return push(r, k);
    };
    let pushes = 0;
    const counting = { ...t, push: async (r: Parameters<Transport['push']>[0], k: string) => { pushes += 1; return pushes === 1 ? t.push(r, k) : push(r, k); } };
    await new SyncEngine(store, counting, ids, () => 0).run();
    expect(pushes).toBe(2); // the newer data went out in a second batch of the same run
    expect(store.outbox.get('a')).toMatchObject({ state: 'synced', data: { notes: 'newer' } });
  });

  it('retries a record the server did not answer for', async () => {
    const store = new MemoryStore();
    store.queue('a');
    await new SyncEngine(store, fakeTransport({ push: async () => ({ results: [] }) }), ids, () => 0).run();
    expect(store.outbox.get('a')).toMatchObject({ state: 'queued', attempts: 1 });
  });

  it('treats a server error as offline and other errors as real failures', async () => {
    const store = new MemoryStore();
    store.queue('a');
    expect((await new SyncEngine(store, fakeTransport({ push: async () => { throw new HttpError(503, 'internal_error', 'down'); } }), ids, () => 0).run()).offline).toBe(true);
    const store2 = new MemoryStore();
    store2.queue('a');
    await expect(new SyncEngine(store2, fakeTransport({ push: async () => { throw new HttpError(401, 'unauthenticated', 'sign in'); } }), ids, () => 0).run()).rejects.toThrow('sign in');
  });

  it('fills gaps in thin server answers', async () => {
    const store = new MemoryStore();
    store.queue('a', { baseVersion: 3 });
    store.queue('c');
    store.queue('r');
    const t = fakeTransport({
      push: async () => ({
        results: [
          { entity: 'daily_log', id: 'a', status: 'accepted' },
          { entity: 'daily_log', id: 'c', status: 'conflict' },
          { entity: 'daily_log', id: 'r', status: 'rejected' },
        ],
      }),
    });
    await new SyncEngine(store, t, ids, () => 0).run();
    expect(store.outbox.get('a')).toMatchObject({ state: 'synced', baseVersion: 3 });
    expect(store.outbox.get('c')).toMatchObject({ state: 'conflict', server: null });
    expect(store.outbox.get('r')).toMatchObject({ state: 'rejected', error: 'rejected' });
    const odd = new MemoryStore();
    odd.queue('a');
    await new SyncEngine(odd, fakeTransport({ push: () => Promise.reject(new NetworkError()) }), ids, () => 0).run();
    expect(odd.outbox.get('a')?.error).toBe('');
    const thrown = new MemoryStore();
    thrown.queue('a');
    await expect(new SyncEngine(thrown, fakeTransport({ push: async () => { throw 'boom'; } }), ids, () => 0).run()).rejects.toBe('boom');
    expect(thrown.outbox.get('a')?.error).toBe('network');
  });

  it('shares one run between concurrent callers', async () => {
    const store = new MemoryStore();
    store.queue('a');
    const t = fakeTransport();
    const engine = new SyncEngine(store, t, ids, () => 0);
    await Promise.all([engine.run(), engine.run()]);
    expect(t.keys).toHaveLength(1);
  });
});

describe('SyncEngine photos', () => {
  it('lets the transport send photos between a log\'s content and its submit', async () => {
    const store = new MemoryStore();
    store.queue('log');
    store.photos.set('p', job());
    const order: string[] = [];
    const t = fakeTransport({
      push: async (records, _key, beforeSubmit) => {
        order.push('content');
        await beforeSubmit?.();
        order.push('submit');
        return { results: records.map((r) => ({ entity: r.entity, id: (r.data as { id: string }).id, status: 'accepted', rowVersion: 7 }) as SyncResult) };
      },
      uploadPhoto: async () => { order.push('photo'); },
    });
    const s = await new SyncEngine(store, t, ids, () => 0).run();
    expect(order).toEqual(['content', 'photo', 'submit']);
    expect(s.photos).toBe(1);
  });

  const job = (over: Partial<PhotoJob> = {}): PhotoJob => ({ id: 'p', meta: { id: 'p', mime: 'image/jpeg' }, uri: 'file://p.jpg', step: 'register', attempts: 0, nextAt: 0, error: null, upload: null, ...over });

  it('registers, uploads and confirms', async () => {
    const store = new MemoryStore();
    store.photos.set('p', job());
    expect((await new SyncEngine(store, fakeTransport(), ids, () => 0).run()).photos).toBe(1);
    expect(store.photos.get('p')?.step).toBe('done');
  });

  it('resumes at the upload step after a dropped connection', async () => {
    const store = new MemoryStore();
    store.photos.set('p', job());
    let drop = true;
    let registers = 0;
    const t = fakeTransport({
      registerPhoto: async () => { registers += 1; return { uploadStatus: 'pending', upload: { url: 'u', fields: {} } }; },
      uploadPhoto: async () => { if (drop) throw new NetworkError('dropped'); },
    });
    let now = 0;
    const engine = new SyncEngine(store, t, ids, () => now);
    await engine.run();
    expect(store.photos.get('p')).toMatchObject({ step: 'upload', attempts: 1 });
    drop = false;
    now = 60_000;
    await engine.run();
    expect(store.photos.get('p')?.step).toBe('done');
    expect(registers).toBe(1);
  });

  it('marks an already-uploaded photo done, and a refused one rejected', async () => {
    const store = new MemoryStore();
    store.photos.set('p', job());
    store.photos.set('q', job({ id: 'q', step: 'confirm' }));
    store.photos.set('x', job({ id: 'x', meta: { id: 'x', mime: 'image/jpeg' } }));
    const t = fakeTransport({
      registerPhoto: async (m) => {
        if (m.id === 'x') throw new HttpError(400, 'validation_failed', 'bad file');
        return { uploadStatus: 'uploaded' };
      },
      confirmPhoto: async () => ({ uploadStatus: 'rejected' }),
    });
    await new SyncEngine(store, t, ids, () => 0).run();
    expect(store.photos.get('p')?.step).toBe('done');
    expect(store.photos.get('q')?.step).toBe('rejected');
    expect(store.photos.get('x')).toMatchObject({ step: 'rejected', error: 'bad file' });
  });

  it('marks a photo the server refused at registration as rejected', async () => {
    const store = new MemoryStore();
    store.photos.set('p', job());
    await new SyncEngine(store, fakeTransport({ registerPhoto: async () => ({ uploadStatus: 'rejected' }) }), ids, () => 0).run();
    expect(store.photos.get('p')?.step).toBe('rejected');
  });

  it('backs off a photo on a server error and keeps going', async () => {
    const store = new MemoryStore();
    store.photos.set('p', job());
    await new SyncEngine(store, fakeTransport({ registerPhoto: async () => { throw new HttpError(500, 'internal_error', 'oops'); } }), ids, () => 0).run();
    expect(store.photos.get('p')).toMatchObject({ step: 'register', attempts: 1, error: 'oops' });
  });
});

describe('SyncEngine pull', () => {
  it('pages until the server says there is no more, saving the token each page', async () => {
    const store = new MemoryStore();
    const pages: PullResponse[] = [
      { token: '10.5', more: true, changes: { workers: [{ id: 'w1' }, { id: 'w2' }] }, stock: [] },
      { token: '12.5', more: false, changes: { workers: [{ id: 'w3' }] }, stock: [] },
    ];
    const seen: (string | null)[] = [];
    const s = await new SyncEngine(store, fakeTransport({ pull: async (since) => { seen.push(since); return pages.shift() ?? emptyPull; } }), ids, () => 0).run();
    expect(seen).toEqual([null, '10.5']);
    expect(s.pulled).toBe(3);
    expect(store.meta.get(META_TOKEN)).toBe('12.5');
  });
});
