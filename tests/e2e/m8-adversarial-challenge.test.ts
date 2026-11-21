import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SQLiteDatabase, resetTestDb } from '../adapters/sqlite-test-adapter';
import { Alert } from '../adapters/react-native-test-adapter';
import {
  initDatabase,
  resetDbInstance,
  getLocalDb,
  getPendingOutbox,
} from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  getLocalCustomerById,
  getLocalCustomers,
  saveLocalLedgerEntry,
  getLocalLedger,
  saveLocalSupplier,
  getLocalSupplierById,
  getLocalSuppliers,
  saveLocalSupplierTransaction,
  getLocalSupplierLedger,
  updateCustomerAddress,
  updateCustomerProfile,
  deleteCustomer,
  convertCustomerToSupplier,
  convertSupplierToCustomer,
} from '../../apps/mobile/src/db/local-queries';
import {
  validateAddressForm,
  AddressValidationInput,
} from '../../apps/mobile/src/utils/validation';
import {
  StructuredAddressSchema,
  formatStructuredAddress,
  type Customer,
  type Supplier,
  type LedgerEntry,
  type StructuredAddress,
} from '../../packages/contracts/src';

describe('Empirical Adversarial Challenge M8: SQLite v4 Persistence, Profile Actions & Conversion Modal', () => {
  const rootDir = process.cwd();
  const businessId = '77777777-7777-4777-8777-777777777777';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  // =========================================================================
  // Challenge 1: SQLite v4 Migration Idempotence & Cross-Version Upgrades
  // =========================================================================
  describe('Challenge 1: SQLite v4 Migration Idempotence & Cross-Version Upgrades', () => {
    it('MUST execute initDatabase multiple times consecutively without duplicate columns or schema crashes', async () => {
      const db = await getLocalDb();

      // Run initDatabase 5 times sequentially on an already initialized database
      for (let i = 0; i < 5; i++) {
        await initDatabase(db);
      }

      // Check user_version
      const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
      assert.strictEqual(versionRow?.user_version, 4, 'PRAGMA user_version must remain 4');

      // Verify column uniqueness on customers table
      const custCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(customers);');
      const custColNames = custCols.map((c) => c.name);
      const uniqueCustCols = new Set(custColNames);
      assert.strictEqual(
        custColNames.length,
        uniqueCustCols.size,
        'No duplicate columns allowed in customers table'
      );

      // Verify all 11 M8 columns exist exactly once
      const requiredColumns = [
        'building_number',
        'area_locality',
        'pincode',
        'city',
        'state',
        'shipping_same_as_billing',
        'shipping_address',
        'gstin',
        'photo_uri',
        'sms_language',
        'sms_enabled',
      ];
      for (const col of requiredColumns) {
        assert.ok(uniqueCustCols.has(col), `customers table must contain column: ${col}`);
      }

      // Verify column uniqueness on suppliers table
      const suppCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(suppliers);');
      const suppColNames = suppCols.map((c) => c.name);
      const uniqueSuppCols = new Set(suppColNames);
      assert.strictEqual(
        suppColNames.length,
        uniqueSuppCols.size,
        'No duplicate columns allowed in suppliers table'
      );
      for (const col of requiredColumns) {
        assert.ok(uniqueSuppCols.has(col), `suppliers table must contain column: ${col}`);
      }
    });

    it('MUST non-destructively migrate a legacy v1 database 3 times consecutively while preserving all existing customer data', async () => {
      const rawDb = new DatabaseSync(':memory:');
      const v1Db = new SQLiteDatabase(rawDb);

      // Construct legacy v1 schema (no suppliers, no cashbook, no expenses, no M8 columns)
      await v1Db.execAsync(`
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

        CREATE TABLE ledger_entries (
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

        PRAGMA user_version = 1;
      `);

      // Seed 3 existing customer records in v1
      await v1Db.runAsync(
        `INSERT INTO customers (id, business_id, name, phone, address, notes, created_at, updated_at)
         VALUES ('v1-cust-1', 'biz-v1', 'V1 Kirana Store', '+919876543210', 'Main Road, Guntur', 'Legacy notes 1', '2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z'),
                ('v1-cust-2', 'biz-v1', 'V1 Medicals', '+919876543211', 'Opp Police Station', 'Legacy notes 2', '2026-10-02T00:00:00Z', '2026-10-02T00:00:00Z'),
                ('v1-cust-3', 'biz-v1', 'V1 Hardware', NULL, NULL, NULL, '2026-10-03T00:00:00Z', '2026-10-03T00:00:00Z');`
      );

      // Run initDatabase 3 times consecutively on the v1 database
      await initDatabase(v1Db);
      await initDatabase(v1Db);
      await initDatabase(v1Db);

      // Verify PRAGMA user_version is bumped to 4
      const versionRow = await v1Db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
      assert.strictEqual(versionRow?.user_version, 4);

      // Verify all 3 records are completely preserved
      const c1 = await v1Db.getFirstAsync<any>('SELECT * FROM customers WHERE id = ?;', [
        'v1-cust-1',
      ]);
      assert.strictEqual(c1.name, 'V1 Kirana Store');
      assert.strictEqual(c1.phone, '+919876543210');
      assert.strictEqual(c1.address, 'Main Road, Guntur');
      assert.strictEqual(c1.notes, 'Legacy notes 1');
      assert.strictEqual(c1.shipping_same_as_billing, 1);
      assert.strictEqual(c1.sms_language, 'English');
      assert.strictEqual(c1.sms_enabled, 1);
      assert.strictEqual(c1.building_number, null);

      const c2 = await v1Db.getFirstAsync<any>('SELECT * FROM customers WHERE id = ?;', [
        'v1-cust-2',
      ]);
      assert.strictEqual(c2.name, 'V1 Medicals');
      assert.strictEqual(c2.phone, '+919876543211');

      const c3 = await v1Db.getFirstAsync<any>('SELECT * FROM customers WHERE id = ?;', [
        'v1-cust-3',
      ]);
      assert.strictEqual(c3.name, 'V1 Hardware');
      assert.strictEqual(c3.phone, null);

      // Verify suppliers table was created with all 11 columns
      const suppCols = await v1Db.getAllAsync<{ name: string }>('PRAGMA table_info(suppliers);');
      const suppNames = new Set(suppCols.map((c) => c.name));
      assert.ok(suppNames.has('building_number'));
      assert.ok(suppNames.has('gstin'));
      assert.ok(suppNames.has('sms_language'));
    });

    it('MUST non-destructively migrate a legacy v3 database containing existing suppliers and customers', async () => {
      const rawDb = new DatabaseSync(':memory:');
      const v3Db = new SQLiteDatabase(rawDb);

      // Construct legacy v3 schema with suppliers table (prior to M8 columns)
      await v3Db.execAsync(`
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

        CREATE TABLE supplier_ledger_entries (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL,
          supplier_id TEXT NOT NULL,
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
          version INTEGER DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        PRAGMA user_version = 3;
      `);

      // Seed a supplier in v3
      await v3Db.runAsync(
        `INSERT INTO suppliers (id, business_id, name, phone, gstin, notes, opening_balance_minor, created_at, updated_at)
         VALUES ('v3-supp-1', 'biz-v3', 'National Paper Mill', '+919111122222', '07AAAAA1111A1Z1', 'Major vendor', 500000, '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z');`
      );

      // Run initDatabase twice
      await initDatabase(v3Db);
      await initDatabase(v3Db);

      // Verify PRAGMA user_version is bumped to 4
      const versionRow = await v3Db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
      assert.strictEqual(versionRow?.user_version, 4);

      // Verify existing supplier data preserved
      const supp = await v3Db.getFirstAsync<any>('SELECT * FROM suppliers WHERE id = ?;', [
        'v3-supp-1',
      ]);
      assert.strictEqual(supp.name, 'National Paper Mill');
      assert.strictEqual(supp.phone, '+919111122222');
      assert.strictEqual(supp.gstin, '07AAAAA1111A1Z1');
      assert.strictEqual(supp.opening_balance_minor, 500000);
      assert.strictEqual(supp.notes, 'Major vendor');
      // Verify new M8 columns defaulted
      assert.strictEqual(supp.shipping_same_as_billing, 1);
      assert.strictEqual(supp.sms_language, 'English');
      assert.strictEqual(supp.sms_enabled, 1);
      assert.strictEqual(supp.building_number, null);
    });
  });

  // =========================================================================
  // Challenge 2: Structured Address and Profile Updates with Partial & Null Fields
  // =========================================================================
  describe('Challenge 2: Address and Profile Updates with Partial & Null Fields', () => {
    it('MUST update ONLY address without modifying profile fields, and preserve custom shipping', async () => {
      const db = await getLocalDb();
      const customerId = 'cust-addr-stress-1';

      // Seed customer with existing profile info
      await saveLocalCustomer(db, {
        id: customerId,
        businessId,
        name: 'Balaji Hardware',
        phone: '+919876501234',
        address: null,
        email: 'balaji@example.com',
        notes: 'Priority wholesale buyer',
        parentCustomerId: null,
        isArchived: false,
        gstin: '36AAAAA0000A1Z5',
        photoUri: 'file:///avatars/balaji.png',
        smsLanguage: 'Telugu',
        smsEnabled: false,
        createdAt: '2026-11-19T08:00:00Z',
        updatedAt: '2026-11-19T08:00:00Z',
      });

      // Update ONLY address with custom shipping address
      const addressUpdate: StructuredAddress = {
        flatBuilding: 'Door No. 12-4/A, Balaji Complex',
        areaLocality: 'Brodipet 4th Lane',
        pincode: '522002',
        city: 'Guntur',
        state: 'Andhra Pradesh',
        shippingSameAsBilling: false,
        shippingAddress: 'Godown #3, Industrial Estate, Autonagar, Guntur - 522001',
      };
      await updateCustomerAddress(db, customerId, addressUpdate);

      const loaded = await getLocalCustomerById(db, customerId);
      assert.ok(loaded);

      // Verify address fields updated
      assert.strictEqual(loaded.buildingNumber, 'Door No. 12-4/A, Balaji Complex');
      assert.strictEqual(loaded.areaLocality, 'Brodipet 4th Lane');
      assert.strictEqual(loaded.pincode, '522002');
      assert.strictEqual(loaded.city, 'Guntur');
      assert.strictEqual(loaded.state, 'Andhra Pradesh');
      assert.strictEqual(loaded.shippingSameAsBilling, false);
      assert.strictEqual(
        loaded.shippingAddress,
        'Godown #3, Industrial Estate, Autonagar, Guntur - 522001'
      );
      assert.strictEqual(
        loaded.address,
        'Door No. 12-4/A, Balaji Complex, Brodipet 4th Lane, Guntur, Andhra Pradesh - 522002'
      );

      // Invariant: Profile fields MUST remain completely untouched
      assert.strictEqual(loaded.gstin, '36AAAAA0000A1Z5');
      assert.strictEqual(loaded.photoUri, 'file:///avatars/balaji.png');
      assert.strictEqual(loaded.smsLanguage, 'Telugu');
      assert.strictEqual(loaded.smsEnabled, false);
      assert.strictEqual(loaded.notes, 'Priority wholesale buyer');
      assert.strictEqual(loaded.email, 'balaji@example.com');
    });

    it('MUST update ONLY profile with partial null fields and preserve address fields', async () => {
      const db = await getLocalDb();
      const customerId = 'cust-prof-stress-2';

      await saveLocalCustomer(db, {
        id: customerId,
        businessId,
        name: 'Mahalaxmi Sweets',
        phone: '+919876509999',
        address: 'Shop 1, Sweet Lane, Hyderabad',
        email: 'info@mahalaxmi.com',
        notes: 'Sweet vendor',
        parentCustomerId: null,
        isArchived: false,
        buildingNumber: 'Shop 1',
        areaLocality: 'Sweet Lane',
        pincode: '500001',
        city: 'Hyderabad',
        state: 'Telangana',
        shippingSameAsBilling: true,
        gstin: '36BBBBB1111B1Z2',
        photoUri: 'file:///avatars/sweets.png',
        smsLanguage: 'Hindi',
        smsEnabled: true,
        createdAt: '2026-11-19T08:00:00Z',
        updatedAt: '2026-11-19T08:00:00Z',
      });

      // Update profile with explicit nulls for gstin, photoUri, email, notes
      await updateCustomerProfile(db, customerId, {
        gstin: null,
        photoUri: null,
        email: null,
        notes: null,
      });

      let loaded = await getLocalCustomerById(db, customerId);
      assert.ok(loaded);
      assert.strictEqual(loaded.gstin, null);
      assert.strictEqual(loaded.photoUri, null);
      assert.strictEqual(loaded.email, null);
      assert.strictEqual(loaded.notes, null);

      // Invariant: Address fields and name/phone remain preserved
      assert.strictEqual(loaded.name, 'Mahalaxmi Sweets');
      assert.strictEqual(loaded.phone, '+919876509999');
      assert.strictEqual(loaded.buildingNumber, 'Shop 1');
      assert.strictEqual(loaded.areaLocality, 'Sweet Lane');
      assert.strictEqual(loaded.pincode, '500001');
      assert.strictEqual(loaded.city, 'Hyderabad');
      assert.strictEqual(loaded.state, 'Telangana');
      assert.strictEqual(loaded.smsLanguage, 'Hindi');
      assert.strictEqual(loaded.smsEnabled, true);

      // Now update SMS language to Marathi and toggle SMS disabled
      await updateCustomerProfile(db, customerId, {
        smsLanguage: 'Marathi',
        smsEnabled: false,
      });

      loaded = await getLocalCustomerById(db, customerId);
      assert.strictEqual(loaded?.smsLanguage, 'Marathi');
      assert.strictEqual(loaded?.smsEnabled, false);
      // Cleared fields remain null
      assert.strictEqual(loaded?.gstin, null);
      assert.strictEqual(loaded?.photoUri, null);
    });

    it('MUST reject invalid address schemas (malformed pincode, missing mandatory fields)', () => {
      // 1. Invalid pincodes
      const invalidPincodes = ['012345', '50009', '5000900', '50009A', '', '   '];
      for (const pin of invalidPincodes) {
        const res = validateAddressForm({
          buildingNumber: 'Flat 101',
          areaLocality: 'Main Road',
          pincode: pin,
          city: 'Hyderabad',
          state: 'Telangana',
          shippingSameAsBilling: true,
        });
        assert.strictEqual(res.valid, false, `Pincode ${pin} must fail validation`);
      }

      // 2. Missing area/locality
      const resMissingArea = validateAddressForm({
        buildingNumber: 'Flat 101',
        areaLocality: '   ',
        pincode: '500090',
        city: 'Hyderabad',
        state: 'Telangana',
        shippingSameAsBilling: true,
      });
      assert.strictEqual(resMissingArea.valid, false);
      assert.ok(resMissingArea.errors.areaLocality);

      // 3. When shippingSameAsBilling is false, missing shipping fields must fail
      const resShippingMissing = validateAddressForm({
        buildingNumber: 'Flat 101',
        areaLocality: 'Main Road',
        pincode: '500090',
        city: 'Hyderabad',
        state: 'Telangana',
        shippingSameAsBilling: false,
        shippingFlatBuilding: '',
        shippingAreaLocality: '',
        shippingPincode: '',
        shippingCity: '',
        shippingState: '',
      });
      assert.strictEqual(resShippingMissing.valid, false);
      assert.ok(resShippingMissing.errors.shippingBuildingNumber);
      assert.ok(resShippingMissing.errors.shippingPincode);
    });
  });

  // =========================================================================
  // Challenge 3: Soft-Delete Customer with Active vs Archived Sub-Customers
  // =========================================================================
  describe('Challenge 3: Soft-Delete Customer with Active vs Archived Sub-Customers', () => {
    it('MUST throw descriptive error when attempting to soft-delete parent with active sub-customers, but succeed once sub-customers are archived', async () => {
      const db = await getLocalDb();
      const parentId = 'parent-hierarchy-del-1';
      const child1Id = 'child-hierarchy-del-1';
      const child2Id = 'child-hierarchy-del-2';

      // 1. Create parent customer
      await saveLocalCustomer(db, {
        id: parentId,
        businessId,
        name: 'Apex Wholesale Corp',
        phone: '+919000000001',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-19T09:00:00Z',
        updatedAt: '2026-11-19T09:00:00Z',
      });

      // 2. Create 2 sub-customers under parent
      await saveLocalCustomer(db, {
        id: child1Id,
        businessId,
        name: 'Apex Branch North',
        phone: '+919000000002',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-19T09:05:00Z',
        updatedAt: '2026-11-19T09:05:00Z',
      });

      await saveLocalCustomer(db, {
        id: child2Id,
        businessId,
        name: 'Apex Branch South',
        phone: '+919000000003',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-19T09:10:00Z',
        updatedAt: '2026-11-19T09:10:00Z',
      });

      // 3. Attempting to delete parent with 2 active sub-customers MUST reject
      await assert.rejects(async () => {
        await deleteCustomer(db, parentId);
      }, /Cannot delete customer with 2 active sub-customer\(s\)\. Reassign or delete sub-customers first\./);

      // Verify parent is still active in DB
      let parent = await getLocalCustomerById(db, parentId);
      assert.strictEqual(parent?.isArchived, false);

      // 4. Archive 1 child
      await deleteCustomer(db, child1Id);
      const child1 = await getLocalCustomerById(db, child1Id);
      assert.strictEqual(child1?.isArchived, true);

      // 5. Attempting to delete parent with 1 remaining active sub-customer MUST still reject
      await assert.rejects(async () => {
        await deleteCustomer(db, parentId);
      }, /Cannot delete customer with 1 active sub-customer\(s\)\. Reassign or delete sub-customers first\./);

      // 6. Archive the 2nd child
      await deleteCustomer(db, child2Id);
      const child2 = await getLocalCustomerById(db, child2Id);
      assert.strictEqual(child2?.isArchived, true);

      // 7. Now that ALL sub-customers are archived (0 active sub-customers), deleting parent MUST succeed
      await deleteCustomer(db, parentId);
      parent = await getLocalCustomerById(db, parentId);
      assert.strictEqual(parent?.isArchived, true);

      // Verify all 3 are omitted from getLocalCustomers active list
      const activeCustomers = await getLocalCustomers(db, businessId);
      assert.strictEqual(
        activeCustomers.some((c) => [parentId, child1Id, child2Id].includes(c.id)),
        false,
        'Archived customers must not appear in active customer list'
      );
    });

    it('MUST throw error when attempting to delete non-existent customer', async () => {
      const db = await getLocalDb();
      await assert.rejects(async () => {
        await deleteCustomer(db, 'non-existent-id-999');
      }, /Customer with id non-existent-id-999 not found\./);
    });
  });

  // =========================================================================
  // Challenge 4: Dual-Party Conversion 11-Field Roundtrip Preservation
  // =========================================================================
  describe('Challenge 4: Dual-Party Conversion 11-Field Roundtrip Preservation', () => {
    it('MUST preserve ALL 11 structured address and profile fields across Customer -> Supplier -> Customer conversion', async () => {
      const db = await getLocalDb();
      const partyId = 'dual-party-roundtrip-999';

      const initialCustomer: Customer = {
        id: partyId,
        businessId,
        name: 'Venkata Sai Enterprises',
        phone: '+919440112233',
        address: 'D.No 45-2, Industrial Area, Tirupati, Andhra Pradesh - 517501',
        email: 'venkata.sai@example.com',
        notes: 'Direct distributor and buyer',
        parentCustomerId: null,
        isArchived: false,
        // All 11 M8 Fields explicitly configured with non-default values:
        buildingNumber: 'D.No 45-2',
        areaLocality: 'Industrial Area Phase 1',
        pincode: '517501',
        city: 'Tirupati',
        state: 'Andhra Pradesh',
        shippingSameAsBilling: false,
        shippingAddress: 'Godown 12, Renigunta Road, Tirupati - 517506',
        gstin: '37AAAAA0000A1Z5',
        photoUri: 'file:///storage/emulated/0/DCIM/venkata.jpg',
        smsLanguage: 'Telugu',
        smsEnabled: false,
        createdAt: '2026-11-19T07:00:00Z',
        updatedAt: '2026-11-19T07:00:00Z',
      };
      await saveLocalCustomer(db, initialCustomer);

      // Post 2 ledger entries to customer khata
      await saveLocalLedgerEntry(db, {
        id: 'entry-rt-1',
        businessId,
        customerId: partyId,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 150000,
        currency: 'INR',
        occurredAt: '2026-11-19T07:15:00Z',
        dueDate: null,
        description: 'Delivered cement bags',
        paymentMethod: null,
        reference: 'BILL-001',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-19T07:15:00Z',
        updatedAt: '2026-11-19T07:15:00Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'entry-rt-2',
        businessId,
        customerId: partyId,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-11-19T07:30:00Z',
        dueDate: null,
        description: 'Cash received',
        paymentMethod: 'CASH',
        reference: 'REC-001',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-19T07:30:00Z',
        updatedAt: '2026-11-19T07:30:00Z',
      });

      // 1. Convert Customer -> Supplier
      const convertedSupplierId = await convertCustomerToSupplier(db, partyId);
      assert.strictEqual(convertedSupplierId, partyId);

      // Verify raw SQLite columns in suppliers table
      const suppRow = await db.getFirstAsync<any>('SELECT * FROM suppliers WHERE id = ?;', [
        partyId,
      ]);
      assert.ok(suppRow, 'Supplier row must exist');
      assert.strictEqual(suppRow.building_number, 'D.No 45-2');
      assert.strictEqual(suppRow.area_locality, 'Industrial Area Phase 1');
      assert.strictEqual(suppRow.pincode, '517501');
      assert.strictEqual(suppRow.city, 'Tirupati');
      assert.strictEqual(suppRow.state, 'Andhra Pradesh');
      assert.strictEqual(suppRow.shipping_same_as_billing, 0);
      assert.strictEqual(suppRow.shipping_address, 'Godown 12, Renigunta Road, Tirupati - 517506');
      assert.strictEqual(suppRow.gstin, '37AAAAA0000A1Z5');
      assert.strictEqual(suppRow.photo_uri, 'file:///storage/emulated/0/DCIM/venkata.jpg');
      assert.strictEqual(suppRow.sms_language, 'Telugu');
      assert.strictEqual(suppRow.sms_enabled, 0);
      assert.strictEqual(suppRow.is_archived, 0);

      // Verify getLocalSupplierById maps all 11 fields
      const supplierObj = await getLocalSupplierById(db, partyId);
      assert.ok(supplierObj);
      assert.strictEqual(supplierObj.buildingNumber, 'D.No 45-2');
      assert.strictEqual(supplierObj.areaLocality, 'Industrial Area Phase 1');
      assert.strictEqual(supplierObj.pincode, '517501');
      assert.strictEqual(supplierObj.city, 'Tirupati');
      assert.strictEqual(supplierObj.state, 'Andhra Pradesh');
      assert.strictEqual(supplierObj.shippingSameAsBilling, false);
      assert.strictEqual(
        supplierObj.shippingAddress,
        'Godown 12, Renigunta Road, Tirupati - 517506'
      );
      assert.strictEqual(supplierObj.gstin, '37AAAAA0000A1Z5');
      assert.strictEqual(supplierObj.photoUri, 'file:///storage/emulated/0/DCIM/venkata.jpg');
      assert.strictEqual(supplierObj.smsLanguage, 'Telugu');
      assert.strictEqual(supplierObj.smsEnabled, false);

      // Verify customer is archived
      const custRowArchived = await db.getFirstAsync<any>(
        'SELECT is_archived FROM customers WHERE id = ?;',
        [partyId]
      );
      assert.strictEqual(custRowArchived.is_archived, 1);

      // 2. Convert Supplier back to Customer
      const convertedBackCustomerId = await convertSupplierToCustomer(db, partyId);
      assert.strictEqual(convertedBackCustomerId, partyId);

      // Verify customer row has 100% data intact across all 11 fields
      const custRowRestored = await db.getFirstAsync<any>('SELECT * FROM customers WHERE id = ?;', [
        partyId,
      ]);
      assert.ok(custRowRestored);
      assert.strictEqual(custRowRestored.building_number, 'D.No 45-2');
      assert.strictEqual(custRowRestored.area_locality, 'Industrial Area Phase 1');
      assert.strictEqual(custRowRestored.pincode, '517501');
      assert.strictEqual(custRowRestored.city, 'Tirupati');
      assert.strictEqual(custRowRestored.state, 'Andhra Pradesh');
      assert.strictEqual(custRowRestored.shipping_same_as_billing, 0);
      assert.strictEqual(
        custRowRestored.shipping_address,
        'Godown 12, Renigunta Road, Tirupati - 517506'
      );
      assert.strictEqual(custRowRestored.gstin, '37AAAAA0000A1Z5');
      assert.strictEqual(custRowRestored.photo_uri, 'file:///storage/emulated/0/DCIM/venkata.jpg');
      assert.strictEqual(custRowRestored.sms_language, 'Telugu');
      assert.strictEqual(custRowRestored.sms_enabled, 0);
      assert.strictEqual(custRowRestored.is_archived, 0);

      // Verify getLocalCustomerById maps all 11 fields
      const restoredCustObj = await getLocalCustomerById(db, partyId);
      assert.ok(restoredCustObj);
      assert.strictEqual(restoredCustObj.buildingNumber, 'D.No 45-2');
      assert.strictEqual(restoredCustObj.areaLocality, 'Industrial Area Phase 1');
      assert.strictEqual(restoredCustObj.pincode, '517501');
      assert.strictEqual(restoredCustObj.city, 'Tirupati');
      assert.strictEqual(restoredCustObj.state, 'Andhra Pradesh');
      assert.strictEqual(restoredCustObj.shippingSameAsBilling, false);
      assert.strictEqual(
        restoredCustObj.shippingAddress,
        'Godown 12, Renigunta Road, Tirupati - 517506'
      );
      assert.strictEqual(restoredCustObj.gstin, '37AAAAA0000A1Z5');
      assert.strictEqual(restoredCustObj.photoUri, 'file:///storage/emulated/0/DCIM/venkata.jpg');
      assert.strictEqual(restoredCustObj.smsLanguage, 'Telugu');
      assert.strictEqual(restoredCustObj.smsEnabled, false);
      assert.strictEqual(restoredCustObj.isArchived, false);

      // Verify supplier is archived
      const suppRowArchived = await db.getFirstAsync<any>(
        'SELECT is_archived FROM suppliers WHERE id = ?;',
        [partyId]
      );
      assert.strictEqual(suppRowArchived.is_archived, 1);
    });

    it('MUST preserve intermediate field updates made during supplier status when converting back to customer', async () => {
      const db = await getLocalDb();
      const partyId = 'dual-party-intermediate-upd';

      // Seed initial customer
      await saveLocalCustomer(db, {
        id: partyId,
        businessId,
        name: 'Initial Customer Name',
        phone: '+919999888877',
        address: 'Initial Address',
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        buildingNumber: 'Plot 1',
        areaLocality: 'Sector 1',
        pincode: '500001',
        city: 'Hyderabad',
        state: 'Telangana',
        shippingSameAsBilling: true,
        gstin: '36AAAAA1111A1Z1',
        photoUri: 'file:///old.jpg',
        smsLanguage: 'English',
        smsEnabled: true,
        createdAt: '2026-11-19T07:00:00Z',
        updatedAt: '2026-11-19T07:00:00Z',
      });

      // Convert Customer -> Supplier
      await convertCustomerToSupplier(db, partyId);

      // Update supplier's address, GSTIN, and SMS preferences in suppliers table
      await db.runAsync(
        `UPDATE suppliers SET
           building_number = 'Tower C, Floor 14',
           area_locality = 'Gachibowli Financial District',
           pincode = '500032',
           city = 'Hyderabad',
           state = 'Telangana',
           shipping_same_as_billing = 0,
           shipping_address = 'Godown 8, Cherlapally',
           gstin = '36BBBBB2222B2Z2',
           sms_language = 'Telugu',
           sms_enabled = 0,
           photo_uri = 'file:///new_supplier.jpg'
         WHERE id = ?;`,
        [partyId]
      );

      // Convert Supplier -> Customer
      await convertSupplierToCustomer(db, partyId);

      // Invariant: Customer record must reflect the updated supplier details
      const customer = await getLocalCustomerById(db, partyId);
      assert.ok(customer);
      assert.strictEqual(customer.buildingNumber, 'Tower C, Floor 14');
      assert.strictEqual(customer.pincode, '500032');
      assert.strictEqual(customer.shippingSameAsBilling, false);
      assert.strictEqual(customer.shippingAddress, 'Godown 8, Cherlapally');
      assert.strictEqual(customer.gstin, '36BBBBB2222B2Z2');
      assert.strictEqual(customer.smsLanguage, 'Telugu');
      assert.strictEqual(customer.smsEnabled, false);
      assert.strictEqual(customer.photoUri, 'file:///new_supplier.jpg');
    });
  });

  // =========================================================================
  // Challenge 5: CustomerToSupplierModal Contract & UI Behavior Verification
  // =========================================================================
  describe('Challenge 5: CustomerToSupplierModal Contract & UI Behavior Verification', () => {
    it('verifies CustomerToSupplierModal static code contract adheres to specifications', () => {
      const modalPath = path.join(
        rootDir,
        'apps/mobile/src/components/CustomerToSupplierModal.tsx'
      );
      assert.ok(fs.existsSync(modalPath), 'CustomerToSupplierModal.tsx must exist');

      const content = fs.readFileSync(modalPath, 'utf8');

      // 1. Must import convertCustomerToSupplier from db/local-queries
      assert.match(
        content,
        /import\s+.*convertCustomerToSupplier.*from\s+['"].*db\/local-queries['"]/,
        'Modal must import convertCustomerToSupplier from local-queries'
      );

      // 2. Must contain the exact Khatabook reassurance text from screenshot customer-to-supplier-setting.jpeg
      assert.ok(
        content.includes('safely transferred from Customer to Supplier section'),
        'Modal must reassure user that all entries are safely transferred'
      );

      // 3. Must use the standard green CHANGE button token (#0E8345)
      assert.ok(
        content.includes('#0E8345'),
        'Modal must use standard financial green #0E8345 for CHANGE CTA'
      );

      // 4. Must support circular avatar / image with fallback
      assert.ok(
        content.includes('avatarImage') && content.includes('avatarFallback'),
        'Modal must handle both photo image and initial fallback'
      );

      // 5. Must handle loading indicator and disable button during conversion
      assert.ok(
        content.includes('ActivityIndicator'),
        'Modal must render ActivityIndicator during conversion'
      );
      assert.ok(
        content.includes('disabled={isConverting}'),
        'Modal must disable button while conversion is in progress'
      );

      // 6. Zero sub-12px font sizes
      const sub12Matches = content.match(/fontSize:\s*([0-9]|1[01])\b/g);
      assert.strictEqual(sub12Matches, null, 'Modal must have 0 sub-12px font sizes');
    });

    it('simulates modal conversion execution with custom onSuccess callback', async () => {
      const db = await getLocalDb();
      const customerId = 'modal-sim-cust-1';

      await saveLocalCustomer(db, {
        id: customerId,
        businessId,
        name: 'Modal Test Customer',
        phone: '+919876543299',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-19T09:00:00Z',
        updatedAt: '2026-11-19T09:00:00Z',
      });

      // Emulate modal state & handlers
      let modalVisible = true;
      let convertedSupplierId: string | null = null;

      const handleConfirm = async () => {
        try {
          const supplierId = await convertCustomerToSupplier(db, customerId);
          modalVisible = false;
          convertedSupplierId = supplierId;
        } catch (err: any) {
          Alert.alert('Conversion Failed', err.message);
        }
      };

      await handleConfirm();

      assert.strictEqual(modalVisible, false, 'Modal should close on success');
      assert.strictEqual(
        convertedSupplierId,
        customerId,
        'Supplier ID must match converted customer'
      );

      const supplier = await getLocalSupplierById(db, customerId);
      assert.ok(supplier, 'Supplier must exist after conversion');
      assert.strictEqual(supplier.name, 'Modal Test Customer');
    });

    it('simulates modal conversion failure when customer has active sub-customers, ensuring alert is displayed and modal stays open', async () => {
      const db = await getLocalDb();
      const parentId = 'modal-fail-parent';
      const childId = 'modal-fail-child';

      await saveLocalCustomer(db, {
        id: parentId,
        businessId,
        name: 'Parent HQ',
        phone: '+919876500001',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-19T09:00:00Z',
        updatedAt: '2026-11-19T09:00:00Z',
      });

      await saveLocalCustomer(db, {
        id: childId,
        businessId,
        name: 'Branch Store',
        phone: '+919876500002',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-19T09:00:00Z',
        updatedAt: '2026-11-19T09:00:00Z',
      });

      // Intercept Alert.alert calls
      let alertTitle = '';
      let alertMessage = '';
      const origAlert = Alert.alert;
      Alert.alert = ((title: string, message?: string) => {
        alertTitle = title;
        alertMessage = message || '';
      }) as any;

      let modalVisible = true;

      const handleConfirm = async () => {
        try {
          await convertCustomerToSupplier(db, parentId);
          modalVisible = false;
        } catch (err: any) {
          Alert.alert('Conversion Failed', err.message);
        }
      };

      try {
        await handleConfirm();

        // Invariant: Modal must NOT close on error
        assert.strictEqual(modalVisible, true, 'Modal must remain open when conversion fails');
        assert.strictEqual(alertTitle, 'Conversion Failed');
        assert.ok(
          alertMessage.includes('sub-customer'),
          'Alert message must mention sub-customer constraint failure'
        );

        // Verify parent customer was NOT converted or archived
        const parent = await getLocalCustomerById(db, parentId);
        assert.strictEqual(parent?.isArchived, false);
      } finally {
        Alert.alert = origAlert;
      }
    });
  });
});
