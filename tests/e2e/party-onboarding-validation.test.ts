import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { validatePartyForm } from '../../apps/mobile/src/utils/party-validation';
import {
  initDatabase,
  resetDbInstance,
  getLocalDb,
} from '../../apps/mobile/src/db/sqlite';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import {
  saveLocalCustomer,
  saveLocalSupplier,
  getLocalCustomers,
  getLocalSuppliers,
} from '../../apps/mobile/src/db/local-queries';
import { generateUUID } from '../../apps/mobile/src/utils/uuid';
import { Customer, Supplier } from '../../packages/contracts/src';

describe('Party Onboarding (Customer / Supplier) Validations & Storage', () => {
  before(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  describe('1. Party Name & Phone Validations', () => {
    it('validates basic required party name', () => {
      const res = validatePartyForm({
        partyType: 'CUSTOMER',
        name: '',
      });
      assert.equal(res.valid, false);
      assert.equal(res.errors.name, 'Party name is required.');
    });

    it('rejects party name exceeding 200 characters', () => {
      const res = validatePartyForm({
        partyType: 'CUSTOMER',
        name: 'A'.repeat(201),
      });
      assert.equal(res.valid, false);
      assert.equal(res.errors.name, 'Party name cannot exceed 200 characters.');
    });

    it('allows valid party name with empty optional phone', () => {
      const res = validatePartyForm({
        partyType: 'CUSTOMER',
        name: 'Balaji Hardware',
      });
      assert.equal(res.valid, true);
      assert.equal(res.normalizedPhone, null);
    });

    it('normalizes valid 10-digit Indian mobile number', () => {
      const res = validatePartyForm({
        partyType: 'CUSTOMER',
        name: 'Suresh Traders',
        phone: '9876543210',
      });
      assert.equal(res.valid, true);
      assert.equal(res.normalizedPhone, '+919876543210');
    });

    it('rejects invalid Indian mobile number', () => {
      const res = validatePartyForm({
        partyType: 'SUPPLIER',
        name: 'Steel Suppliers Ltd',
        phone: '12345',
      });
      assert.equal(res.valid, false);
      assert.ok(res.errors.phone);
    });
  });

  describe('2. Optional GSTIN & Address Form Validations', () => {
    it('ignores GSTIN and address fields when section is not expanded', () => {
      const res = validatePartyForm({
        partyType: 'CUSTOMER',
        name: 'Raju Kirana',
        isAddressExpanded: false,
        gstin: 'INVALID_GSTIN_123',
      });
      assert.equal(res.valid, true);
      assert.equal(res.cleanGstin, null);
      assert.equal(res.compositeBillingAddress, null);
    });

    it('validates 15-character alphanumeric GSTIN when expanded', () => {
      const validRes = validatePartyForm({
        partyType: 'CUSTOMER',
        name: 'Sri Krishna Foods',
        isAddressExpanded: true,
        gstin: '37AAAAA0000A1Z5',
      });
      assert.equal(validRes.valid, true);
      assert.equal(validRes.cleanGstin, '37AAAAA0000A1Z5');

      const invalidRes = validatePartyForm({
        partyType: 'CUSTOMER',
        name: 'Sri Krishna Foods',
        isAddressExpanded: true,
        gstin: '37AAA-INVALID!',
      });
      assert.equal(invalidRes.valid, false);
      assert.equal(invalidRes.errors.gstin, 'GSTIN must be 15 alphanumeric characters.');
    });

    it('validates 6-digit Indian PIN code when address expanded', () => {
      const validPin = validatePartyForm({
        partyType: 'CUSTOMER',
        name: 'HTML Constructions',
        isAddressExpanded: true,
        pincode: '533401',
      });
      assert.equal(validPin.valid, true);
      assert.equal(validPin.errors.pincode, undefined);

      const invalidPin = validatePartyForm({
        partyType: 'CUSTOMER',
        name: 'HTML Constructions',
        isAddressExpanded: true,
        pincode: '012345', // Starts with 0
      });
      assert.equal(invalidPin.valid, false);
      assert.equal(invalidPin.errors.pincode, 'PIN code must be a 6-digit Indian PIN code.');
    });

    it('correctly constructs composite billing address from separate fields', () => {
      const res = validatePartyForm({
        partyType: 'CUSTOMER',
        name: 'Royal Textiles',
        isAddressExpanded: true,
        flatBuilding: 'Flat 402, Sai Residency',
        areaLocality: 'Main Road, Benz Circle',
        city: 'Vijayawada',
        state: 'Andhra Pradesh',
        pincode: '520010',
        shippingSameAsBilling: true,
      });

      assert.equal(res.valid, true);
      assert.equal(
        res.compositeBillingAddress,
        'Flat 402, Sai Residency, Main Road, Benz Circle, Vijayawada, Andhra Pradesh - 520010'
      );
      assert.equal(res.compositeShippingAddress, res.compositeBillingAddress);
    });

    it('validates separate shipping address when shippingSameAsBilling is false', () => {
      const res = validatePartyForm({
        partyType: 'SUPPLIER',
        name: 'Apex Cement Ltd',
        isAddressExpanded: true,
        flatBuilding: 'Plant 1',
        city: 'Hyderabad',
        shippingSameAsBilling: false,
        shippingFlatBuilding: 'Warehouse B',
        shippingPincode: 'bad_pin',
      });

      assert.equal(res.valid, false);
      assert.equal(res.errors.shippingPincode, 'Shipping PIN code must be a 6-digit Indian PIN code.');
    });
  });

  describe('3. Local SQLite Customer & Supplier Persistence', () => {
    const businessId = generateUUID();

    it('persists structured address and GSTIN for Customer', async () => {
      const custId = generateUUID();
      const now = new Date().toISOString();
      const customer: Customer = {
        id: custId,
        businessId,
        name: 'HTML Constructions Customer',
        phone: '+919876543210',
        address: 'Plot 12, IT Park, Hyderabad - 500081',
        buildingNumber: 'Plot 12',
        areaLocality: 'IT Park',
        pincode: '500081',
        city: 'Hyderabad',
        state: 'Telangana',
        shippingSameAsBilling: true,
        gstin: '36AAAAA1234A1Z5',
        smsLanguage: 'English',
        smsEnabled: true,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      };

      await saveLocalCustomer(customer);
      const customers = await getLocalCustomers(businessId);
      const saved = customers.find((c) => c.id === custId);

      assert.ok(saved);
      assert.equal(saved.name, 'HTML Constructions Customer');
      assert.equal(saved.buildingNumber, 'Plot 12');
      assert.equal(saved.pincode, '500081');
      assert.equal(saved.gstin, '36AAAAA1234A1Z5');
      assert.equal(saved.shippingSameAsBilling, true);
    });

    it('persists structured address and GSTIN for Supplier', async () => {
      const suppId = generateUUID();
      const now = new Date().toISOString();
      const supplier: Supplier = {
        id: suppId,
        businessId,
        name: 'Sri Krishna Food Supplies',
        phone: '+919876543211',
        address: 'Shop 4, Market Yard, Tuni - 533401',
        buildingNumber: 'Shop 4',
        areaLocality: 'Market Yard',
        pincode: '533401',
        city: 'Tuni',
        state: 'Andhra Pradesh',
        shippingSameAsBilling: true,
        gstin: '37BBBBB5678B1Z9',
        openingBalanceMinor: 0,
        openingBalanceType: 'YOU_GOT',
        smsLanguage: 'English',
        smsEnabled: true,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      };

      await saveLocalSupplier(supplier);
      const suppliers = await getLocalSuppliers(businessId);
      const saved = suppliers.find((s) => s.id === suppId);

      assert.ok(saved);
      assert.equal(saved.name, 'Sri Krishna Food Supplies');
      assert.equal(saved.buildingNumber, 'Shop 4');
      assert.equal(saved.city, 'Tuni');
      assert.equal(saved.gstin, '37BBBBB5678B1Z9');
    });
  });
});
