import * as SQLite from 'expo-sqlite';
import { SyncEntityType, SyncOperation } from '@tally-lake/contracts';
import { generateUUID } from '../utils/uuid';

let dbInstance: SQLite.SQLiteDatabase | null = null;

export async function getLocalDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbInstance) {
    dbInstance = await SQLite.openDatabaseAsync('tallylake.db');
    await initDatabase(dbInstance);
  }
  return dbInstance;
}

export function resetDbInstance(): void {
  dbInstance = null;
}

/**
 * Safely add a column to an SQLite table idempotently without throwing duplicate column errors.
 */
async function safeAddColumn(
  db: SQLite.SQLiteDatabase,
  table: string,
  column: string,
  typeDef: string
): Promise<void> {
  try {
    const rawCols = await db.getAllAsync<any>(`PRAGMA table_info(${table});`);
    const existingCols = new Set(
      rawCols.map((col) => {
        if (!col) return '';
        if (typeof col.name === 'string') return col.name.toLowerCase();
        if (typeof col.NAME === 'string') return col.NAME.toLowerCase();
        if (Array.isArray(col) && typeof col[1] === 'string') return col[1].toLowerCase();
        const vals = Object.values(col);
        if (vals.length > 1 && typeof vals[1] === 'string') return String(vals[1]).toLowerCase();
        return '';
      })
    );

    if (!existingCols.has(column.toLowerCase())) {
      await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${typeDef};`);
    }
  } catch (err: any) {
    const errMsg = String(err?.message || err).toLowerCase();
    // Non-destructive: if column already exists or table doesn't exist, safely ignore
    if (
      errMsg.includes('duplicate column') ||
      errMsg.includes('already exists') ||
      errMsg.includes('no such table')
    ) {
      return;
    }
    throw err;
  }
}

export async function initDatabase(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS local_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS businesses (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      owner_name TEXT NOT NULL DEFAULT 'Business Owner',
      phone TEXT NOT NULL DEFAULT '',
      currency TEXT DEFAULT 'INR',
      default_language TEXT DEFAULT 'en',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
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
      opening_balance_type TEXT,
      building_number TEXT,
      area_locality TEXT,
      pincode TEXT,
      city TEXT,
      state TEXT,
      shipping_same_as_billing INTEGER DEFAULT 1,
      shipping_address TEXT,
      gstin TEXT,
      photo_uri TEXT,
      sms_language TEXT DEFAULT 'English',
      sms_enabled INTEGER DEFAULT 1,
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
      opening_balance_type TEXT,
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

    CREATE TABLE IF NOT EXISTS cash_transactions (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('IN', 'OUT', 'CASH_IN', 'CASH_OUT')),
      category TEXT NOT NULL,
      contact_name TEXT,
      notes TEXT,
      occurred_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      category TEXT NOT NULL,
      description TEXT,
      payment_method TEXT,
      attachment_uri TEXT,
      expense_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expense_categories (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL,
      name TEXT NOT NULL,
      is_default INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      local_file_path TEXT NOT NULL,
      file_key TEXT NOT NULL,
      file_name TEXT NOT NULL,
      content_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      status TEXT DEFAULT 'pending_upload',
      upload_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT,
      address TEXT,
      email TEXT,
      gstin TEXT,
      notes TEXT,
      opening_balance_minor INTEGER DEFAULT 0,
      opening_balance_type TEXT DEFAULT 'YOU_GOT',
      building_number TEXT,
      area_locality TEXT,
      pincode TEXT,
      city TEXT,
      state TEXT,
      shipping_same_as_billing INTEGER DEFAULT 1,
      shipping_address TEXT,
      photo_uri TEXT,
      sms_language TEXT DEFAULT 'English',
      sms_enabled INTEGER DEFAULT 1,
      is_archived INTEGER DEFAULT 0,
      version INTEGER DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS supplier_ledger_entries (
      id TEXT PRIMARY KEY,
      business_id TEXT NOT NULL,
      supplier_id TEXT NOT NULL,
      entry_type TEXT NOT NULL,
      opening_balance_type TEXT,
      amount_minor INTEGER NOT NULL,
      currency TEXT DEFAULT 'INR',
      occurred_at TEXT NOT NULL,
      transaction_date TEXT,
      due_date TEXT,
      description TEXT DEFAULT '',
      payment_method TEXT,
      reference TEXT,
      attachment_uri TEXT,
      attachments TEXT DEFAULT '[]',
      status TEXT DEFAULT 'POSTED',
      reversal_of_id TEXT,
      reversal_reason TEXT,
      created_by_user_id TEXT,
      is_synced INTEGER DEFAULT 0,
      version INTEGER DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  // Non-destructive migrations for existing pre-v2 databases:
  await safeAddColumn(db, 'ledger_entries', 'opening_balance_type', 'TEXT');

  await safeAddColumn(db, 'customers', 'opening_balance_type', 'TEXT');
  await safeAddColumn(db, 'customers', 'parent_customer_id', 'TEXT');
  await safeAddColumn(db, 'customers', 'building_number', 'TEXT');
  await safeAddColumn(db, 'customers', 'area_locality', 'TEXT');
  await safeAddColumn(db, 'customers', 'pincode', 'TEXT');
  await safeAddColumn(db, 'customers', 'city', 'TEXT');
  await safeAddColumn(db, 'customers', 'state', 'TEXT');
  await safeAddColumn(db, 'customers', 'shipping_same_as_billing', 'INTEGER DEFAULT 1');
  await safeAddColumn(db, 'customers', 'shipping_address', 'TEXT');
  await safeAddColumn(db, 'customers', 'gstin', 'TEXT');
  await safeAddColumn(db, 'customers', 'photo_uri', 'TEXT');
  await safeAddColumn(db, 'customers', 'sms_language', "TEXT DEFAULT 'English'");
  await safeAddColumn(db, 'customers', 'sms_enabled', 'INTEGER DEFAULT 1');

  // Book profile (business) fields. profile_dirty = 1 means local edits not yet pushed to the cloud.
  await safeAddColumn(db, 'businesses', 'address', "TEXT DEFAULT ''");
  await safeAddColumn(db, 'businesses', 'address_building', 'TEXT');
  await safeAddColumn(db, 'businesses', 'address_area', 'TEXT');
  await safeAddColumn(db, 'businesses', 'pincode', 'TEXT');
  await safeAddColumn(db, 'businesses', 'business_category', 'TEXT');
  await safeAddColumn(db, 'businesses', 'business_type', 'TEXT');
  await safeAddColumn(db, 'businesses', 'gstin', 'TEXT');
  await safeAddColumn(db, 'businesses', 'bank_account_holder', 'TEXT');
  await safeAddColumn(db, 'businesses', 'bank_account_number', 'TEXT');
  await safeAddColumn(db, 'businesses', 'bank_ifsc', 'TEXT');
  await safeAddColumn(db, 'businesses', 'bank_name', 'TEXT');
  await safeAddColumn(db, 'businesses', 'logo_uri', 'TEXT');
  await safeAddColumn(db, 'businesses', 'profile_dirty', 'INTEGER DEFAULT 0');

  // Inventory v2: units, tax, photos. photo_status: PENDING_UPLOAD | PENDING_DELETE | SYNCED.
  // photo_local_key = remote key that photo_uri was downloaded from (null for a fresh local pick).
  await safeAddColumn(db, 'inventory_items', 'kind', "TEXT DEFAULT 'PRODUCT'");
  await safeAddColumn(db, 'inventory_items', 'secondary_unit', 'TEXT');
  await safeAddColumn(db, 'inventory_items', 'conversion_rate', 'REAL');
  await safeAddColumn(db, 'inventory_items', 'tax_included', 'INTEGER DEFAULT 1');
  await safeAddColumn(db, 'inventory_items', 'opening_stock_date', 'TEXT');
  await safeAddColumn(db, 'inventory_items', 'hsn_code', 'TEXT');
  await safeAddColumn(db, 'inventory_items', 'gst_option', 'TEXT');
  await safeAddColumn(db, 'inventory_items', 'gst_rate', 'REAL');
  await safeAddColumn(db, 'inventory_items', 'cess_rate', 'REAL');
  await safeAddColumn(db, 'inventory_items', 'photo_uri', 'TEXT');
  await safeAddColumn(db, 'inventory_items', 'photo_key', 'TEXT');
  await safeAddColumn(db, 'inventory_items', 'photo_local_key', 'TEXT');
  await safeAddColumn(db, 'inventory_items', 'photo_status', 'TEXT');
  await safeAddColumn(db, 'stock_movements', 'quantity', 'REAL');
  await safeAddColumn(db, 'stock_movements', 'unit', 'TEXT');
  await safeAddColumn(db, 'stock_movements', 'rate_minor', 'INTEGER');
  await safeAddColumn(db, 'businesses', 'logo_key', 'TEXT');
  await safeAddColumn(db, 'businesses', 'logo_local_key', 'TEXT');
  await safeAddColumn(db, 'businesses', 'logo_status', 'TEXT');

  // Non-destructive column migrations for suppliers and supplier_ledger_entries:
  await safeAddColumn(db, 'suppliers', 'gstin', 'TEXT');
  await safeAddColumn(db, 'suppliers', 'opening_balance_minor', 'INTEGER DEFAULT 0');
  await safeAddColumn(db, 'suppliers', 'opening_balance_type', "TEXT DEFAULT 'YOU_GOT'");
  await safeAddColumn(db, 'suppliers', 'building_number', 'TEXT');
  await safeAddColumn(db, 'suppliers', 'area_locality', 'TEXT');
  await safeAddColumn(db, 'suppliers', 'pincode', 'TEXT');
  await safeAddColumn(db, 'suppliers', 'city', 'TEXT');
  await safeAddColumn(db, 'suppliers', 'state', 'TEXT');
  await safeAddColumn(db, 'suppliers', 'shipping_same_as_billing', 'INTEGER DEFAULT 1');
  await safeAddColumn(db, 'suppliers', 'shipping_address', 'TEXT');
  await safeAddColumn(db, 'suppliers', 'photo_uri', 'TEXT');
  await safeAddColumn(db, 'suppliers', 'sms_language', "TEXT DEFAULT 'English'");
  await safeAddColumn(db, 'suppliers', 'sms_enabled', 'INTEGER DEFAULT 1');

  await safeAddColumn(db, 'supplier_ledger_entries', 'transaction_date', 'TEXT');
  await safeAddColumn(db, 'supplier_ledger_entries', 'attachments', "TEXT DEFAULT '[]'");
  await safeAddColumn(db, 'supplier_ledger_entries', 'is_synced', 'INTEGER DEFAULT 0');

  // Secondary indexes for performance & fast lookups
  await db.execAsync(`
    CREATE INDEX IF NOT EXISTS idx_customers_biz ON customers(business_id, is_archived);
    CREATE INDEX IF NOT EXISTS idx_customers_parent ON customers(parent_customer_id);
    CREATE INDEX IF NOT EXISTS idx_ledger_cust_date ON ledger_entries(customer_id, occurred_at);
    CREATE INDEX IF NOT EXISTS idx_ledger_biz_type_date ON ledger_entries(business_id, entry_type, occurred_at);
    CREATE INDEX IF NOT EXISTS idx_payments_cust_date ON payments(customer_id, payment_date);
    CREATE INDEX IF NOT EXISTS idx_payment_alloc_payment ON payment_allocations(payment_id);
    CREATE INDEX IF NOT EXISTS idx_cash_tx_biz_date ON cash_transactions(business_id, occurred_at);
    CREATE INDEX IF NOT EXISTS idx_expenses_biz_date ON expenses(business_id, expense_date);
    CREATE INDEX IF NOT EXISTS idx_expenses_biz_cat ON expenses(business_id, category);
    CREATE INDEX IF NOT EXISTS idx_sync_outbox_status ON sync_outbox(sync_status);
    CREATE INDEX IF NOT EXISTS idx_attachments_entity ON attachments(entity_id);
    CREATE INDEX IF NOT EXISTS idx_attachments_status ON attachments(status);
    CREATE INDEX IF NOT EXISTS idx_inventory_items_biz ON inventory_items(business_id, is_archived);
    CREATE INDEX IF NOT EXISTS idx_stock_movements_item ON stock_movements(item_id, occurred_at);

    CREATE INDEX IF NOT EXISTS idx_suppliers_biz ON suppliers(business_id, is_archived);
    CREATE INDEX IF NOT EXISTS idx_supplier_ledger_supp_date ON supplier_ledger_entries(supplier_id, transaction_date);
    CREATE INDEX IF NOT EXISTS idx_supplier_ledger_supp_occurred ON supplier_ledger_entries(supplier_id, occurred_at);
    CREATE INDEX IF NOT EXISTS idx_supplier_ledger_biz_date ON supplier_ledger_entries(business_id, transaction_date);
    CREATE INDEX IF NOT EXISTS idx_supplier_ledger_synced ON supplier_ledger_entries(is_synced);
  `);

  // Version tracking: ensure user_version is bumped to 4 for Milestone M8
  const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  if ((versionRow?.user_version ?? 0) < 4) {
    await db.execAsync('PRAGMA user_version = 4;');
  }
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
      generateUUID(),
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
