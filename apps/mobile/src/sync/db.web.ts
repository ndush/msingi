/**
 * DEV-ONLY browser preview of the field app. expo-sqlite has no web build in SDK 52, so the same SQL runs on
 * sql.js (SQLite compiled to plain JavaScript). Not encrypted: `PRAGMA key` is ignored here. The database is
 * copied to sessionStorage after each write so a reload keeps unsent logs; it is gone when the tab closes.
 */
import initSqlJs, { type Database, type SqlValue } from 'sql.js/dist/sql-asm.js';
import type { SQLiteDatabase } from 'expo-sqlite';

const SAVE_KEY = 'msingi.preview.db';

interface PreviewDb {
  execAsync(sql: string): Promise<void>;
  getAllAsync<T>(sql: string, ...params: SqlValue[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...params: SqlValue[]): Promise<T | null>;
  runAsync(sql: string, ...params: SqlValue[]): Promise<{ changes: number; lastInsertRowId: number }>;
  withExclusiveTransactionAsync(task: (tx: PreviewDb) => Promise<void>): Promise<void>;
}

function wrap(db: Database): PreviewDb {
  // sql.js export() closes and reopens the database, which would drop an open transaction: never save inside one.
  let inTx = false;
  const save = () => { if (!inTx) sessionStorage.setItem(SAVE_KEY, btoa(String.fromCharCode(...db.export()))); };
  const all = <T>(sql: string, params: SqlValue[]): T[] => {
    const stmt = db.prepare(sql);
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) rows.push(stmt.getAsObject() as T);
    stmt.free();
    return rows;
  };
  const api: PreviewDb = {
    execAsync: async (sql: string) => { db.exec(sql); save(); },
    getAllAsync: async <T>(sql: string, ...params: SqlValue[]) => all<T>(sql, params),
    getFirstAsync: async <T>(sql: string, ...params: SqlValue[]) => all<T>(sql, params)[0] ?? null,
    runAsync: async (sql: string, ...params: SqlValue[]) => { db.run(sql, params); save(); return { changes: db.getRowsModified(), lastInsertRowId: 0 }; },
    // One connection and no concurrency in a browser tab, so a plain transaction is already exclusive.
    withExclusiveTransactionAsync: async (task) => {
      db.exec('BEGIN');
      inTx = true;
      try { await task(api); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } finally { inTx = false; }
      save();
    },
  };
  return api;
}

export type { SQLiteDatabase };
export async function openDatabaseAsync(_name: string): Promise<SQLiteDatabase> {
  const SQL = await initSqlJs();
  const saved = sessionStorage.getItem(SAVE_KEY);
  const db = new SQL.Database(saved ? Uint8Array.from(atob(saved), (c) => c.charCodeAt(0)) : undefined);
  return wrap(db) as unknown as SQLiteDatabase;
}
