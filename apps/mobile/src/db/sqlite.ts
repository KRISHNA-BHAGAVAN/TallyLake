import * as SQLite from 'expo-sqlite';
import { SyncEntityType, SyncOperation } from '@tally-lake/contracts';

let dbInstance: SQLite.SQLiteDatabase | null = null;

export async function getLocalDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbInstance) {
    dbInstance = await SQLite.openDatabaseAsync('tallylake.db');
    await initDatabase(dbInstance);
  }
  return dbInstance;
}

export async function initDatabase(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS local_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT,
      address TEXT,
      email TEXT,
      notes TEXT,
      parent_customer_id TEXT,
      is_archived INTEGER DEFAULT 0,
      version INTEGER DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ledger_entries (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      entry_type TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT DEFAULT 'INR',
      occurred_at TEXT NOT NULL,
      due_date TEXT,
      description TEXT DEFAULT '',
      payment_method TEXT,
      reference TEXT,
      attachment_uri TEXT,
      status TEXT DEFAULT 'POSTED',
      reversal_of_id TEXT,
      reversal_reason TEXT,
      created_by_user_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      unallocated_amount_minor INTEGER NOT NULL,
      payment_date TEXT NOT NULL,
      payment_method TEXT DEFAULT 'CASH',
      reference TEXT,
      notes TEXT,
      created_by_user_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_allocations (
      id TEXT PRIMARY KEY,
      payment_id TEXT NOT NULL,
      business_id TEXT NOT NULL,
      sub_customer_id TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      allocated_by_user_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL,
      invoice_number TEXT NOT NULL,
      customer_id TEXT,
      customer_name TEXT NOT NULL,
      customer_phone TEXT,
      customer_address TEXT,
      customer_gstin TEXT,
      invoice_date TEXT NOT NULL,
      due_date TEXT,
      is_gst INTEGER DEFAULT 0,
      subtotal_minor INTEGER NOT NULL,
      tax_total_minor INTEGER DEFAULT 0,
      discount_total_minor INTEGER DEFAULT 0,
      grand_total_minor INTEGER NOT NULL,
      amount_paid_minor INTEGER DEFAULT 0,
      status TEXT DEFAULT 'ISSUED',
      notes TEXT,
      terms TEXT,
      created_by_user_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL,
      item_id TEXT,
      description TEXT NOT NULL,
      quantity REAL NOT NULL,
      unit TEXT DEFAULT 'piece',
      unit_price_minor INTEGER NOT NULL,
      discount_minor INTEGER DEFAULT 0,
      tax_rate_percent REAL DEFAULT 0,
      tax_amount_minor INTEGER DEFAULT 0,
      line_total_minor INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL,
      name TEXT NOT NULL,
      sku TEXT,
      category TEXT,
      unit TEXT DEFAULT 'piece',
      purchase_price_minor INTEGER DEFAULT 0,
      selling_price_minor INTEGER DEFAULT 0,
      opening_stock REAL DEFAULT 0,
      current_stock REAL DEFAULT 0,
      low_stock_threshold REAL DEFAULT 5,
      is_archived INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      movement_type TEXT NOT NULL,
      quantity_change REAL NOT NULL,
      reason TEXT DEFAULT '',
      reference_id TEXT,
      occurred_at TEXT NOT NULL,
      created_by_user_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_outbox (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      operation TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL,
      attempt_count INTEGER DEFAULT 0,
      last_error TEXT,
      sync_status TEXT DEFAULT 'PENDING'
    );
  `);
}

/**
 * Enqueue a mutation into the sync outbox
 */
export async function enqueueOutbox(
  entityType: SyncEntityType,
  entityId: string,
  operation: SyncOperation,
  payload: Record<string, unknown>
): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT INTO sync_outbox (id, entity_type, entity_id, operation, payload, created_at, attempt_count, sync_status)
     VALUES (?, ?, ?, ?, ?, ?, 0, 'PENDING')`,
    [
      crypto.randomUUID(),
      entityType,
      entityId,
      operation,
      JSON.stringify(payload),
      new Date().toISOString(),
    ]
  );
}

/**
 * Get pending sync outbox mutations
 */
export async function getPendingOutbox(limit = 50) {
  const db = await getLocalDb();
  return db.getAllAsync<{
    id: string;
    entity_type: SyncEntityType;
    entity_id: string;
    operation: SyncOperation;
    payload: string;
    created_at: string;
    attempt_count: number;
    sync_status: string;
  }>(`SELECT * FROM sync_outbox WHERE sync_status = 'PENDING' ORDER BY created_at ASC LIMIT ?`, [
    limit,
  ]);
}

/**
 * Mark mutations as synced
 */
export async function markOutboxSynced(ids: string[]) {
  if (ids.length === 0) return;
  const db = await getLocalDb();
  const placeholders = ids.map(() => '?').join(',');
  await db.runAsync(`DELETE FROM sync_outbox WHERE id IN (${placeholders})`, ids);
}
