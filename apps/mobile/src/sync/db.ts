/** Phone builds: SQLCipher via expo-sqlite. The browser preview gets `db.web.ts` instead (Metro picks it by platform). */
export { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
