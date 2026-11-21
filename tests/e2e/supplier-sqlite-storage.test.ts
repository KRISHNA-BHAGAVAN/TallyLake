import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import {
  initDatabase,
  resetDbInstance,
  getLocalDb,
  getPendingOutbox,
} from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalSupplier,
  getLocalSuppliers,
  getLocalSupplierById,
  saveLocalSupplierTransaction,
  getLocalSupplierLedger,
  getLocalDashboardMetrics,
  saveLocalCustomer,
  saveLocalLedgerEntry,
} from '../../apps/mobile/src/db/local-queries';
import { calculateSupplierBalance } from '../../packages/core/src';
import type {
  Supplier,
  SupplierLedgerEntry,
  Customer,
  LedgerEntry,
} from '../../packages/contracts/src';

describe('Milestone M7: Feature F29 — SQLite Supplier Storage Layer & Local Queries', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';
  const businessId2 = '22222222-2222-4222-8222-222222222222';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  describe('Suite 1: SQLite Schema & Migration Invariants', () => {
    it('creates suppliers and supplier_ledger_entries tables upon database initialization', async () => {
      const db = await getLocalDb();

      const tables = await db.getAllAsync<{ name: string }>(
        `SELECT name FROM sqlite_master WHERE type='table' AND name IN ('suppliers', 'supplier_ledger_entries') ORDER BY name ASC;`
      );

      assert.equal(tables.length, 2);
      assert.equal(tables[0].name, 'supplier_ledger_entries');
      assert.equal(tables[1].name, 'suppliers');
    });

    it('verifies suppliers table schema matches expected column names and data types', async () => {
      const db = await getLocalDb();

      const columns = await db.getAllAsync<{ name: string; type: string }>(
        `PRAGMA table_info(suppliers);`
      );
      const colMap = new Map(columns.map((c) => [c.name, c.type]));

      assert.equal(colMap.get('id'), 'TEXT');
      assert.equal(colMap.get('business_id'), 'TEXT');
      assert.equal(colMap.get('name'), 'TEXT');
      assert.equal(colMap.get('phone'), 'TEXT');
      assert.equal(colMap.get('address'), 'TEXT');
      assert.equal(colMap.get('email'), 'TEXT');
      assert.equal(colMap.get('gstin'), 'TEXT');
      assert.equal(colMap.get('notes'), 'TEXT');
      assert.equal(colMap.get('opening_balance_minor'), 'INTEGER');
      assert.equal(colMap.get('opening_balance_type'), 'TEXT');
      assert.equal(colMap.get('is_archived'), 'INTEGER');
      assert.equal(colMap.get('version'), 'INTEGER');
      assert.equal(colMap.get('created_at'), 'TEXT');
      assert.equal(colMap.get('updated_at'), 'TEXT');
    });

    it('verifies secondary indexes exist for suppliers and supplier ledger performance', async () => {
      const db = await getLocalDb();

      const indexes = await db.getAllAsync<{ name: string }>(
        `SELECT name FROM sqlite_master WHERE type='index' AND name IN (
          'idx_suppliers_biz',
          'idx_supplier_ledger_supp_date',
          'idx_supplier_ledger_biz_date',
          'idx_supplier_ledger_synced'
        );`
      );

      const idxNames = new Set(indexes.map((i) => i.name));
      assert.equal(idxNames.has('idx_suppliers_biz'), true);
      assert.equal(idxNames.has('idx_supplier_ledger_supp_date'), true);
      assert.equal(idxNames.has('idx_supplier_ledger_biz_date'), true);
      assert.equal(idxNames.has('idx_supplier_ledger_synced'), true);
    });

    it('verifies database version PRAGMA user_version is bumped to 3 or higher for Milestone M7', async () => {
      const db = await getLocalDb();
      const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
      assert.ok((versionRow?.user_version ?? 0) >= 3);
    });

    it('upgrades legacy v2 database non-destructively without destroying existing records', async () => {
      // Simulate existing database with user_version = 2
      resetDbInstance();
      const rawDb = resetTestDb();
      await rawDb.execAsync(`
        PRAGMA user_version = 2;
        CREATE TABLE IF NOT EXISTS customers (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL,
          name TEXT NOT NULL,
          is_archived INTEGER DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        INSERT INTO customers (id, business_id, name, is_archived, created_at, updated_at)
        VALUES ('cust-prev', 'biz-prev', 'Existing Customer', 0, '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z');
      `);

      // Run initDatabase on this v2 database
      await initDatabase(rawDb as any);

      // Check version bumped
      const versionRow = await rawDb.getFirstAsync<{ user_version: number }>(
        'PRAGMA user_version;'
      );
      assert.ok((versionRow?.user_version ?? 0) >= 3);

      // Verify existing customer is intact
      const custRow = await rawDb.getFirstAsync<{ id: string; name: string }>(
        `SELECT id, name FROM customers WHERE id = 'cust-prev';`
      );
      assert.equal(custRow?.name, 'Existing Customer');

      // Verify suppliers table is now present
      const suppTable = await rawDb.getFirstAsync<{ name: string }>(
        `SELECT name FROM sqlite_master WHERE type='table' AND name = 'suppliers';`
      );
      assert.equal(suppTable?.name, 'suppliers');
    });
  });

  describe('Suite 2: Supplier CRUD & Opening Balance Persistence', () => {
    it('saves a supplier with zero opening balance and retrieves by id', async () => {
      const db = await getLocalDb();

      const supplier: Supplier = {
        id: '11111111-2222-3333-4444-555555555555',
        businessId,
        name: 'Balaji Hardware & Paints',
        phone: '+919876501234',
        address: 'Wholesale Market, Hyderabad',
        email: 'balaji@example.com',
        gstin: '36AAAAA0000A1Z5',
        notes: 'Main cement & paint supplier',
        openingBalanceMinor: 0,
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        createdAt: '2026-11-10T10:00:00Z',
        updatedAt: '2026-11-10T10:00:00Z',
      };

      await saveLocalSupplier(db, supplier);

      const retrieved = await getLocalSupplierById(db, supplier.id);
      assert.ok(retrieved);
      assert.equal(retrieved.id, supplier.id);
      assert.equal(retrieved.name, 'Balaji Hardware & Paints');
      assert.equal(retrieved.phone, '+919876501234');
      assert.equal(retrieved.gstin, '36AAAAA0000A1Z5');
      assert.equal(retrieved.openingBalanceMinor, 0);
      assert.equal(retrieved.isArchived, false);
    });

    it('automatically generates an OPENING_BALANCE ledger entry when openingBalanceMinor > 0', async () => {
      const db = await getLocalDb();

      const supplier: Supplier = {
        id: '22222222-3333-4444-5555-666666666666',
        businessId,
        name: 'Sri Krishna Steels',
        phone: '+919988776655',
        address: 'Industrial Area, Secunderabad',
        email: null,
        gstin: null,
        notes: 'Steel rebars and pipes',
        openingBalanceMinor: 500000, // ₹5,000 opening debt
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        createdAt: '2026-11-11T12:00:00Z',
        updatedAt: '2026-11-11T12:00:00Z',
      };

      await saveLocalSupplier(db, supplier);

      const ledger = await getLocalSupplierLedger(db, supplier.id);
      assert.equal(ledger.length, 1);
      assert.equal(ledger[0].entryType, 'OPENING_BALANCE');
      assert.equal(ledger[0].amountMinor, 500000);
      assert.equal(ledger[0].openingBalanceType, 'YOU_GOT');
      assert.equal(ledger[0].description, 'Opening Balance');
    });

    it('updates an existing supplier without destroying records or duplicate opening entries', async () => {
      const db = await getLocalDb();

      const supplier: Supplier = {
        id: '33333333-4444-5555-6666-777777777777',
        businessId,
        name: 'Venkateshwara Electricals',
        phone: '+919000111222',
        address: 'Troop Bazar',
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 200000,
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        createdAt: '2026-11-12T09:00:00Z',
        updatedAt: '2026-11-12T09:00:00Z',
      };

      await saveLocalSupplier(db, supplier);

      // Update phone and gstin
      const updatedSupplier: Supplier = {
        ...supplier,
        name: 'Venkateshwara Electricals Pvt Ltd',
        phone: '+919111222333',
        gstin: '36BBBBB1111B1Z2',
        notes: 'Updated contact person: Suresh',
        updatedAt: '2026-11-13T10:00:00Z',
      };

      await saveLocalSupplier(db, updatedSupplier);

      const retrieved = await getLocalSupplierById(db, supplier.id);
      assert.ok(retrieved);
      assert.equal(retrieved.name, 'Venkateshwara Electricals Pvt Ltd');
      assert.equal(retrieved.phone, '+919111222333');
      assert.equal(retrieved.gstin, '36BBBBB1111B1Z2');

      // Opening balance ledger entry must NOT be duplicated
      const ledger = await getLocalSupplierLedger(db, supplier.id);
      assert.equal(ledger.length, 1);
    });

    it('excludes soft-deleted (archived) suppliers from getLocalSuppliers', async () => {
      const db = await getLocalDb();

      const activeSupplier: Supplier = {
        id: '44444444-5555-6666-7777-888888888888',
        businessId,
        name: 'Active Supplier Co',
        phone: null,
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 0,
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        createdAt: '2026-11-10T00:00:00Z',
        updatedAt: '2026-11-10T00:00:00Z',
      };

      const archivedSupplier: Supplier = {
        id: '55555555-6666-7777-8888-999999999999',
        businessId,
        name: 'Archived Supplier Co',
        phone: null,
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 0,
        openingBalanceType: 'YOU_GOT',
        isArchived: true,
        createdAt: '2026-11-10T00:00:00Z',
        updatedAt: '2026-11-10T00:00:00Z',
      };

      await saveLocalSupplier(db, activeSupplier);
      await saveLocalSupplier(db, archivedSupplier);

      const list = await getLocalSuppliers(db, businessId);
      const names = list.map((s) => s.name);

      assert.equal(names.includes('Active Supplier Co'), true);
      assert.equal(names.includes('Archived Supplier Co'), false);
    });

    it('enqueues mutations into sync_outbox when saving a supplier', async () => {
      const db = await getLocalDb();

      const supplier: Supplier = {
        id: '66666666-7777-8888-9999-000000000000',
        businessId,
        name: 'Sync Test Supplier',
        phone: null,
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 0,
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        createdAt: '2026-11-10T00:00:00Z',
        updatedAt: '2026-11-10T00:00:00Z',
      };

      await saveLocalSupplier(db, supplier);

      const outbox = await getPendingOutbox(10);
      const supplierOutbox = outbox.find((o) => o.entity_id === supplier.id);
      assert.ok(supplierOutbox);
      assert.equal(supplierOutbox.entity_type, 'SUPPLIER');
      assert.equal(supplierOutbox.operation, 'INSERT');
    });
  });

  describe('Suite 3: Supplier Ledger Entries & Running Balances', () => {
    it('records YOU_GOT and YOU_GAVE transactions and retrieves them in chronological order', async () => {
      const db = await getLocalDb();

      const supplierId = '77777777-8888-9999-0000-111111111111';
      const supplier: Supplier = {
        id: supplierId,
        businessId,
        name: 'Tata Steel Distributor',
        phone: null,
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 0,
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      };
      await saveLocalSupplier(db, supplier);

      // Entry 1: YOU_GOT ₹12,000 (paise 1200000) on Nov 2
      const entry1: SupplierLedgerEntry = {
        id: 'e1-1111-1111-1111-111111111111',
        businessId,
        supplierId,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 1200000,
        currency: 'INR',
        occurredAt: '2026-11-02T10:00:00Z',
        dueDate: '2026-11-20',
        description: 'TMT 500D 10mm rebars',
        paymentMethod: null,
        reference: 'BILL-4001',
        attachmentUri: 'file:///data/bill4001.pdf',
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-02T10:00:00Z',
        updatedAt: '2026-11-02T10:00:00Z',
      };

      // Entry 2: YOU_GAVE ₹5,000 (paise 500000) on Nov 5
      const entry2: SupplierLedgerEntry = {
        id: 'e2-2222-2222-2222-222222222222',
        businessId,
        supplierId,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 500000,
        currency: 'INR',
        occurredAt: '2026-11-05T15:00:00Z',
        dueDate: null,
        description: 'Partial bank transfer',
        paymentMethod: 'BANK_TRANSFER',
        reference: 'UTR987654321',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-05T15:00:00Z',
        updatedAt: '2026-11-05T15:00:00Z',
      };

      // Save in reverse chronological order to verify query sorts correctly
      await saveLocalSupplierTransaction(db, entry2);
      await saveLocalSupplierTransaction(db, entry1);

      const ledger = await getLocalSupplierLedger(db, supplierId);
      assert.equal(ledger.length, 2);
      assert.equal(ledger[0].id, entry1.id);
      assert.equal(ledger[0].entryType, 'YOU_GOT');
      assert.equal(ledger[1].id, entry2.id);
      assert.equal(ledger[1].entryType, 'YOU_GAVE');

      // Verify balance calculation
      const balance = calculateSupplierBalance(ledger);
      assert.equal(balance.totalGotMinor, 1200000);
      assert.equal(balance.totalGaveMinor, 500000);
      assert.equal(balance.netBalanceMinor, 700000); // ₹7,000 payable
      assert.equal(balance.balanceType, 'PAYABLE');
    });

    it('correctly handles attachments JSON array and attachmentUri fields', async () => {
      const db = await getLocalDb();

      const supplierId = '88888888-9999-0000-1111-222222222222';
      const supplier: Supplier = {
        id: supplierId,
        businessId,
        name: 'Attach Supplier',
        phone: null,
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 0,
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      };
      await saveLocalSupplier(db, supplier);

      const entry: SupplierLedgerEntry = {
        id: 'e3-3333-3333-3333-333333333333',
        businessId,
        supplierId,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00Z',
        dueDate: null,
        description: 'Invoice with multiple attachments',
        paymentMethod: null,
        reference: null,
        attachmentUri: 'file:///data/photo1.jpg',
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      };
      (entry as any).attachments = ['file:///data/photo1.jpg', 'file:///data/photo2.jpg'];

      await saveLocalSupplierTransaction(db, entry);

      const ledger = await getLocalSupplierLedger(db, supplierId);
      assert.equal(ledger.length, 1);
      assert.equal(ledger[0].attachmentUri, 'file:///data/photo1.jpg');
      assert.ok(ledger[0].attachments);
      const parsed = JSON.parse(ledger[0].attachments);
      assert.deepEqual(parsed, ['file:///data/photo1.jpg', 'file:///data/photo2.jpg']);
    });
  });

  describe('Suite 4: Dashboard Metrics Integration (Real Dual-Party Aggregation)', () => {
    it('calculates genuine totalPayableMinor from active suppliers and separates from receivables', async () => {
      const db = await getLocalDb();

      // 1. Create a customer with receivable: Gave ₹10,000, Got ₹2,000 -> Net = +₹8,000 (800000 paise)
      const customer: Customer = {
        id: 'cust-dash-1',
        businessId,
        name: 'Retail Customer 1',
        phone: '+919000000001',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      };
      await saveLocalCustomer(db, customer);

      const custEntry: LedgerEntry = {
        id: 'cle-1',
        businessId,
        customerId: customer.id,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 800000,
        currency: 'INR',
        occurredAt: '2026-11-01T10:00:00Z',
        dueDate: null,
        description: 'Goods sold',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T10:00:00Z',
        updatedAt: '2026-11-01T10:00:00Z',
      };
      await saveLocalLedgerEntry(db, custEntry);

      // 2. Create 4 suppliers:
      // Supplier 1: ₹10,000 payable (YOU_GOT 1000000)
      const s1: Supplier = {
        id: 'supp-dash-1',
        businessId,
        name: 'Supplier 1',
        phone: null,
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 1000000, // ₹10,000 payable
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      };
      await saveLocalSupplier(db, s1);

      // Supplier 2: ₹15,000 payable (YOU_GOT 1500000)
      const s2: Supplier = {
        id: 'supp-dash-2',
        businessId,
        name: 'Supplier 2',
        phone: null,
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 1500000, // ₹15,000 payable
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      };
      await saveLocalSupplier(db, s2);

      // Supplier 3: -₹3,000 advance (YOU_GAVE 300000 - we overpaid supplier)
      const s3: Supplier = {
        id: 'supp-dash-3',
        businessId,
        name: 'Supplier 3 (Advance Deposit)',
        phone: null,
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 300000,
        openingBalanceType: 'YOU_GAVE', // Advance
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      };
      await saveLocalSupplier(db, s3);

      // Supplier 4: ₹8,000 payable but ARCHIVED
      const s4: Supplier = {
        id: 'supp-dash-4',
        businessId,
        name: 'Supplier 4 (Archived)',
        phone: null,
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 800000,
        openingBalanceType: 'YOU_GOT',
        isArchived: true,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      };
      await saveLocalSupplier(db, s4);

      // 3. Compute dashboard metrics
      const metrics = await getLocalDashboardMetrics(db, businessId);

      // Receivables must match customer debt: ₹8,000 (800000)
      assert.equal(metrics.totalReceivableMinor, 800000);

      // Payables must ONLY sum positive active supplier balances: S1 (10,000) + S2 (15,000) = 25,000 (2500000)
      // S3 (-3,000 advance) must NOT be included in totalPayableMinor
      // S4 (archived) must NOT be included
      assert.equal(metrics.totalPayableMinor, 2500000);
      assert.equal(metrics.totalSuppliers, 3);
      assert.equal(metrics.totalCustomers, 1);
    });

    it('enforces strict multi-tenant isolation between businesses', async () => {
      const db = await getLocalDb();

      // Business 1 supplier
      const sBiz1: Supplier = {
        id: 's-biz1',
        businessId,
        name: 'Biz1 Supplier',
        phone: null,
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 100000,
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      };
      await saveLocalSupplier(db, sBiz1);

      // Business 2 supplier
      const sBiz2: Supplier = {
        id: 's-biz2',
        businessId: businessId2,
        name: 'Biz2 Supplier',
        phone: null,
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 9900000,
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      };
      await saveLocalSupplier(db, sBiz2);

      const metricsBiz1 = await getLocalDashboardMetrics(db, businessId);
      assert.equal(metricsBiz1.totalPayableMinor, 100000);
      assert.equal(metricsBiz1.totalSuppliers, 1);

      const metricsBiz2 = await getLocalDashboardMetrics(db, businessId2);
      assert.equal(metricsBiz2.totalPayableMinor, 9900000);
      assert.equal(metricsBiz2.totalSuppliers, 1);
    });
  });
});
