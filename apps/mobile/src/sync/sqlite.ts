/**
 * Local database: SQLCipher-encrypted SQLite (key in the OS keystore). Pulled rows are stored as JSON
 * per entity; the outbox and photo queue hold what the phone has not sent yet.
 */
import * as Crypto from 'expo-crypto';
import * as SecureStore from '../secure';
import * as SQLite from './db';
import type { LocalStore, OutboxItem, OutboxPatch, PhotoJob, PullResponse } from './engine';

const KEY_NAME = 'msingi.dbkey';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS rows (entity TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (entity, id));
CREATE TABLE IF NOT EXISTS stock (store_id TEXT NOT NULL, material_id TEXT NOT NULL, balance REAL NOT NULL, PRIMARY KEY (store_id, material_id));
CREATE TABLE IF NOT EXISTS outbox (id TEXT PRIMARY KEY, entity TEXT NOT NULL, base_version INTEGER, data TEXT NOT NULL, state TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL DEFAULT 0, error TEXT, server TEXT, rev INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, meta TEXT NOT NULL, uri TEXT NOT NULL, step TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  next_at INTEGER NOT NULL DEFAULT 0, error TEXT, upload TEXT);
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
`;

/** Entities the phone writes; pulled copies must not overwrite unsent local edits of these. */
const OWN: Record<string, OutboxItem['entity']> = { daily_logs: 'daily_log', incidents: 'incident', issues: 'issue' };

interface OutboxRow { id: string; entity: OutboxItem['entity']; base_version: number | null; data: string; state: OutboxItem['state']; attempts: number; next_at: number; error: string | null; server: string | null; rev: number }
interface PhotoRow { id: string; meta: string; uri: string; step: PhotoJob['step']; attempts: number; next_at: number; error: string | null; upload: string | null }

const toItem = (r: OutboxRow): OutboxItem => ({
  id: r.id, entity: r.entity, baseVersion: r.base_version, data: JSON.parse(r.data) as Record<string, unknown>, state: r.state,
  attempts: r.attempts, nextAt: r.next_at, error: r.error, server: r.server ? (JSON.parse(r.server) as unknown) : null, rev: r.rev,
});
const toJob = (r: PhotoRow): PhotoJob => ({
  id: r.id, meta: JSON.parse(r.meta) as PhotoJob['meta'], uri: r.uri, step: r.step, attempts: r.attempts, nextAt: r.next_at, error: r.error,
  upload: r.upload ? (JSON.parse(r.upload) as PhotoJob['upload']) : null,
});

async function dbKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing) return existing;
  const bytes = await Crypto.getRandomBytesAsync(32);
  const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(KEY_NAME, key, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  return key;
}

export class SqliteStore implements LocalStore {
  private constructor(readonly db: SQLite.SQLiteDatabase) {}

  static async open(): Promise<SqliteStore> {
    const db = await SQLite.openDatabaseAsync('msingi.db');
    // Hex key, so no quoting issues; must be the first statement on the connection.
    await db.execAsync(`PRAGMA key = "x'${await dbKey()}'"; PRAGMA journal_mode = WAL; ${SCHEMA}`);
    return new SqliteStore(db);
  }

  /** Sign-out and remote wipe: nothing of the user's stays on the phone. */
  async wipe(): Promise<void> {
    await this.db.execAsync('DELETE FROM rows; DELETE FROM stock; DELETE FROM outbox; DELETE FROM photos; DELETE FROM meta;');
  }

  async dueOutbox(now: number, limit: number) {
    const rows = await this.db.getAllAsync<OutboxRow>(`SELECT * FROM outbox WHERE state IN ('queued','pushing') AND next_at <= ? ORDER BY updated_at LIMIT ?`, now, limit);
    return rows.map(toItem);
  }

  async getOutbox(ids: string[]) {
    if (ids.length === 0) return [];
    const rows = await this.db.getAllAsync<OutboxRow>(`SELECT * FROM outbox WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids);
    return rows.map(toItem);
  }

  async markOutbox(id: string, rev: number, p: OutboxPatch) {
    await this.db.withExclusiveTransactionAsync(async (tx) => {
      const cur = await tx.getFirstAsync<OutboxRow>('SELECT * FROM outbox WHERE id = ?', id);
      if (!cur) return;
      const edited = cur.rev !== rev;
      await tx.runAsync(
        'UPDATE outbox SET state = ?, attempts = ?, next_at = ?, error = ?, server = ?, base_version = ? WHERE id = ?',
        edited ? 'queued' : (p.state ?? cur.state),
        p.attempts ?? cur.attempts,
        edited ? 0 : (p.nextAt ?? cur.next_at),
        p.error === undefined ? cur.error : p.error,
        p.server === undefined ? cur.server : p.server === null ? null : JSON.stringify(p.server),
        p.baseVersion === undefined ? cur.base_version : p.baseVersion,
        id,
      );
    });
  }

  /** Local save (draft, submit, report). Bumps rev so an in-flight push result cannot mark this edit as sent. */
  async queue(entity: OutboxItem['entity'], data: Record<string, unknown> & { id: string }, baseVersion: number | null = null) {
    // A record already on the server (sent, then pulled back, so no longer in the outbox) is edited on top of the
    // pulled version. Without this a screen opened before the first send re-sends it as new, which is a conflict.
    const pulled = await this.db.getFirstAsync<{ data: string }>('SELECT data FROM rows WHERE id = ?', data.id);
    const version = baseVersion ?? (pulled ? ((JSON.parse(pulled.data) as { rowVersion?: number }).rowVersion ?? null) : null);
    await this.db.runAsync(
      `INSERT INTO outbox (id, entity, base_version, data, state, updated_at) VALUES (?, ?, ?, ?, 'queued', ?)
       ON CONFLICT (id) DO UPDATE SET data = excluded.data, base_version = coalesce(outbox.base_version, excluded.base_version), state = 'queued', next_at = 0, error = NULL, rev = outbox.rev + 1, updated_at = excluded.updated_at`,
      data.id, entity, version, JSON.stringify(data), Date.now(),
    );
  }

  /** "Keep the office version": drop the local edit and take the server copy. */
  async discard(id: string) {
    await this.db.runAsync('DELETE FROM outbox WHERE id = ?', id);
  }

  /** Counts only: the sync bar recounts after every save, so it must not parse every queued log. */
  async outboxCounts(): Promise<Partial<Record<OutboxItem['state'], number>>> {
    const rows = await this.db.getAllAsync<{ state: OutboxItem['state']; n: number }>('SELECT state, count(*) AS n FROM outbox GROUP BY state');
    return Object.fromEntries(rows.map((r) => [r.state, r.n]));
  }

  async outboxIn(states: OutboxItem['state'][]): Promise<OutboxItem[]> {
    const rows = await this.db.getAllAsync<OutboxRow>(`SELECT * FROM outbox WHERE state IN (${states.map(() => '?').join(',')}) ORDER BY updated_at DESC`, ...states);
    return rows.map(toItem);
  }

  /** The local copy of one site's log for one day, filtered in SQL instead of parsing every log in JS. */
  async localLog(siteId: string, date: string): Promise<OutboxItem | null> {
    const row = await this.db.getFirstAsync<OutboxRow>(
      `SELECT * FROM outbox WHERE entity = 'daily_log' AND json_extract(data, '$.siteId') = ? AND json_extract(data, '$.logDate') = ? ORDER BY updated_at DESC LIMIT 1`,
      siteId, date,
    );
    return row ? toItem(row) : null;
  }

  async duePhotos(now: number) {
    return (
      await this.db.getAllAsync<PhotoRow>(
        // A photo waits until the log, incident or issue it belongs to is on the server.
        `SELECT * FROM photos p WHERE step NOT IN ('done','rejected') AND next_at <= ?
           AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.state <> 'synced' AND o.id IN (json_extract(p.meta, '$.logId'), json_extract(p.meta, '$.refId')))`,
        now,
      )
    ).map(toJob);
  }

  async savePhoto(j: PhotoJob) {
    await this.db.runAsync(
      'INSERT OR REPLACE INTO photos (id, meta, uri, step, attempts, next_at, error, upload) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      j.id, JSON.stringify(j.meta), j.uri, j.step, j.attempts, j.nextAt, j.error, j.upload ? JSON.stringify(j.upload) : null,
    );
  }

  async pendingPhotos(): Promise<number> {
    return (await this.db.getFirstAsync<{ n: number }>(`SELECT count(*) AS n FROM photos WHERE step NOT IN ('done','rejected')`))?.n ?? 0;
  }

  async applyPull(p: PullResponse) {
    await this.db.withExclusiveTransactionAsync(async (tx) => {
      for (const [entity, rows] of Object.entries(p.changes)) {
        const own = OWN[entity];
        for (const row of rows) {
          const id = String(row.id);
          if (own) {
            const local = await tx.getFirstAsync<{ state: string }>('SELECT state FROM outbox WHERE id = ?', id);
            if (local && local.state !== 'synced' && local.state !== 'rejected') continue; // unsent edit wins locally
            // Keep the outbox's base version current, so the next local edit is not a false conflict.
            if (local) await tx.runAsync('UPDATE outbox SET base_version = ?, data = ? WHERE id = ?', Number(row.rowVersion), JSON.stringify(row), id);
          }
          await tx.runAsync('INSERT OR REPLACE INTO rows (entity, id, data) VALUES (?, ?, ?)', entity, id, JSON.stringify(row));
        }
      }
      // Sent records whose server copy is now on the phone are done: without this the outbox grows by a log a day forever.
      await tx.runAsync(`DELETE FROM outbox WHERE state = 'synced' AND id IN (SELECT id FROM rows)`);
      await tx.runAsync('DELETE FROM stock');
      for (const s of p.stock) await tx.runAsync('INSERT INTO stock (store_id, material_id, balance) VALUES (?, ?, ?)', s.storeId, s.materialId, s.balance);
    });
  }

  async getMeta(k: string) {
    return (await this.db.getFirstAsync<{ v: string }>('SELECT v FROM meta WHERE k = ?', k))?.v ?? null;
  }

  async setMeta(k: string, v: string) {
    await this.db.runAsync('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)', k, v);
  }

  async list<T>(entity: string): Promise<T[]> {
    return (await this.db.getAllAsync<{ data: string }>('SELECT data FROM rows WHERE entity = ?', entity)).map((r) => JSON.parse(r.data) as T);
  }

  async stock(storeId: string): Promise<{ materialId: string; balance: number }[]> {
    return this.db.getAllAsync('SELECT material_id AS materialId, balance FROM stock WHERE store_id = ?', storeId);
  }
}
