import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetTestDb, openDatabaseAsync } from '../adapters/sqlite-test-adapter';
import {
  initDatabase,
  resetDbInstance,
  getLocalDb,
  getPendingOutbox,
} from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  getLocalCustomers,
  getLocalCustomerById,
  saveLocalLedgerEntry,
  getLocalLedger,
  updateCustomerAddress,
  updateCustomerProfile,
  deleteCustomer,
  convertCustomerToSupplier,
  convertSupplierToCustomer,
  getLocalSuppliers,
  getLocalSupplierById,
} from '../../apps/mobile/src/db/local-queries';
import type { Customer, StructuredAddress, LedgerEntry } from '../../packages/contracts/src';

describe('Milestone M8: Features F31, F32, F33, F34 — SQLite Address, Profile & Soft-Delete Persistence', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  describe('Suite 1: SQLite Schema & v4 Migration Invariants', () => {
    it('verifies PRAGMA user_version is bumped to 4 for Milestone M8', async () => {
      const db = await getLocalDb();
      const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
      assert.equal(versionRow?.user_version, 4);
    });

    it('verifies all 11 address and profile columns exist on customers table', async () => {
      const db = await getLocalDb();
      const columns = await db.getAllAsync<{ name: string; type: string }>(
        'PRAGMA table_info(customers);'
      );
      const colMap = new Map(columns.map((c) => [c.name, c.type]));

      assert.equal(colMap.get('building_number'), 'TEXT');
      assert.equal(colMap.get('area_locality'), 'TEXT');
      assert.equal(colMap.get('pincode'), 'TEXT');
      assert.equal(colMap.get('city'), 'TEXT');
      assert.equal(colMap.get('state'), 'TEXT');
      assert.equal(colMap.get('shipping_same_as_billing'), 'INTEGER');
      assert.equal(colMap.get('shipping_address'), 'TEXT');
      assert.equal(colMap.get('gstin'), 'TEXT');
      assert.equal(colMap.get('photo_uri'), 'TEXT');
      assert.equal(colMap.get('sms_language'), 'TEXT');
      assert.equal(colMap.get('sms_enabled'), 'INTEGER');
    });

    it('verifies all address and profile columns exist on suppliers table', async () => {
      const db = await getLocalDb();
      const columns = await db.getAllAsync<{ name: string; type: string }>(
        'PRAGMA table_info(suppliers);'
      );
      const colMap = new Map(columns.map((c) => [c.name, c.type]));

      assert.equal(colMap.get('building_number'), 'TEXT');
      assert.equal(colMap.get('area_locality'), 'TEXT');
      assert.equal(colMap.get('pincode'), 'TEXT');
      assert.equal(colMap.get('city'), 'TEXT');
      assert.equal(colMap.get('state'), 'TEXT');
      assert.equal(colMap.get('shipping_same_as_billing'), 'INTEGER');
      assert.equal(colMap.get('shipping_address'), 'TEXT');
      assert.equal(colMap.get('gstin'), 'TEXT');
      assert.equal(colMap.get('photo_uri'), 'TEXT');
      assert.equal(colMap.get('sms_language'), 'TEXT');
      assert.equal(colMap.get('sms_enabled'), 'INTEGER');
    });

    it('non-destructively migrates a v3 database adding all new columns while preserving records', async () => {
      resetDbInstance();
      const migrationDb = resetTestDb();

      // Seed a legacy v3 database
      await migrationDb.execAsync(`
        DROP TABLE IF EXISTS customers;
        DROP TABLE IF EXISTS suppliers;
        DROP TABLE IF EXISTS local_settings;

        CREATE TABLE customers (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL,
          name TEXT NOT NULL,
          phone TEXT,
          address TEXT,
          email TEXT,
          notes TEXT,
          parent_customer_id TEXT,
          opening_balance_type TEXT,
          is_archived INTEGER DEFAULT 0,
          version INTEGER DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE suppliers (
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
          is_archived INTEGER DEFAULT 0,
          version INTEGER DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        PRAGMA user_version = 3;

        INSERT INTO customers (id, business_id, name, address, created_at, updated_at)
        VALUES ('cust-legacy-1', 'biz-1', 'Legacy Kirana', 'Old Market Road', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z');
      `);

      // Run initDatabase to apply migrations
      await initDatabase(migrationDb);

      // Verify user_version bumped to 4
      const versionRow = await migrationDb.getFirstAsync<{ user_version: number }>(
        'PRAGMA user_version;'
      );
      assert.equal(versionRow?.user_version, 4);

      // Verify existing record is preserved
      const preserved = await migrationDb.getFirstAsync<any>(
        'SELECT * FROM customers WHERE id = ?;',
        ['cust-legacy-1']
      );
      assert.equal(preserved?.name, 'Legacy Kirana');
      assert.equal(preserved?.address, 'Old Market Road');
      assert.equal(preserved?.shipping_same_as_billing, 1);
      assert.equal(preserved?.sms_language, 'English');
      assert.equal(preserved?.sms_enabled, 1);
    });
  });

  describe('Suite 2: Customer Address Operations (updateCustomerAddress)', () => {
    it('updates customer structured address and updates legacy composite address column', async () => {
      const db = await getLocalDb();
      const customerId = 'cust-addr-1';

      const customer: Customer = {
        id: customerId,
        businessId,
        name: 'Ganesh General Store',
        phone: '+919876543210',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await saveLocalCustomer(db, customer);

      const addressData: StructuredAddress = {
        flatBuilding: 'D.no 102, prime castle',
        areaLocality: 'bachupally',
        pincode: '500090',
        city: 'Nizampet',
        state: 'Telangana',
        shippingSameAsBilling: true,
      };

      await updateCustomerAddress(db, customerId, addressData);

      // Query raw database row
      const row = await db.getFirstAsync<any>('SELECT * FROM customers WHERE id = ?', [customerId]);
      assert.equal(row.building_number, 'D.no 102, prime castle');
      assert.equal(row.area_locality, 'bachupally');
      assert.equal(row.pincode, '500090');
      assert.equal(row.city, 'Nizampet');
      assert.equal(row.state, 'Telangana');
      assert.equal(row.shipping_same_as_billing, 1);
      assert.equal(row.shipping_address, null);
      assert.equal(row.address, 'D.no 102, prime castle, bachupally, Nizampet, Telangana - 500090');

      // Query via getLocalCustomerById
      const loaded = await getLocalCustomerById(db, customerId);
      assert.equal(loaded?.buildingNumber, 'D.no 102, prime castle');
      assert.equal(loaded?.pincode, '500090');
      assert.equal(loaded?.shippingSameAsBilling, true);

      // Check sync outbox
      const outbox = await getPendingOutbox(10);
      const updateOutbox = outbox.find(
        (o) => o.entity_id === customerId && o.operation === 'UPDATE'
      );
      assert.ok(updateOutbox);
      const payload = JSON.parse(updateOutbox.payload);
      assert.equal(payload.buildingNumber, 'D.no 102, prime castle');
      assert.equal(payload.pincode, '500090');
      assert.equal(payload.shippingSameAsBilling, true);
    });

    it('updates customer address with custom shipping address when shippingSameAsBilling is false', async () => {
      const db = await getLocalDb();
      const customerId = 'cust-addr-2';

      const customer: Customer = {
        id: customerId,
        businessId,
        name: 'Sri Sai Traders',
        phone: '+919876543211',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await saveLocalCustomer(db, customer);

      const addressData: StructuredAddress = {
        flatBuilding: 'Shop 12, Main Road',
        areaLocality: 'Koti',
        pincode: '500001',
        city: 'Hyderabad',
        state: 'Telangana',
        shippingSameAsBilling: false,
        shippingAddress: 'Godown 5, Cherlapally, Hyderabad - 500051',
      };

      await updateCustomerAddress(db, customerId, addressData);

      const row = await db.getFirstAsync<any>('SELECT * FROM customers WHERE id = ?', [customerId]);
      assert.equal(row.shipping_same_as_billing, 0);
      assert.equal(row.shipping_address, 'Godown 5, Cherlapally, Hyderabad - 500051');

      const loaded = await getLocalCustomerById(db, customerId);
      assert.equal(loaded?.shippingSameAsBilling, false);
      assert.equal(loaded?.shippingAddress, 'Godown 5, Cherlapally, Hyderabad - 500051');
    });
  });

  describe('Suite 3: Customer Profile Operations (updateCustomerProfile)', () => {
    it('partially updates customer profile attributes without overwriting unchanged fields', async () => {
      const db = await getLocalDb();
      const customerId = 'cust-prof-1';

      const customer: Customer = {
        id: customerId,
        businessId,
        name: 'Amma Kirana',
        phone: '8555003505',
        address: 'Old Town',
        email: null,
        notes: 'Preferred customer',
        parentCustomerId: null,
        buildingNumber: 'Plot 10',
        areaLocality: 'Old Town',
        pincode: '500001',
        city: 'Hyderabad',
        state: 'Telangana',
        shippingSameAsBilling: true,
        gstin: null,
        photoUri: null,
        smsLanguage: 'English',
        smsEnabled: true,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await saveLocalCustomer(db, customer);

      // 1. Update only photoUri and GSTIN
      await updateCustomerProfile(db, customerId, {
        photoUri: 'file:///images/amma.jpg',
        gstin: '36AAAAA0000A1Z5',
      });

      let loaded = await getLocalCustomerById(db, customerId);
      assert.equal(loaded?.name, 'Amma Kirana'); // Unchanged
      assert.equal(loaded?.phone, '8555003505'); // Unchanged
      assert.equal(loaded?.buildingNumber, 'Plot 10'); // Unchanged
      assert.equal(loaded?.photoUri, 'file:///images/amma.jpg');
      assert.equal(loaded?.gstin, '36AAAAA0000A1Z5');
      assert.equal(loaded?.smsLanguage, 'English'); // Unchanged

      // 2. Update SMS language to Telugu
      await updateCustomerProfile(db, customerId, {
        smsLanguage: 'Telugu',
      });

      loaded = await getLocalCustomerById(db, customerId);
      assert.equal(loaded?.smsLanguage, 'Telugu');
      assert.equal(loaded?.photoUri, 'file:///images/amma.jpg');
      assert.equal(loaded?.gstin, '36AAAAA0000A1Z5');

      // 3. Update SMS toggle to disabled
      await updateCustomerProfile(db, customerId, {
        smsEnabled: false,
      });

      loaded = await getLocalCustomerById(db, customerId);
      assert.equal(loaded?.smsEnabled, false);
    });
  });

  describe('Suite 4: Customer Soft-Delete Operations (deleteCustomer)', () => {
    it('soft-deletes customer (is_archived = 1) and preserves ledger entries', async () => {
      const db = await getLocalDb();
      const customerId = 'cust-del-1';

      const customer: Customer = {
        id: customerId,
        businessId,
        name: 'Venkateswara Steels',
        phone: '9000011111',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await saveLocalCustomer(db, customer);

      // Add two ledger transactions
      const entry1: LedgerEntry = {
        id: 'entry-del-1',
        businessId,
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-11-10T10:00:00Z',
        dueDate: null,
        description: 'Steel rods',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-10T10:00:00Z',
        updatedAt: '2026-11-10T10:00:00Z',
      };
      const entry2: LedgerEntry = {
        id: 'entry-del-2',
        businessId,
        customerId,
        entryType: 'YOU_GOT',
        amountMinor: 20000,
        currency: 'INR',
        occurredAt: '2026-11-12T10:00:00Z',
        dueDate: null,
        description: 'Part payment',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-12T10:00:00Z',
        updatedAt: '2026-11-12T10:00:00Z',
      };
      await saveLocalLedgerEntry(db, entry1);
      await saveLocalLedgerEntry(db, entry2);

      // Perform soft delete
      await deleteCustomer(db, customerId);

      // 1. Verify customer row is archived
      const row = await db.getFirstAsync<any>('SELECT * FROM customers WHERE id = ?', [customerId]);
      assert.equal(row.is_archived, 1);

      // 2. Verify excluded from active getLocalCustomers
      const activeCustomers = await getLocalCustomers(db, businessId);
      assert.equal(
        activeCustomers.some((c) => c.id === customerId),
        false
      );

      // 3. Verify ledger entries are completely preserved in database
      const entries = await getLocalLedger(db, customerId);
      assert.equal(entries.length, 2);
      assert.equal(entries[0].amountMinor, 50000);
      assert.equal(entries[1].amountMinor, 20000);

      // 4. Verify sync outbox records update
      const outbox = await getPendingOutbox(10);
      const delOutbox = outbox.find((o) => o.entity_id === customerId && o.operation === 'UPDATE');
      assert.ok(delOutbox);
      assert.equal(JSON.parse(delOutbox.payload).isArchived, true);
    });

    it('rejects deleting a parent customer that has active sub-customers', async () => {
      const db = await getLocalDb();
      const parentId = 'parent-del-1';
      const subId = 'sub-del-1';

      const parent: Customer = {
        id: parentId,
        businessId,
        name: 'Parent Wholesale Org',
        phone: '9000022222',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const sub: Customer = {
        id: subId,
        businessId,
        name: 'Sub Branch 1',
        phone: '9000022223',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: parentId,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await saveLocalCustomer(db, parent);
      await saveLocalCustomer(db, sub);

      // Attempting to delete parent must fail
      await assert.rejects(async () => {
        await deleteCustomer(db, parentId);
      }, /Cannot delete customer with 1 active sub-customer/);

      // Verify parent was not archived
      const parentRow = await db.getFirstAsync<any>(
        'SELECT is_archived FROM customers WHERE id = ?',
        [parentId]
      );
      assert.equal(parentRow.is_archived, 0);

      // Archive sub-customer first
      await deleteCustomer(db, subId);

      // Now deleting parent must succeed
      await deleteCustomer(db, parentId);
      const parentRowAfter = await db.getFirstAsync<any>(
        'SELECT is_archived FROM customers WHERE id = ?',
        [parentId]
      );
      assert.equal(parentRowAfter.is_archived, 1);
    });
  });

  describe('Suite 5: Dual-Party Conversion Data Preservation (M8 Attributes)', () => {
    it('preserves all address, GSTIN, photoUri, and SMS settings during Customer -> Supplier -> Customer conversion', async () => {
      const db = await getLocalDb();
      const partyId = 'dual-party-m8-1';

      const customer: Customer = {
        id: partyId,
        businessId,
        name: 'Laxmi Electronics',
        phone: '9123456789',
        address: 'Shop 10, Chandni Chowk, Delhi - 110006',
        email: 'laxmi@shop.com',
        notes: 'Top dealer',
        parentCustomerId: null,
        buildingNumber: 'Shop 10',
        areaLocality: 'Chandni Chowk',
        pincode: '110006',
        city: 'Delhi',
        state: 'Delhi',
        shippingSameAsBilling: false,
        shippingAddress: 'Godown 4, Okhla Phase 2, Delhi - 110020',
        gstin: '07AAAAA0000A1Z5',
        photoUri: 'file:///data/laxmi.png',
        smsLanguage: 'Hindi',
        smsEnabled: true,
        isArchived: false,
        createdAt: '2026-11-01T10:00:00Z',
        updatedAt: '2026-11-01T10:00:00Z',
      };
      await saveLocalCustomer(db, customer);

      // Add a ledger entry
      const entry: LedgerEntry = {
        id: 'entry-dual-1',
        businessId,
        customerId: partyId,
        entryType: 'YOU_GAVE',
        amountMinor: 100000,
        currency: 'INR',
        occurredAt: '2026-11-05T10:00:00Z',
        dueDate: null,
        description: 'Sold 5 TV units',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-05T10:00:00Z',
        updatedAt: '2026-11-05T10:00:00Z',
      };
      await saveLocalLedgerEntry(db, entry);

      // Convert Customer -> Supplier
      const supplierId = await convertCustomerToSupplier(db, partyId);
      assert.equal(supplierId, partyId);

      // Verify supplier record has 100% address, GSTIN, photoUri, and SMS preferences
      const supplier = await getLocalSupplierById(db, partyId);
      assert.ok(supplier);
      assert.equal(supplier.name, 'Laxmi Electronics');
      assert.equal(supplier.buildingNumber, 'Shop 10');
      assert.equal(supplier.areaLocality, 'Chandni Chowk');
      assert.equal(supplier.pincode, '110006');
      assert.equal(supplier.city, 'Delhi');
      assert.equal(supplier.state, 'Delhi');
      assert.equal(supplier.shippingSameAsBilling, false);
      assert.equal(supplier.shippingAddress, 'Godown 4, Okhla Phase 2, Delhi - 110020');
      assert.equal(supplier.gstin, '07AAAAA0000A1Z5');
      assert.equal(supplier.photoUri, 'file:///data/laxmi.png');
      assert.equal(supplier.smsLanguage, 'Hindi');
      assert.equal(supplier.smsEnabled, true);

      // Convert Supplier -> Customer
      const convertedBackCustomerId = await convertSupplierToCustomer(db, partyId);
      assert.equal(convertedBackCustomerId, partyId);

      // Verify customer record has 100% address, GSTIN, photoUri, and SMS preferences intact
      const customerRestored = await getLocalCustomerById(db, partyId);
      assert.ok(customerRestored);
      assert.equal(customerRestored.name, 'Laxmi Electronics');
      assert.equal(customerRestored.buildingNumber, 'Shop 10');
      assert.equal(customerRestored.areaLocality, 'Chandni Chowk');
      assert.equal(customerRestored.pincode, '110006');
      assert.equal(customerRestored.city, 'Delhi');
      assert.equal(customerRestored.state, 'Delhi');
      assert.equal(customerRestored.shippingSameAsBilling, false);
      assert.equal(customerRestored.shippingAddress, 'Godown 4, Okhla Phase 2, Delhi - 110020');
      assert.equal(customerRestored.gstin, '07AAAAA0000A1Z5');
      assert.equal(customerRestored.photoUri, 'file:///data/laxmi.png');
      assert.equal(customerRestored.smsLanguage, 'Hindi');
      assert.equal(customerRestored.smsEnabled, true);
    });
  });
});
