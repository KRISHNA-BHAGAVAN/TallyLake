import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import { initDatabase, resetDbInstance, getLocalDb } from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  getLocalCustomerById,
  getLocalCustomers,
  saveLocalLedgerEntry,
  getLocalLedger,
  updateCustomerAddress,
  updateCustomerProfile,
  deleteCustomer,
  convertCustomerToSupplier,
  getLocalSupplierById,
} from '../../apps/mobile/src/db/local-queries';
import { validateAddressForm, validateCustomerForm } from '../../apps/mobile/src/utils/validation';
import {
  formatStructuredAddress,
  StructuredAddressSchema,
  Customer,
} from '../../packages/contracts/src';

describe('Milestone M8: Features F31, F32, F33, F34 — Customer Profile, Address Form & Conversion Modal', () => {
  const rootDir = process.cwd();
  const businessId = '88888888-8888-4888-8888-888888888888';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  // =========================================================================
  // 1. Static Scan & Invariants across M8 Files
  // =========================================================================
  describe('1. Files Existence & Design System Token Invariants', () => {
    const filesToCheck = [
      'apps/mobile/src/app/(tabs)/customers/[id]/profile.tsx',
      'apps/mobile/src/app/(tabs)/customers/[id]/address.tsx',
      'apps/mobile/src/components/CustomerToSupplierModal.tsx',
      'packages/contracts/src/customer.ts',
      'packages/contracts/src/supplier.ts',
    ];

    it('verifies all M8 files exist on filesystem', () => {
      for (const relPath of filesToCheck) {
        const fullPath = path.join(rootDir, relPath);
        assert.ok(fs.existsSync(fullPath), `Expected file to exist: ${relPath}`);
      }
    });

    it('enforces 0 occurrences of sub-12px font sizes in M8 UI screens', () => {
      const uiScreens = [
        'apps/mobile/src/app/(tabs)/customers/[id]/profile.tsx',
        'apps/mobile/src/app/(tabs)/customers/[id]/address.tsx',
        'apps/mobile/src/components/CustomerToSupplierModal.tsx',
      ];

      for (const relPath of uiScreens) {
        const content = fs.readFileSync(path.join(rootDir, relPath), 'utf8');
        const sub12Matches = content.match(/fontSize:\s*([0-9]|1[01])\b/g);
        assert.strictEqual(
          sub12Matches,
          null,
          `Found sub-12px font sizes in ${relPath}: ${sub12Matches?.join(', ')}`
        );
      }
    });

    it('verifies customer detail screen links "View settings" to profile screen', () => {
      const detailPath = path.join(rootDir, 'apps/mobile/src/app/(tabs)/customers/[id].tsx');
      const content = fs.readFileSync(detailPath, 'utf8');
      assert.ok(
        content.includes('/profile') || content.includes('/customers/${id}/profile'),
        'Detail screen must link to customer profile screen'
      );
    });

    it('verifies profile screen links to address edit screen and contains Indian SMS languages', () => {
      const profilePath = path.join(
        rootDir,
        'apps/mobile/src/app/(tabs)/customers/[id]/profile.tsx'
      );
      const content = fs.readFileSync(profilePath, 'utf8');
      assert.ok(
        content.includes('/address'),
        'Profile screen must route to address editing screen'
      );
      assert.ok(content.includes('Telugu'), 'Profile screen must support Telugu SMS');
      assert.ok(content.includes('Hindi'), 'Profile screen must support Hindi SMS');
      assert.ok(content.includes('Tamil'), 'Profile screen must support Tamil SMS');
      assert.ok(content.includes('Kannada'), 'Profile screen must support Kannada SMS');
    });
  });

  // =========================================================================
  // 2. Address Validation Unit Tests & Edge Cases
  // =========================================================================
  describe('2. Address Validation (validateAddressForm)', () => {
    it('validates a complete, correct billing address with shipping same as billing', () => {
      const result = validateAddressForm({
        buildingNumber: 'Flat 402, Lotus Residency',
        areaLocality: 'Ring Road, Near Petrol Bunk',
        pincode: '520008',
        city: 'Vijayawada',
        state: 'Andhra Pradesh',
        shippingSameAsBilling: true,
      });

      assert.strictEqual(result.valid, true);
      assert.strictEqual(Object.keys(result.errors).length, 0);
    });

    it('fails when billing fields are empty or whitespace only', () => {
      const result = validateAddressForm({
        buildingNumber: '   ',
        areaLocality: '',
        pincode: '',
        city: '   ',
        state: '',
        shippingSameAsBilling: true,
      });

      assert.strictEqual(result.valid, false);
      assert.ok(result.errors.buildingNumber);
      assert.ok(result.errors.areaLocality);
      assert.ok(result.errors.pincode);
      assert.ok(result.errors.city);
      assert.ok(result.errors.state);
    });

    it('rejects invalid pincodes: less than 6 digits, more than 6 digits, letters, starting with 0', () => {
      const invalidPincodes = ['52000', '5200089', '52000A', '012345', 'ABCDEF', '-52008'];
      for (const pin of invalidPincodes) {
        const result = validateAddressForm({
          buildingNumber: 'Shop 12',
          areaLocality: 'Main Road',
          pincode: pin,
          city: 'Hyderabad',
          state: 'Telangana',
          shippingSameAsBilling: true,
        });
        assert.strictEqual(result.valid, false, `Pincode "${pin}" should have failed validation`);
        assert.ok(result.errors.pincode, `Expected error for pincode "${pin}"`);
      }
    });

    it('requires shipping address fields when shippingSameAsBilling is false', () => {
      const result = validateAddressForm({
        buildingNumber: 'Plot 45',
        areaLocality: 'Auto Nagar',
        pincode: '520007',
        city: 'Vijayawada',
        state: 'Andhra Pradesh',
        shippingSameAsBilling: false,
        shippingBuildingNumber: '',
        shippingAreaLocality: '',
        shippingPincode: '',
        shippingCity: '',
        shippingState: '',
      });

      assert.strictEqual(result.valid, false);
      assert.ok(result.errors.shippingBuildingNumber);
      assert.ok(result.errors.shippingAreaLocality);
      assert.ok(result.errors.shippingPincode);
      assert.ok(result.errors.shippingCity);
      assert.ok(result.errors.shippingState);
    });

    it('validates custom shipping address when shippingSameAsBilling is false', () => {
      const result = validateAddressForm({
        buildingNumber: 'Plot 45',
        areaLocality: 'Auto Nagar',
        pincode: '520007',
        city: 'Vijayawada',
        state: 'Andhra Pradesh',
        shippingSameAsBilling: false,
        shippingBuildingNumber: 'Warehouse 3',
        shippingAreaLocality: 'Industrial Estate',
        shippingPincode: '500032',
        shippingCity: 'Hyderabad',
        shippingState: 'Telangana',
      });

      assert.strictEqual(result.valid, true);
      assert.strictEqual(Object.keys(result.errors).length, 0);
    });

    it('rejects invalid shipping pincode when shippingSameAsBilling is false', () => {
      const result = validateAddressForm({
        buildingNumber: 'Plot 45',
        areaLocality: 'Auto Nagar',
        pincode: '520007',
        city: 'Vijayawada',
        state: 'Andhra Pradesh',
        shippingSameAsBilling: false,
        shippingBuildingNumber: 'Warehouse 3',
        shippingAreaLocality: 'Industrial Estate',
        shippingPincode: '000000',
        shippingCity: 'Hyderabad',
        shippingState: 'Telangana',
      });

      assert.strictEqual(result.valid, false);
      assert.ok(result.errors.shippingPincode);
    });
  });

  // =========================================================================
  // 3. Address Formatting Contract (formatStructuredAddress)
  // =========================================================================
  describe('3. Address Formatting Logic', () => {
    it('formats a full address with commas and state - pincode', () => {
      const formatted = formatStructuredAddress({
        buildingNumber: 'Door No. 4-5/2',
        areaLocality: 'Gandhi Nagar',
        city: 'Tenali',
        state: 'Andhra Pradesh',
        pincode: '522201',
      });

      assert.strictEqual(
        formatted,
        'Door No. 4-5/2, Gandhi Nagar, Tenali, Andhra Pradesh - 522201'
      );
    });

    it('formats with missing state or pincode gracefully', () => {
      const formatted = formatStructuredAddress({
        buildingNumber: 'Plot 10',
        areaLocality: 'Brodipet',
        city: 'Guntur',
      });

      assert.strictEqual(formatted, 'Plot 10, Brodipet, Guntur');
    });

    it('returns empty string when all fields are empty or null', () => {
      assert.strictEqual(formatStructuredAddress({}), '');
      assert.strictEqual(
        formatStructuredAddress({
          buildingNumber: null,
          areaLocality: null,
          city: null,
          state: null,
          pincode: null,
        }),
        ''
      );
    });
  });

  // =========================================================================
  // 4. Customer Profile & Address SQLite Persistence
  // =========================================================================
  describe('4. Profile & Address SQLite Operations', () => {
    it('saves customer, updates structured address, and retrieves correctly', async () => {
      const db = await getLocalDb();
      const customerId = '33333333-3333-4333-8333-333333333333';

      const initialCustomer: Customer = {
        id: customerId,
        businessId,
        name: 'Lakshmi Textiles',
        phone: '+919123456789',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        createdAt: '2026-11-19T10:00:00Z',
        updatedAt: '2026-11-19T10:00:00Z',
      };
      await saveLocalCustomer(db, initialCustomer);

      // Update address
      await updateCustomerAddress(db, customerId, {
        buildingNumber: 'Shop #14, Complex A',
        areaLocality: 'Textile Market',
        pincode: '500002',
        city: 'Hyderabad',
        state: 'Telangana',
        shippingSameAsBilling: false,
        shippingAddress: 'Godown #4, Secunderabad, Telangana - 500003',
      });

      const updated = await getLocalCustomerById(db, customerId);
      assert.ok(updated);
      assert.strictEqual(updated.buildingNumber, 'Shop #14, Complex A');
      assert.strictEqual(updated.areaLocality, 'Textile Market');
      assert.strictEqual(updated.pincode, '500002');
      assert.strictEqual(updated.city, 'Hyderabad');
      assert.strictEqual(updated.state, 'Telangana');
      assert.strictEqual(updated.shippingSameAsBilling, false);
      assert.strictEqual(updated.shippingAddress, 'Godown #4, Secunderabad, Telangana - 500003');
      // The formatted 1-line address should also be synced to address column
      assert.strictEqual(
        updated.address,
        'Shop #14, Complex A, Textile Market, Hyderabad, Telangana - 500002'
      );
    });

    it('updates customer profile metadata (photoUri, GSTIN, SMS language, smsEnabled)', async () => {
      const db = await getLocalDb();
      const customerId = '44444444-4444-4444-8444-444444444444';

      const initialCustomer: Customer = {
        id: customerId,
        businessId,
        name: 'Srinivasa Traders',
        phone: '+919988776655',
        address: 'Bazar Street',
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        createdAt: '2026-11-19T10:00:00Z',
        updatedAt: '2026-11-19T10:00:00Z',
      };
      await saveLocalCustomer(db, initialCustomer);

      await updateCustomerProfile(db, customerId, {
        photoUri: 'file:///data/user/0/com.tallylake/cache/profile_444.jpg',
        gstin: '37AAAAA0000A1Z5',
        smsLanguage: 'Telugu',
        smsEnabled: false,
      });

      const updated = await getLocalCustomerById(db, customerId);
      assert.ok(updated);
      assert.strictEqual(
        updated.photoUri,
        'file:///data/user/0/com.tallylake/cache/profile_444.jpg'
      );
      assert.strictEqual(updated.gstin, '37AAAAA0000A1Z5');
      assert.strictEqual(updated.smsLanguage, 'Telugu');
      assert.strictEqual(updated.smsEnabled, false);
    });

    it('enforces sub-customer check when performing soft-delete via deleteCustomer', async () => {
      const db = await getLocalDb();
      const parentId = 'parent-1111-4111-8111-111111111111';
      const childId = 'child-2222-4222-8222-222222222222';

      await saveLocalCustomer(db, {
        id: parentId,
        businessId,
        name: 'Parent Wholesale Corp',
        phone: '+919876543210',
        address: 'Wholesale Hub',
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        createdAt: '2026-11-19T10:00:00Z',
        updatedAt: '2026-11-19T10:00:00Z',
      });

      await saveLocalCustomer(db, {
        id: childId,
        businessId,
        name: 'Child Branch 1',
        phone: '+919876543211',
        address: 'Branch 1',
        email: null,
        notes: null,
        parentCustomerId: parentId,
        isArchived: false,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        createdAt: '2026-11-19T10:00:00Z',
        updatedAt: '2026-11-19T10:00:00Z',
      });

      // Attempt deleting parent with active sub-customer should throw error
      await assert.rejects(async () => {
        await deleteCustomer(db, parentId);
      }, /Cannot delete customer with.*active sub-customer/);

      // Parent should still be active
      let parent = await getLocalCustomerById(db, parentId);
      assert.strictEqual(parent?.isArchived, false);

      // Delete child first
      await deleteCustomer(db, childId);
      const child = await getLocalCustomerById(db, childId);
      assert.strictEqual(child?.isArchived, true);

      // Now parent has 0 active sub-customers, delete parent should succeed
      await deleteCustomer(db, parentId);
      parent = await getLocalCustomerById(db, parentId);
      assert.strictEqual(parent?.isArchived, true);

      // Neither should appear in getLocalCustomers
      const activeCustomers = await getLocalCustomers(db, businessId);
      const activeIds = activeCustomers.map((c) => c.id);
      assert.ok(!activeIds.includes(parentId));
      assert.ok(!activeIds.includes(childId));
    });
  });

  // =========================================================================
  // 5. Customer-to-Supplier Conversion Flow & Data Preservation
  // =========================================================================
  describe('5. Customer to Supplier Conversion Modal Logic', () => {
    it('successfully converts customer to supplier with all address & profile metadata preserved', async () => {
      const db = await getLocalDb();
      const customerId = '55555555-5555-4555-8555-555555555555';

      const customer: Customer = {
        id: customerId,
        businessId,
        name: 'Venkata Satyanarayana Supplies',
        phone: '+919440123456',
        address: 'Main Bazaar, Guntur, Andhra Pradesh - 522001',
        email: 'venkata@example.com',
        notes: 'Primary supplier for staples',
        parentCustomerId: null,
        isArchived: false,
        buildingNumber: 'Shop 22',
        areaLocality: 'Main Bazaar',
        pincode: '522001',
        city: 'Guntur',
        state: 'Andhra Pradesh',
        shippingSameAsBilling: false,
        shippingAddress: 'Godown 10, Auto Nagar, Guntur',
        gstin: '37BCDEF1234G1Z9',
        photoUri: 'file:///cache/venkata.png',
        smsLanguage: 'Telugu',
        smsEnabled: true,
        createdAt: '2026-11-19T10:00:00Z',
        updatedAt: '2026-11-19T10:00:00Z',
      };
      await saveLocalCustomer(db, customer);

      // Add a ledger entry
      await saveLocalLedgerEntry(db, {
        id: 'ledger-555',
        businessId,
        customerId,
        entryType: 'CREDIT',
        openingBalanceType: null,
        amountMinor: 250000,
        currency: 'INR',
        occurredAt: '2026-11-19T10:30:00Z',
        dueDate: null,
        description: 'Supplied goods on credit',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-19T10:30:00Z',
        updatedAt: '2026-11-19T10:30:00Z',
      });

      // Call convertCustomerToSupplier
      const supplierId = await convertCustomerToSupplier(customerId);
      assert.strictEqual(supplierId, customerId);

      // Verify supplier was created with all metadata
      const supplier = await getLocalSupplierById(db, supplierId);
      assert.ok(supplier);
      assert.strictEqual(supplier.name, 'Venkata Satyanarayana Supplies');
      assert.strictEqual(supplier.phone, '+919440123456');
      assert.strictEqual(supplier.buildingNumber, 'Shop 22');
      assert.strictEqual(supplier.areaLocality, 'Main Bazaar');
      assert.strictEqual(supplier.pincode, '522001');
      assert.strictEqual(supplier.city, 'Guntur');
      assert.strictEqual(supplier.state, 'Andhra Pradesh');
      assert.strictEqual(supplier.shippingSameAsBilling, false);
      assert.strictEqual(supplier.shippingAddress, 'Godown 10, Auto Nagar, Guntur');
      assert.strictEqual(supplier.gstin, '37BCDEF1234G1Z9');
      assert.strictEqual(supplier.photoUri, 'file:///cache/venkata.png');
      assert.strictEqual(supplier.smsLanguage, 'Telugu');
      assert.strictEqual(supplier.smsEnabled, true);

      // Verify customer is archived
      const archivedCustomer = await getLocalCustomerById(db, customerId);
      assert.strictEqual(archivedCustomer?.isArchived, true);
    });
  });
});
