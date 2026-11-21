import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import { initDatabase, resetDbInstance, getLocalDb } from '../../apps/mobile/src/db/sqlite';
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
  convertCustomerToSupplier,
  convertSupplierToCustomer,
  updateLocalCustomerParent,
  saveLocalAttachment,
  getLocalDashboardMetrics,
} from '../../apps/mobile/src/db/local-queries';
import {
  calculateCustomerBalance,
  calculateSupplierBalance,
  verifyConversionBalanceInvariant,
} from '../../packages/core/src';
import type {
  Customer,
  LedgerEntry,
  Supplier,
  SupplierLedgerEntry,
} from '../../packages/contracts/src';

describe('Empirical Adversarial Challenge M7: Customer <-> Supplier Role Conversion & Storage Invariants', () => {
  const businessId = '22222222-2222-4222-8222-222222222222';
  const businessId2 = '33333333-3333-4333-8333-333333333333';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  // =========================================================================
  // Challenge 1: Sub-customer hierarchy rejection invariants
  // =========================================================================
  describe('Challenge 1: Sub-customer Hierarchy Rejection Invariants', () => {
    it('MUST reject converting a customer who has 1 active sub-customer and preserve all state', async () => {
      const db = await getLocalDb();
      const parentId = 'parent-cust-1';
      const childId = 'child-cust-1';

      await saveLocalCustomer(db, {
        id: parentId,
        businessId,
        name: 'Headquarters Store',
        phone: '+919876500001',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T10:00:00.000Z',
        updatedAt: '2026-11-01T10:00:00.000Z',
      });

      await saveLocalCustomer(db, {
        id: childId,
        businessId,
        name: 'Branch Store A',
        phone: '+919876500002',
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-01T10:05:00.000Z',
        updatedAt: '2026-11-01T10:05:00.000Z',
      });

      // Add ledger entries to parent
      const entry: LedgerEntry = {
        id: 'entry-parent-1',
        businessId,
        customerId: parentId,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 500000,
        currency: 'INR',
        occurredAt: '2026-11-02T10:00:00.000Z',
        dueDate: null,
        description: 'HQ stock dispatch',
        paymentMethod: null,
        reference: 'DISP-01',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-02T10:00:00.000Z',
        updatedAt: '2026-11-02T10:00:00.000Z',
      };
      await saveLocalLedgerEntry(db, entry);

      // Attempt conversion of parent -> MUST throw
      await assert.rejects(
        async () => {
          await convertCustomerToSupplier(db, parentId);
        },
        (err: Error) => {
          assert.match(err.message, /sub-customer/i);
          return true;
        }
      );

      // Verify parent remains active customer
      const parentCust = await getLocalCustomerById(db, parentId);
      assert.ok(parentCust);
      assert.equal(parentCust.isArchived, false);

      // Verify supplier was NOT created
      const supp = await getLocalSupplierById(db, parentId);
      assert.equal(supp, null);

      // Verify parent ledger entry remains intact
      const entries = await getLocalLedger(db, parentId);
      assert.equal(entries.length, 1);
      assert.equal(entries[0].id, 'entry-parent-1');
    });

    it('MUST reject converting a customer with multiple active sub-customers (e.g. 5 sub-stores)', async () => {
      const db = await getLocalDb();
      const parentId = 'parent-chain-mgr';

      await saveLocalCustomer(db, {
        id: parentId,
        businessId,
        name: 'Mega Chain Manager',
        phone: '+919999900000',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      // Create 5 active sub-customers
      for (let i = 1; i <= 5; i++) {
        await saveLocalCustomer(db, {
          id: `child-chain-${i}`,
          businessId,
          name: `Sub Outlet #${i}`,
          phone: `+91999990000${i}`,
          parentCustomerId: parentId,
          isArchived: false,
          createdAt: '2026-11-01T00:00:00.000Z',
          updatedAt: '2026-11-01T00:00:00.000Z',
        });
      }

      await assert.rejects(
        async () => {
          await convertCustomerToSupplier(db, parentId);
        },
        (err: Error) => {
          assert.match(err.message, /5 sub-customer/i);
          return true;
        }
      );
    });

    it('allows converting a customer if all previously attached sub-customers are archived', async () => {
      const db = await getLocalDb();
      const parentId = 'retired-parent-cust';
      const childId = 'archived-child-cust';

      await saveLocalCustomer(db, {
        id: parentId,
        businessId,
        name: 'Former Group Leader',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      await saveLocalCustomer(db, {
        id: childId,
        businessId,
        name: 'Closed Branch',
        parentCustomerId: parentId,
        isArchived: true, // Soft-deleted/archived
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      // Active sub-customer count is 0 -> conversion should succeed
      const supplierId = await convertCustomerToSupplier(db, parentId);
      assert.equal(supplierId, parentId);

      const supp = await getLocalSupplierById(db, supplierId);
      assert.ok(supp);
      assert.equal(supp.isArchived, false);
    });

    it('MUST reject converting a customer who IS a sub-customer (parentCustomerId != null)', async () => {
      const db = await getLocalDb();
      const parentId = 'distributor-parent';
      const childId = 'retail-child-1';

      await saveLocalCustomer(db, {
        id: parentId,
        businessId,
        name: 'Distributor Corp',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      await saveLocalCustomer(db, {
        id: childId,
        businessId,
        name: 'Retail Outlet East',
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      // Direct conversion must fail with error stating it is a sub-customer
      await assert.rejects(
        async () => {
          await convertCustomerToSupplier(db, childId);
        },
        (err: Error) => {
          assert.match(err.message, /independent/i);
          return true;
        }
      );

      // Verify sub-customer remains unchanged
      const childCust = await getLocalCustomerById(db, childId);
      assert.ok(childCust);
      assert.equal(childCust.parentCustomerId, parentId);
      assert.equal(childCust.isArchived, false);
    });

    it('succeeds converting a sub-customer once detached to independent customer', async () => {
      const db = await getLocalDb();
      const parentId = 'distributor-parent-2';
      const childId = 'retail-child-2';

      await saveLocalCustomer(db, {
        id: parentId,
        businessId,
        name: 'Distributor Corp 2',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      await saveLocalCustomer(db, {
        id: childId,
        businessId,
        name: 'Retail Outlet West',
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      // Detach to independent customer
      await updateLocalCustomerParent(childId, null);

      const independentCust = await getLocalCustomerById(db, childId);
      assert.ok(independentCust);
      assert.equal(independentCust.parentCustomerId, null);

      // Now conversion to supplier must succeed!
      const suppId = await convertCustomerToSupplier(db, childId);
      assert.equal(suppId, childId);

      const supp = await getLocalSupplierById(db, suppId);
      assert.ok(supp);
      assert.equal(supp.name, 'Retail Outlet West');
      assert.equal(supp.isArchived, false);
    });
  });

  // =========================================================================
  // Challenge 2: Round-trip conversion: Customer -> Supplier -> Customer
  // =========================================================================
  describe('Challenge 2: Deep Round-Trip Conversion & Field Integrity Verification', () => {
    it('Customer -> Supplier -> Customer round trip preserves 100% of entries, timestamps, notes, and attachments', async () => {
      const db = await getLocalDb();
      const partyId = 'deep-round-trip-party-77';

      // 1. Setup rich customer with unicode notes, emojis, address, and contact details
      const originalCustomer: Customer = {
        id: partyId,
        businessId,
        name: 'Sree Lakshmi Traders 🌾🛒',
        phone: '+919440123456',
        address: 'D.No 4-5/6, Main Market Road, Rajahmundry, AP - 533101',
        email: 'lakshmi.traders@example.in',
        notes:
          'Special terms: 30-day net credit.\nContact person: Venkat (Ph: 9440001122)\nGST verified: 37AAAAA0000A1Z5',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T08:15:30.123Z',
        updatedAt: '2026-11-01T08:15:30.123Z',
      };
      await saveLocalCustomer(db, originalCustomer);

      // 2. Setup 6 diverse ledger entries:
      // - Opening Balance (YOU_GAVE ₹2,500)
      // - YOU_GAVE ₹10,000 (credit sale with invoice ref & due date)
      // - YOU_GOT ₹4,000 (cash repayment)
      // - YOU_GAVE ₹7,500 (credit sale with attachment)
      // - YOU_GOT ₹1,000 (UPI payment)
      // - REVERSED entry with reversal reason
      const e1: LedgerEntry = {
        id: 'rt-entry-ob-1',
        businessId,
        customerId: partyId,
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GAVE',
        amountMinor: 250000,
        currency: 'INR',
        occurredAt: '2026-11-01T09:00:00.000Z',
        dueDate: null,
        description: 'Opening Balance for FY 26-27',
        paymentMethod: null,
        reference: 'OB-2026',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: 'user-admin-1',
        createdAt: '2026-11-01T09:00:00.000Z',
        updatedAt: '2026-11-01T09:00:00.000Z',
      };

      const e2: LedgerEntry = {
        id: 'rt-entry-sale-2',
        businessId,
        customerId: partyId,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 1000000,
        currency: 'INR',
        occurredAt: '2026-11-02T11:30:15.500Z',
        dueDate: '2026-12-02',
        description: '50 bags Basmati rice grade-A 🍚',
        paymentMethod: null,
        reference: 'INV-2026-089',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: 'user-sales-1',
        createdAt: '2026-11-02T11:30:15.500Z',
        updatedAt: '2026-11-02T11:30:15.500Z',
      };

      const e3: LedgerEntry = {
        id: 'rt-entry-pay-3',
        businessId,
        customerId: partyId,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 400000,
        currency: 'INR',
        occurredAt: '2026-11-05T14:20:00.000Z',
        dueDate: null,
        description: 'Cash payment counter slip #44',
        paymentMethod: 'CASH',
        reference: 'RCPT-044',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: 'user-cashier-1',
        createdAt: '2026-11-05T14:20:00.000Z',
        updatedAt: '2026-11-05T14:20:00.000Z',
      };

      const e4: LedgerEntry = {
        id: 'rt-entry-attach-4',
        businessId,
        customerId: partyId,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 750000,
        currency: 'INR',
        occurredAt: '2026-11-08T16:45:10.999Z',
        dueDate: '2026-11-30',
        description: '25 cartons refined sunflower oil 🌻',
        paymentMethod: null,
        reference: 'INV-2026-112',
        attachmentUri: 'file:///app/storage/attachments/inv_112_signed.pdf',
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: 'user-sales-1',
        createdAt: '2026-11-08T16:45:10.999Z',
        updatedAt: '2026-11-08T16:45:10.999Z',
      };

      const e5: LedgerEntry = {
        id: 'rt-entry-upi-5',
        businessId,
        customerId: partyId,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 100000,
        currency: 'INR',
        occurredAt: '2026-11-10T18:00:00.000Z',
        dueDate: null,
        description: 'GPay payment',
        paymentMethod: 'UPI',
        reference: 'UPI-REF-998877',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-10T18:00:00.000Z',
        updatedAt: '2026-11-10T18:00:00.000Z',
      };

      const e6: LedgerEntry = {
        id: 'rt-entry-rev-6',
        businessId,
        customerId: partyId,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-11-12T09:15:00.000Z',
        dueDate: null,
        description: 'Erroneous charge',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'REVERSED',
        reversalOfId: 'some-prior-id',
        reversalReason: 'Duplicate billing corrected',
        createdByUserId: 'user-admin-1',
        createdAt: '2026-11-12T09:15:00.000Z',
        updatedAt: '2026-11-12T09:20:00.000Z',
      };

      for (const entry of [e1, e2, e3, e4, e5, e6]) {
        await saveLocalLedgerEntry(db, entry);
      }

      // Add attachment tracking record
      await saveLocalAttachment(db, {
        id: 'att-inv-112',
        businessId,
        entityType: 'LEDGER_ENTRY',
        entityId: e4.id,
        localFilePath: 'file:///app/storage/attachments/inv_112_signed.pdf',
        fileKey: 'r2/attachments/inv_112_signed.pdf',
        fileName: 'inv_112_signed.pdf',
        contentType: 'application/pdf',
        fileSizeBytes: 45678,
        status: 'synced',
        createdAt: '2026-11-08T16:45:10.999Z',
        updatedAt: '2026-11-08T16:45:10.999Z',
      });

      // Verify baseline Customer balance before conversion:
      // Total Gave = 2,500 (OB) + 10,000 + 7,500 = 20,000 (2000000 paise)
      // Total Got = 4,000 + 1,000 = 5,000 (500000 paise)
      // Net Balance = +15,000 (1500000 paise, RECEIVABLE)
      const initialCustEntries = await getLocalLedger(db, partyId);
      assert.equal(initialCustEntries.length, 6);
      const initialCustBal = calculateCustomerBalance(initialCustEntries);
      assert.equal(initialCustBal.totalGaveMinor, 1750000); // e2 + e4 (posted gave)
      assert.equal(initialCustBal.openingReceivableMinor, 250000); // e1 (OB gave)
      assert.equal(initialCustBal.totalGotMinor, 500000); // e3 + e5 (got)
      assert.equal(initialCustBal.netBalanceMinor, 1500000); // 1750000 + 250000 - 500000 = 1500000
      assert.equal(initialCustBal.balanceType, 'RECEIVABLE');

      // =====================================================================
      // STEP 1: CONVERT CUSTOMER -> SUPPLIER
      // =====================================================================
      const convertedSupplierId = await convertCustomerToSupplier(db, partyId);
      assert.equal(convertedSupplierId, partyId);

      // Verify Customer table status: soft-deleted (is_archived = 1)
      const custMid = await getLocalCustomerById(db, partyId);
      assert.ok(custMid);
      assert.equal(custMid.isArchived, true);

      // Verify Supplier table status: active (is_archived = 0)
      const suppMid = await getLocalSupplierById(db, partyId);
      assert.ok(suppMid);
      assert.equal(suppMid.id, partyId);
      assert.equal(suppMid.name, originalCustomer.name);
      assert.equal(suppMid.phone, originalCustomer.phone);
      assert.equal(suppMid.address, originalCustomer.address);
      assert.equal(suppMid.email, originalCustomer.email);
      assert.equal(suppMid.notes, originalCustomer.notes);
      assert.equal(suppMid.isArchived, false);

      // Verify customer ledger table is clean (0 records for this customer)
      const custMidLedger = await getLocalLedger(db, partyId);
      assert.equal(custMidLedger.length, 0);

      // Verify supplier ledger entries migrated completely (6 records)
      const suppMidLedger = await getLocalSupplierLedger(db, partyId);
      assert.equal(suppMidLedger.length, 6);

      // Verify supplier balance is exact inverse of customer balance
      const suppMidBal = calculateSupplierBalance(suppMidLedger);
      assert.equal(suppMidBal.netBalanceMinor, -1500000);
      assert.equal(suppMidBal.balanceType, 'ADVANCE'); // We are owed ₹15,000

      const invariantMid = verifyConversionBalanceInvariant({
        customerBalance: initialCustBal,
        supplierBalance: suppMidBal,
      });
      assert.equal(invariantMid.invariantPreserved, true);

      // Verify attachment entity_type updated to SUPPLIER_LEDGER_ENTRY
      const attMid = await db.getFirstAsync<{ entity_type: string }>(
        `SELECT entity_type FROM attachments WHERE id = 'att-inv-112';`
      );
      assert.equal(attMid?.entity_type, 'SUPPLIER_LEDGER_ENTRY');

      // =====================================================================
      // STEP 2: CONVERT SUPPLIER -> CUSTOMER (ROUND TRIP COMPLETE)
      // =====================================================================
      const restoredCustomerId = await convertSupplierToCustomer(db, partyId);
      assert.equal(restoredCustomerId, partyId);

      // Verify Supplier table status: archived (is_archived = 1)
      const suppFinal = await getLocalSupplierById(db, partyId);
      assert.ok(suppFinal);
      assert.equal(suppFinal.isArchived, true);

      // Verify Customer table status: restored active & independent
      const custFinal = await getLocalCustomerById(db, partyId);
      assert.ok(custFinal);
      assert.equal(custFinal.id, originalCustomer.id);
      assert.equal(custFinal.name, originalCustomer.name);
      assert.equal(custFinal.phone, originalCustomer.phone);
      assert.equal(custFinal.address, originalCustomer.address);
      assert.equal(custFinal.email, originalCustomer.email);
      assert.equal(custFinal.notes, originalCustomer.notes);
      assert.equal(custFinal.parentCustomerId, null); // Always strictly independent
      assert.equal(custFinal.isArchived, false);

      // Verify supplier ledger table is clean (0 records for this supplier)
      const suppFinalLedger = await getLocalSupplierLedger(db, partyId);
      assert.equal(suppFinalLedger.length, 0);

      // Verify restored customer ledger entries (exactly 6 records)
      const custFinalLedger = await getLocalLedger(db, partyId);
      assert.equal(custFinalLedger.length, 6);

      // Exact field-by-field verification across all 6 entries
      const originalEntriesMap = new Map([e1, e2, e3, e4, e5, e6].map((e) => [e.id, e]));

      for (const restored of custFinalLedger) {
        const orig = originalEntriesMap.get(restored.id);
        assert.ok(orig, `Restored entry with ID ${restored.id} must exist in original set.`);

        assert.equal(restored.id, orig.id);
        assert.equal(restored.businessId, orig.businessId);
        assert.equal(restored.customerId, orig.customerId);
        assert.equal(restored.entryType, orig.entryType);
        assert.equal(restored.openingBalanceType, orig.openingBalanceType);
        assert.equal(restored.amountMinor, orig.amountMinor);
        assert.equal(restored.currency, orig.currency);
        assert.equal(restored.occurredAt, orig.occurredAt);
        assert.equal(restored.dueDate, orig.dueDate);
        assert.equal(restored.description, orig.description);
        assert.equal(restored.paymentMethod, orig.paymentMethod);
        assert.equal(restored.reference, orig.reference);
        assert.equal(restored.attachmentUri, orig.attachmentUri);
        assert.equal(restored.status, orig.status);
        assert.equal(restored.reversalOfId, orig.reversalOfId);
        assert.equal(restored.reversalReason, orig.reversalReason);
        assert.equal(restored.createdAt, orig.createdAt);
        assert.equal(restored.updatedAt, orig.updatedAt);
      }

      // Verify balance restored to exact original balance
      const custFinalBal = calculateCustomerBalance(custFinalLedger);
      assert.equal(custFinalBal.netBalanceMinor, initialCustBal.netBalanceMinor);
      assert.equal(custFinalBal.totalGaveMinor, initialCustBal.totalGaveMinor);
      assert.equal(custFinalBal.totalGotMinor, initialCustBal.totalGotMinor);
      assert.equal(custFinalBal.openingBalanceMinor, initialCustBal.openingBalanceMinor);
      assert.equal(custFinalBal.balanceType, initialCustBal.balanceType);

      // Verify attachment entity_type restored to LEDGER_ENTRY
      const attFinal = await db.getFirstAsync<{ entity_type: string }>(
        `SELECT entity_type FROM attachments WHERE id = 'att-inv-112';`
      );
      assert.equal(attFinal?.entity_type, 'LEDGER_ENTRY');

      // Verify 0 orphaned records left in either table
      const orphanSupplierEntries = await db.getAllAsync(
        `SELECT * FROM supplier_ledger_entries WHERE supplier_id = ?`,
        [partyId]
      );
      assert.equal(orphanSupplierEntries.length, 0);
    });

    it('supports round trip with a customer who has zero transactions', async () => {
      const db = await getLocalDb();
      const partyId = 'zero-tx-party-1';

      await saveLocalCustomer(db, {
        id: partyId,
        businessId,
        name: 'New Prospect Party',
        phone: '+919888877777',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      // 1. Convert to supplier
      await convertCustomerToSupplier(db, partyId);
      const supp = await getLocalSupplierById(db, partyId);
      assert.ok(supp);
      assert.equal(supp.isArchived, false);
      const suppEntries = await getLocalSupplierLedger(db, partyId);
      assert.equal(suppEntries.length, 0);

      // 2. Convert back to customer
      await convertSupplierToCustomer(db, partyId);
      const cust = await getLocalCustomerById(db, partyId);
      assert.ok(cust);
      assert.equal(cust.isArchived, false);
      const custEntries = await getLocalLedger(db, partyId);
      assert.equal(custEntries.length, 0);
    });
  });

  // =========================================================================
  // Challenge 3: Atomic Rollback & Error Resilience
  // =========================================================================
  describe('Challenge 3: Atomic Rollback on Database Failure / Constraint Violation', () => {
    it('MUST roll back completely if an error occurs during supplier ledger migration', async () => {
      const db = await getLocalDb();
      const customerId = 'atomic-fail-cust-1';

      await saveLocalCustomer(db, {
        id: customerId,
        businessId,
        name: 'Rollback Safety Cust',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      const entry: LedgerEntry = {
        id: 'atomic-e1',
        businessId,
        customerId,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 350000,
        currency: 'INR',
        occurredAt: '2026-11-01T12:00:00.000Z',
        dueDate: null,
        description: 'Crucial order',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T12:00:00.000Z',
        updatedAt: '2026-11-01T12:00:00.000Z',
      };
      await saveLocalLedgerEntry(db, entry);

      // Create a trigger that raises an error when writing to supplier_ledger_entries
      await db.execAsync(`
        CREATE TRIGGER abort_supplier_ledger_insert BEFORE INSERT ON supplier_ledger_entries
        BEGIN
          SELECT RAISE(ABORT, 'Simulated SQLite write/IO failure during conversion');
        END;
      `);

      // Conversion must abort and throw
      await assert.rejects(
        async () => {
          await convertCustomerToSupplier(db, customerId);
        },
        (err: Error) => {
          assert.match(err.message, /Simulated SQLite write\/IO failure/);
          return true;
        }
      );

      // Clean up trigger
      await db.execAsync(`DROP TRIGGER abort_supplier_ledger_insert;`);

      // Verify uncorrupted source state:
      // 1. Customer is still active
      const cust = await getLocalCustomerById(db, customerId);
      assert.ok(cust);
      assert.equal(cust.isArchived, false);

      // 2. Customer ledger entries are 100% intact
      const entries = await getLocalLedger(db, customerId);
      assert.equal(entries.length, 1);
      assert.equal(entries[0].id, 'atomic-e1');
      assert.equal(entries[0].amountMinor, 350000);

      // 3. No supplier row was created
      const supp = await getLocalSupplierById(db, customerId);
      assert.equal(supp, null);

      // 4. No orphan entries in supplier ledger
      const suppEntries = await getLocalSupplierLedger(db, customerId);
      assert.equal(suppEntries.length, 0);
    });

    it('MUST roll back completely if an error occurs during reverse supplier to customer conversion', async () => {
      const db = await getLocalDb();
      const supplierId = 'atomic-fail-supp-1';

      await saveLocalSupplier(db, {
        id: supplierId,
        businessId,
        name: 'Rollback Safety Supplier',
        phone: '+919988776655',
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 0,
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      const entry: SupplierLedgerEntry = {
        id: 'atomic-supp-e1',
        businessId,
        supplierId,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 800000,
        currency: 'INR',
        occurredAt: '2026-11-01T12:00:00.000Z',
        transactionDate: '2026-11-01T12:00:00.000Z',
        dueDate: null,
        description: 'Raw materials delivery',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        attachments: '[]',
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        isSynced: false,
        version: 1,
        createdAt: '2026-11-01T12:00:00.000Z',
        updatedAt: '2026-11-01T12:00:00.000Z',
      };
      await saveLocalSupplierTransaction(db, entry);

      // Create a trigger that raises an error when writing to ledger_entries
      await db.execAsync(`
        CREATE TRIGGER abort_customer_ledger_insert BEFORE INSERT ON ledger_entries
        BEGIN
          SELECT RAISE(ABORT, 'Simulated SQLite write error on customer ledger restore');
        END;
      `);

      // Reverse conversion must fail
      await assert.rejects(
        async () => {
          await convertSupplierToCustomer(db, supplierId);
        },
        (err: Error) => {
          assert.match(err.message, /Simulated SQLite write error/);
          return true;
        }
      );

      // Clean up trigger
      await db.execAsync(`DROP TRIGGER abort_customer_ledger_insert;`);

      // Verify supplier state is preserved intact:
      const supp = await getLocalSupplierById(db, supplierId);
      assert.ok(supp);
      assert.equal(supp.isArchived, false);

      const suppEntries = await getLocalSupplierLedger(db, supplierId);
      assert.equal(suppEntries.length, 1);
      assert.equal(suppEntries[0].id, 'atomic-supp-e1');

      // Verify customer is not present
      const cust = await getLocalCustomerById(db, supplierId);
      assert.equal(cust, null);
    });

    it('rejects conversion of an already archived party in either role', async () => {
      const db = await getLocalDb();

      // 1. Archived customer
      const archivedCustId = 'archived-cust-x';
      await saveLocalCustomer(db, {
        id: archivedCustId,
        businessId,
        name: 'Old Archived Customer',
        parentCustomerId: null,
        isArchived: true,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      await assert.rejects(
        async () => {
          await convertCustomerToSupplier(db, archivedCustId);
        },
        (err: Error) => {
          assert.match(err.message, /archived customer/i);
          return true;
        }
      );

      // 2. Archived supplier
      const archivedSuppId = 'archived-supp-y';
      await saveLocalSupplier(db, {
        id: archivedSuppId,
        businessId,
        name: 'Old Archived Supplier',
        isArchived: true,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      await assert.rejects(
        async () => {
          await convertSupplierToCustomer(db, archivedSuppId);
        },
        (err: Error) => {
          assert.match(err.message, /archived supplier/i);
          return true;
        }
      );
    });
  });

  // =========================================================================
  // Challenge 4: Transactions Added in Intermediate Role
  // =========================================================================
  describe('Challenge 4: Transactions Added in Intermediate Role', () => {
    it('correctly handles transactions added while in Supplier role when converting back to Customer', async () => {
      const db = await getLocalDb();
      const partyId = 'inter-party-1';

      // 1. Start as Customer with 1 sale: YOU_GAVE ₹5,000
      await saveLocalCustomer(db, {
        id: partyId,
        businessId,
        name: 'Hybrid Vendor-Client',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      await saveLocalLedgerEntry(db, {
        id: 'cust-entry-1',
        businessId,
        customerId: partyId,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 500000,
        currency: 'INR',
        occurredAt: '2026-11-01T10:00:00.000Z',
        dueDate: null,
        description: 'Customer sale item',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T10:00:00.000Z',
        updatedAt: '2026-11-01T10:00:00.000Z',
      });

      // 2. Convert to Supplier
      await convertCustomerToSupplier(db, partyId);

      // 3. Add a NEW transaction while in Supplier role: YOU_GOT ₹12,000 (materials purchased)
      await saveLocalSupplierTransaction(db, {
        id: 'supp-new-entry-2',
        businessId,
        supplierId: partyId,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 1200000,
        currency: 'INR',
        occurredAt: '2026-11-05T10:00:00.000Z',
        transactionDate: '2026-11-05T10:00:00.000Z',
        dueDate: null,
        description: 'Raw materials supply purchase',
        paymentMethod: null,
        reference: 'SUP-INV-44',
        attachmentUri: null,
        attachments: '[]',
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        isSynced: false,
        version: 1,
        createdAt: '2026-11-05T10:00:00.000Z',
        updatedAt: '2026-11-05T10:00:00.000Z',
      });

      // Total in supplier role: Gave 5,000; Got 12,000 -> Net = +7,000 (PAYABLE: we owe ₹7,000)
      const suppLedger = await getLocalSupplierLedger(db, partyId);
      assert.equal(suppLedger.length, 2);
      const suppBal = calculateSupplierBalance(suppLedger);
      assert.equal(suppBal.netBalanceMinor, 700000);
      assert.equal(suppBal.balanceType, 'PAYABLE');

      // 4. Convert back to Customer
      await convertSupplierToCustomer(db, partyId);

      // Verify Customer has both entries migrated seamlessly
      const custLedger = await getLocalLedger(db, partyId);
      assert.equal(custLedger.length, 2);

      // Customer balance: Gave 5,000; Got 12,000 -> Net = -7,000 (ADVANCE: customer paid advance / we owe party)
      const custBal = calculateCustomerBalance(custLedger);
      assert.equal(custBal.netBalanceMinor, -700000);
      assert.equal(custBal.balanceType, 'ADVANCE');

      assert.equal(suppBal.netBalanceMinor, -custBal.netBalanceMinor);
    });
  });

  // =========================================================================
  // Challenge 5: Dashboard Total Payables & Receivables Aggregation
  // =========================================================================
  describe('Challenge 5: Dashboard Metrics (Payables & Receivables Isolation)', () => {
    it('totalPayableMinor strictly sums active suppliers with netBalance > 0, excluding advances, settled, archived, and other businesses', async () => {
      const db = await getLocalDb();

      // 1. Supplier 1: Payable (netBalance > 0, merchant owes ₹500) -> MUST be included
      const supp1Id = 'supp-payable-1';
      await saveLocalSupplier(db, {
        id: supp1Id,
        businessId,
        name: 'Supplier Payable Alpha',
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });
      await saveLocalSupplierTransaction(db, {
        id: 's1-e1',
        businessId,
        supplierId: supp1Id,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 50000, // ₹500
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00.000Z',
        transactionDate: '2026-11-01T00:00:00.000Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      // 2. Supplier 2: Payable (netBalance > 0, merchant owes ₹300) -> MUST be included
      const supp2Id = 'supp-payable-2';
      await saveLocalSupplier(db, {
        id: supp2Id,
        businessId,
        name: 'Supplier Payable Beta',
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });
      await saveLocalSupplierTransaction(db, {
        id: 's2-e1',
        businessId,
        supplierId: supp2Id,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 30000, // ₹300
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00.000Z',
        transactionDate: '2026-11-01T00:00:00.000Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      // 3. Supplier 3: Advance (netBalance < 0, supplier owes merchant ₹200) -> MUST NOT be included in totalPayableMinor
      const supp3Id = 'supp-advance-3';
      await saveLocalSupplier(db, {
        id: supp3Id,
        businessId,
        name: 'Supplier Advance Gamma',
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });
      await saveLocalSupplierTransaction(db, {
        id: 's3-e1',
        businessId,
        supplierId: supp3Id,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 20000, // ₹200 advance paid
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00.000Z',
        transactionDate: '2026-11-01T00:00:00.000Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      // 4. Supplier 4: Settled (netBalance === 0) -> MUST NOT be included
      const supp4Id = 'supp-settled-4';
      await saveLocalSupplier(db, {
        id: supp4Id,
        businessId,
        name: 'Supplier Settled Delta',
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });
      await saveLocalSupplierTransaction(db, {
        id: 's4-e1',
        businessId,
        supplierId: supp4Id,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 10000,
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00.000Z',
        transactionDate: '2026-11-01T00:00:00.000Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });
      await saveLocalSupplierTransaction(db, {
        id: 's4-e2',
        businessId,
        supplierId: supp4Id,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 10000,
        currency: 'INR',
        occurredAt: '2026-11-02T00:00:00.000Z',
        transactionDate: '2026-11-02T00:00:00.000Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-02T00:00:00.000Z',
        updatedAt: '2026-11-02T00:00:00.000Z',
      });

      // 5. Supplier 5: Archived Supplier with large payable (₹1,000) -> MUST NOT be included!
      const supp5Id = 'supp-archived-5';
      await saveLocalSupplier(db, {
        id: supp5Id,
        businessId,
        name: 'Supplier Archived Epsilon',
        isArchived: true, // Archived!
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });
      await saveLocalSupplierTransaction(db, {
        id: 's5-e1',
        businessId,
        supplierId: supp5Id,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 100000, // ₹1,000
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00.000Z',
        transactionDate: '2026-11-01T00:00:00.000Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      // 6. Supplier 6: Other business tenant (₹2,000) -> MUST NOT be included!
      const supp6Id = 'supp-tenant2-6';
      await saveLocalSupplier(db, {
        id: supp6Id,
        businessId: businessId2, // Tenant 2
        name: 'Supplier Tenant2 Zeta',
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });
      await saveLocalSupplierTransaction(db, {
        id: 's6-e1',
        businessId: businessId2,
        supplierId: supp6Id,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 200000, // ₹2,000
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00.000Z',
        transactionDate: '2026-11-01T00:00:00.000Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      // 7. Customer A: Receivable (netBalance > 0, customer owes ₹400) -> In totalReceivableMinor
      const custAId = 'cust-receivable-a';
      await saveLocalCustomer(db, {
        id: custAId,
        businessId,
        name: 'Customer A',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'ca-e1',
        businessId,
        customerId: custAId,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 40000, // ₹400
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00.000Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      // 8. Customer B: Customer Advance (netBalance < 0, customer overpaid ₹150) -> MUST NOT affect totalPayableMinor!
      const custBId = 'cust-advance-b';
      await saveLocalCustomer(db, {
        id: custBId,
        businessId,
        name: 'Customer B Advance',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'cb-e1',
        businessId,
        customerId: custBId,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 15000, // ₹150 advance from customer
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00.000Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      // Now query dashboard metrics for businessId
      const metrics = await getLocalDashboardMetrics(db, businessId);

      // Total Receivable: Only Cust A (+₹400 = 40000 paise)
      assert.equal(metrics.totalReceivableMinor, 40000);

      // Total Payable: ONLY Supplier 1 (₹500 = 50000 paise) + Supplier 2 (₹300 = 30000 paise) = ₹800 (80000 paise)
      // Excludes:
      // - Supplier 3 (advance, -20000)
      // - Supplier 4 (settled, 0)
      // - Supplier 5 (archived, 100000)
      // - Supplier 6 (tenant 2, 200000)
      // - Customer B advance (-15000)
      assert.equal(metrics.totalPayableMinor, 80000);

      // Verify tenant 2 dashboard isolation
      const tenant2Metrics = await getLocalDashboardMetrics(db, businessId2);
      assert.equal(tenant2Metrics.totalPayableMinor, 200000);
      assert.equal(tenant2Metrics.totalReceivableMinor, 0);
    });
  });
});
