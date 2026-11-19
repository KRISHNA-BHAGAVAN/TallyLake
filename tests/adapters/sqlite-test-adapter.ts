import { DatabaseSync } from 'node:sqlite';

/**
 * SQLiteDatabase adapter wrapping Node.js v24 native node:sqlite DatabaseSync
 * matching the expo-sqlite SQLiteDatabase interface.
 */
export class SQLiteDatabase {
  private _db: DatabaseSync;
  private _txDepth = 0;

  constructor(db: DatabaseSync) {
    this._db = db;
  }

  get nativeDb(): DatabaseSync {
    return this._db;
  }

  private _flattenParams(params: any[]): any[] {
    if (params.length === 1 && Array.isArray(params[0])) {
      return params[0];
    }
    return params;
  }

  async execAsync(source: string): Promise<void> {
    this._db.exec(source);
  }

  async runAsync(
    source: string,
    ...params: any[]
  ): Promise<{ changes: number; lastInsertRowId: number }> {
    const flat = this._flattenParams(params);
    const stmt = this._db.prepare(source);
    const result = stmt.run(...flat);
    return {
      changes: Number(result.changes),
      lastInsertRowId: Number(result.lastInsertRowid),
    };
  }

  async getFirstAsync<T = any>(source: string, ...params: any[]): Promise<T | null> {
    const flat = this._flattenParams(params);
    const stmt = this._db.prepare(source);
    const result = stmt.get(...flat);
    return (result as T) ?? null;
  }

  async getAllAsync<T = any>(source: string, ...params: any[]): Promise<T[]> {
    const flat = this._flattenParams(params);
    const stmt = this._db.prepare(source);
    const result = stmt.all(...flat);
    return result as T[];
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    if (this._txDepth === 0) {
      this._db.exec('BEGIN IMMEDIATE;');
    } else {
      this._db.exec(`SAVEPOINT sp_${this._txDepth};`);
    }
    this._txDepth++;

    try {
      await task();
      this._txDepth--;
      if (this._txDepth === 0) {
        this._db.exec('COMMIT;');
      } else {
        this._db.exec(`RELEASE SAVEPOINT sp_${this._txDepth};`);
      }
    } catch (err) {
      this._txDepth--;
      if (this._txDepth === 0) {
        try {
          this._db.exec('ROLLBACK;');
        } catch {
          // ignore rollback error if already closed
        }
      } else {
        try {
          this._db.exec(`ROLLBACK TO SAVEPOINT sp_${this._txDepth};`);
        } catch {
          // ignore savepoint rollback error
        }
      }
      throw err;
    }
  }

  async closeAsync(): Promise<void> {
    this._db.close();
  }
}

let currentDb: SQLiteDatabase | null = null;

export async function openDatabaseAsync(databaseName = ':memory:'): Promise<SQLiteDatabase> {
  if (!currentDb) {
    const native = new DatabaseSync(databaseName === 'tallylake.db' ? ':memory:' : databaseName);
    currentDb = new SQLiteDatabase(native);
  }
  return currentDb;
}

export function resetTestDb(): SQLiteDatabase {
  if (currentDb) {
    try {
      currentDb.closeAsync();
    } catch {
      // ignore
    }
  }
  const native = new DatabaseSync(':memory:');
  currentDb = new SQLiteDatabase(native);
  return currentDb;
}

export function getActiveTestDb(): SQLiteDatabase | null {
  return currentDb;
}
