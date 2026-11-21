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
  saveLocalAttachment,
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

describe('Milestone M7: Feature F30 — Customer <-> Supplier Role Conversion (Atomic SQLite Persistence)', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  it('I1 & I2: Converts customer to supplier with zero data loss and exact balance inversion', async () => {
    const db = await getLocalDb();

    const customerId = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
    const customer: Customer = {
      id: customerId,
      businessId,
      name: 'Ramu General Stores',
      phone: '+919876543210',
      address: 'Main Bazar, Vijayawada',
      email: 'ramu@example.com',
      notes: 'Long-time customer transitioning to vendor',
      parentCustomerId: null,
      isArchived: false,
      createdAt: '2026-11-01T08:00:00Z',
      updatedAt: '2026-11-01T08:00:00Z',
    };
    await saveLocalCustomer(db, customer);

    // Add 3 ledger entries:
    // 1. YOU_GAVE ₹10,000 (credit given)
    // 2. YOU_GOT ₹3,000 (payment received)
    // 3. YOU_GAVE ₹5,000 (credit given with attachment)
    const e1: LedgerEntry = {
      id: 'e1-1111-4111-8111-111111111111',
      businessId,
      customerId,
      entryType: 'YOU_GAVE',
      openingBalanceType: null,
      amountMinor: 1000000,
      currency: 'INR',
      occurredAt: '2026-11-02T10:00:00Z',
      dueDate: '2026-11-20',
      description: 'Grain bags invoice #101',
      paymentMethod: null,
      reference: 'INV-101',
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-02T10:00:00Z',
      updatedAt: '2026-11-02T10:00:00Z',
    };

    const e2: LedgerEntry = {
      id: 'e2-2222-4222-8222-222222222222',
      businessId,
      customerId,
      entryType: 'YOU_GOT',
      openingBalanceType: null,
      amountMinor: 300000,
      currency: 'INR',
      occurredAt: '2026-11-03T11:00:00Z',
      dueDate: null,
      description: 'Partial UPI payment',
      paymentMethod: 'UPI',
      reference: 'UPI-987123',
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-03T11:00:00Z',
      updatedAt: '2026-11-03T11:00:00Z',
    };

    const e3: LedgerEntry = {
      id: 'e3-3333-4333-8333-333333333333',
      businessId,
      customerId,
      entryType: 'YOU_GAVE',
      openingBalanceType: null,
      amountMinor: 500000,
      currency: 'INR',
      occurredAt: '2026-11-04T12:00:00Z',
      dueDate: '2026-11-25',
      description: 'Sugar sacks invoice #102',
      paymentMethod: null,
      reference: 'INV-102',
      attachmentUri: 'file:///data/bill102.pdf',
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-04T12:00:00Z',
      updatedAt: '2026-11-04T12:00:00Z',
    };

    await saveLocalLedgerEntry(db, e1);
    await saveLocalLedgerEntry(db, e2);
    await saveLocalLedgerEntry(db, e3);

    // Verify pre-conversion customer balance:
    // Gave: 15,000; Got: 3,000 -> Net = +12,000 (1200000 paise, "You will get ₹12,000")
    const custPreEntries = await getLocalLedger(db, customerId);
    assert.equal(custPreEntries.length, 3);
    const custPreBal = calculateCustomerBalance(custPreEntries);
    assert.equal(custPreBal.totalGaveMinor, 1500000);
    assert.equal(custPreBal.totalGotMinor, 300000);
    assert.equal(custPreBal.netBalanceMinor, 1200000);
    assert.equal(custPreBal.balanceType, 'RECEIVABLE');

    // Perform conversion: Customer -> Supplier
    const resultingSupplierId = await convertCustomerToSupplier(db, customerId);
    assert.equal(resultingSupplierId, customerId); // Identity preserved

    // Verify Customer is archived
    const custAfter = await getLocalCustomerById(db, customerId);
    assert.ok(custAfter);
    assert.equal(custAfter.isArchived, true);

    // Verify old customer ledger entries are cleaned up from ledger_entries
    const oldCustEntries = await getLocalLedger(db, customerId);
    assert.equal(oldCustEntries.length, 0);

    // Verify Supplier exists and is active
    const supp = await getLocalSupplierById(db, resultingSupplierId);
    assert.ok(supp);
    assert.equal(supp.id, customerId);
    assert.equal(supp.name, 'Ramu General Stores');
    assert.equal(supp.phone, '+919876543210');
    assert.equal(supp.isArchived, false);

    // Verify Supplier ledger entries migrated 100%
    const suppEntries = await getLocalSupplierLedger(db, resultingSupplierId);
    assert.equal(suppEntries.length, 3);

    // Verify entry fields preserved
    assert.equal(suppEntries[0].id, e1.id);
    assert.equal(suppEntries[0].amountMinor, 1000000);
    assert.equal(suppEntries[0].entryType, 'YOU_GAVE');
    assert.equal(suppEntries[0].reference, 'INV-101');

    assert.equal(suppEntries[1].id, e2.id);
    assert.equal(suppEntries[1].amountMinor, 300000);
    assert.equal(suppEntries[1].entryType, 'YOU_GOT');
    assert.equal(suppEntries[1].paymentMethod, 'UPI');

    assert.equal(suppEntries[2].id, e3.id);
    assert.equal(suppEntries[2].amountMinor, 500000);
    assert.equal(suppEntries[2].attachmentUri, 'file:///data/bill102.pdf');

    // Verify post-conversion Supplier balance:
    // Gave: 15,000; Got: 3,000 -> Net = -12,000 (-1200000 paise, "You will get ₹12,000" advance)
    const suppBal = calculateSupplierBalance(suppEntries);
    assert.equal(suppBal.totalGaveMinor, 1500000);
    assert.equal(suppBal.totalGotMinor, 300000);
    assert.equal(suppBal.netBalanceMinor, -1200000);
    assert.equal(suppBal.balanceType, 'ADVANCE'); // Same financial meaning: merchant is owed ₹12,000!

    const invariantCheck = verifyConversionBalanceInvariant({
      customerBalance: custPreBal,
      supplierBalance: suppBal,
    });
    assert.equal(invariantCheck.invariantPreserved, true);
  });

  it('I3: Verifies active and archived visibility lists after conversion', async () => {
    const db = await getLocalDb();

    const customerId = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';
    const customer: Customer = {
      id: customerId,
      businessId,
      name: 'Kavitha Enterprises',
      phone: '+919123456789',
      address: null,
      email: null,
      notes: null,
      parentCustomerId: null,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    };
    await saveLocalCustomer(db, customer);

    // Before conversion
    const custsBefore = await getLocalCustomers(db, businessId);
    assert.equal(
      custsBefore.some((c) => c.id === customerId),
      true
    );
    const suppsBefore = await getLocalSuppliers(db, businessId);
    assert.equal(
      suppsBefore.some((s) => s.id === customerId),
      false
    );

    // Convert
    await convertCustomerToSupplier(db, customerId);

    // After conversion
    const custsAfter = await getLocalCustomers(db, businessId);
    assert.equal(
      custsAfter.some((c) => c.id === customerId),
      false
    );
    const suppsAfter = await getLocalSuppliers(db, businessId);
    assert.equal(
      suppsAfter.some((s) => s.id === customerId),
      true
    );
  });

  it('I4: Blocks conversion of customer with active sub-customers and leaves records intact', async () => {
    const db = await getLocalDb();

    const parentId = 'cccccccc-3333-4333-8333-cccccccccccc';
    const childId = 'dddddddd-4444-4444-8444-dddddddddddd';

    const parentCust: Customer = {
      id: parentId,
      businessId,
      name: 'Parent Wholesale Co',
      phone: null,
      address: null,
      email: null,
      notes: null,
      parentCustomerId: null,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    };
    const childCust: Customer = {
      id: childId,
      businessId,
      name: 'Child Branch 1',
      phone: null,
      address: null,
      email: null,
      notes: null,
      parentCustomerId: parentId,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    };

    await saveLocalCustomer(db, parentCust);
    await saveLocalCustomer(db, childCust);

    // Attempt to convert parent
    await assert.rejects(
      async () => {
        await convertCustomerToSupplier(db, parentId);
      },
      (err: Error) => {
        assert.match(err.message, /sub-customer/i);
        return true;
      }
    );

    // Verify parent is still an active customer
    const parentStill = await getLocalCustomerById(db, parentId);
    assert.ok(parentStill);
    assert.equal(parentStill.isArchived, false);

    // Verify no supplier was created
    const supp = await getLocalSupplierById(db, parentId);
    assert.equal(supp, null);
  });

  it('I5: Blocks direct conversion of a sub-customer without first making independent', async () => {
    const db = await getLocalDb();

    const parentId = 'eeeeeeee-5555-4555-8555-eeeeeeeeeeee';
    const childId = 'ffffffff-6666-4666-8666-ffffffffffff';

    await saveLocalCustomer(db, {
      id: parentId,
      businessId,
      name: 'Parent Co',
      parentCustomerId: null,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });
    await saveLocalCustomer(db, {
      id: childId,
      businessId,
      name: 'Child Co',
      parentCustomerId: parentId,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    await assert.rejects(
      async () => {
        await convertCustomerToSupplier(db, childId);
      },
      (err: Error) => {
        assert.match(err.message, /independent/i);
        return true;
      }
    );
  });

  it('I6: Performs atomic rollback on simulated database migration failure', async () => {
    const db = await getLocalDb();

    const customerId = 'fail-test-id-1111';
    await saveLocalCustomer(db, {
      id: customerId,
      businessId,
      name: 'Rollback Test Customer',
      parentCustomerId: null,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    const entry: LedgerEntry = {
      id: 'fail-entry-1',
      businessId,
      customerId,
      entryType: 'YOU_GAVE',
      openingBalanceType: null,
      amountMinor: 50000,
      currency: 'INR',
      occurredAt: '2026-11-01T00:00:00Z',
      dueDate: null,
      description: 'Test entry',
      paymentMethod: null,
      reference: null,
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    };
    await saveLocalLedgerEntry(db, entry);

    // Corrupt supplier_ledger_entries with a trigger or simulated error
    await db.execAsync(`
      CREATE TRIGGER fail_trigger BEFORE INSERT ON supplier_ledger_entries
      BEGIN
        SELECT RAISE(FAIL, 'Simulated disk/write failure in transaction');
      END;
    `);

    await assert.rejects(
      async () => {
        await convertCustomerToSupplier(db, customerId);
      },
      (err: Error) => {
        assert.match(err.message, /Simulated disk\/write failure/);
        return true;
      }
    );

    // Drop trigger
    await db.execAsync(`DROP TRIGGER fail_trigger;`);

    // Verify transaction rolled back completely:
    // Customer must still be active
    const custStill = await getLocalCustomerById(db, customerId);
    assert.ok(custStill);
    assert.equal(custStill.isArchived, false);

    // Customer entry must still be in ledger_entries
    const entriesStill = await getLocalLedger(db, customerId);
    assert.equal(entriesStill.length, 1);

    // Supplier table must NOT have this supplier
    const supp = await getLocalSupplierById(db, customerId);
    assert.equal(supp, null);
  });

  it('I7: Converts supplier to customer restoring independent customer role and ledger', async () => {
    const db = await getLocalDb();

    const supplierId = 'supp-to-cust-1111';
    const supplier: Supplier = {
      id: supplierId,
      businessId,
      name: 'Anil Fertilisers Supplier',
      phone: '+919900112233',
      address: 'Guntur Rd',
      email: null,
      gstin: '37ABCDE1234F1Z1',
      notes: null,
      openingBalanceMinor: 0,
      openingBalanceType: 'YOU_GOT',
      isArchived: false,
      createdAt: '2026-11-05T00:00:00Z',
      updatedAt: '2026-11-05T00:00:00Z',
    };
    await saveLocalSupplier(db, supplier);

    // Supplier entry: YOU_GOT ₹20,000 (purchased fertilizer on credit)
    const se1: SupplierLedgerEntry = {
      id: 'se1-1111',
      businessId,
      supplierId,
      entryType: 'YOU_GOT',
      openingBalanceType: null,
      amountMinor: 2000000,
      currency: 'INR',
      occurredAt: '2026-11-06T10:00:00Z',
      dueDate: null,
      description: '50 bags DAP fertilizer',
      paymentMethod: null,
      reference: 'INV-SUP-901',
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-06T10:00:00Z',
      updatedAt: '2026-11-06T10:00:00Z',
    };

    // Supplier entry: YOU_GAVE ₹8,000 (paid cash)
    const se2: SupplierLedgerEntry = {
      id: 'se2-2222',
      businessId,
      supplierId,
      entryType: 'YOU_GAVE',
      openingBalanceType: null,
      amountMinor: 800000,
      currency: 'INR',
      occurredAt: '2026-11-07T12:00:00Z',
      dueDate: null,
      description: 'Cash payment',
      paymentMethod: 'CASH',
      reference: null,
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-07T12:00:00Z',
      updatedAt: '2026-11-07T12:00:00Z',
    };

    await saveLocalSupplierTransaction(db, se1);
    await saveLocalSupplierTransaction(db, se2);

    const suppBalPre = calculateSupplierBalance([se1, se2]);
    assert.equal(suppBalPre.netBalanceMinor, 1200000); // Merchant owes ₹12,000 (PAYABLE)

    // Convert Supplier -> Customer
    const resultingCustId = await convertSupplierToCustomer(db, supplierId);
    assert.equal(resultingCustId, supplierId);

    // Verify Supplier archived
    const suppAfter = await getLocalSupplierById(db, supplierId);
    assert.ok(suppAfter);
    assert.equal(suppAfter.isArchived, true);

    // Verify Customer created as independent
    const cust = await getLocalCustomerById(db, resultingCustId);
    assert.ok(cust);
    assert.equal(cust.name, 'Anil Fertilisers Supplier');
    assert.equal(cust.parentCustomerId, null); // Strictly independent
    assert.equal(cust.isArchived, false);

    // Verify ledger entries in ledger_entries
    const custEntries = await getLocalLedger(db, resultingCustId);
    assert.equal(custEntries.length, 2);
    assert.equal(custEntries[0].id, se1.id);
    assert.equal(custEntries[1].id, se2.id);

    // Customer balance: Got 20,000; Gave 8,000 -> Net = -12,000 ("You will give ₹12,000")
    const custBalPost = calculateCustomerBalance(custEntries);
    assert.equal(custBalPost.netBalanceMinor, -1200000);
    assert.equal(custBalPost.balanceType, 'ADVANCE'); // We owe party ₹12,000

    assert.equal(suppBalPre.netBalanceMinor, -custBalPost.netBalanceMinor);
  });

  it('I8: Round-trip idempotency: Customer -> Supplier -> Customer restores original state with 0 orphans', async () => {
    const db = await getLocalDb();

    const partyId = 'round-trip-party-1';
    await saveLocalCustomer(db, {
      id: partyId,
      businessId,
      name: 'Round Trip Party',
      phone: '+919999988888',
      address: 'Industrial Estate',
      email: 'roundtrip@example.com',
      notes: 'Testing round trip conversion',
      parentCustomerId: null,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    const entry: LedgerEntry = {
      id: 'rt-entry-1',
      businessId,
      customerId: partyId,
      entryType: 'YOU_GAVE',
      openingBalanceType: null,
      amountMinor: 250000,
      currency: 'INR',
      occurredAt: '2026-11-02T00:00:00Z',
      dueDate: null,
      description: 'Goods initial sale',
      paymentMethod: null,
      reference: 'INV-RT-1',
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-02T00:00:00Z',
      updatedAt: '2026-11-02T00:00:00Z',
    };
    await saveLocalLedgerEntry(db, entry);

    // 1. Convert to Supplier
    await convertCustomerToSupplier(db, partyId);

    // 2. Convert back to Customer
    await convertSupplierToCustomer(db, partyId);

    // Customer must be active and independent
    const finalCust = await getLocalCustomerById(db, partyId);
    assert.ok(finalCust);
    assert.equal(finalCust.isArchived, false);
    assert.equal(finalCust.parentCustomerId, null);

    // Supplier must be archived
    const finalSupp = await getLocalSupplierById(db, partyId);
    assert.ok(finalSupp);
    assert.equal(finalSupp.isArchived, true);

    // Exactly 1 entry in ledger_entries, 0 entries in supplier_ledger_entries
    const custEntries = await getLocalLedger(db, partyId);
    assert.equal(custEntries.length, 1);
    assert.equal(custEntries[0].id, 'rt-entry-1');
    assert.equal(custEntries[0].amountMinor, 250000);

    const suppEntries = await getLocalSupplierLedger(db, partyId);
    assert.equal(suppEntries.length, 0);
  });

  it('I9: Relinks attachments entity_type when moving between customer and supplier', async () => {
    const db = await getLocalDb();

    const partyId = 'party-attach-test';
    await saveLocalCustomer(db, {
      id: partyId,
      businessId,
      name: 'Attachment Relink Party',
      parentCustomerId: null,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    const entryId = 'entry-with-attachment-1';
    await saveLocalLedgerEntry(db, {
      id: entryId,
      businessId,
      customerId: partyId,
      entryType: 'YOU_GAVE',
      openingBalanceType: null,
      amountMinor: 50000,
      currency: 'INR',
      occurredAt: '2026-11-01T00:00:00Z',
      dueDate: null,
      description: 'With attachment',
      paymentMethod: null,
      reference: null,
      attachmentUri: 'file:///local/receipt.jpg',
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    // Record in attachments table
    const now = new Date().toISOString();
    await saveLocalAttachment(db, {
      id: 'att-1',
      businessId,
      entityType: 'LEDGER_ENTRY',
      entityId: entryId,
      localFilePath: 'file:///local/receipt.jpg',
      fileKey: 'key/receipt.jpg',
      fileName: 'receipt.jpg',
      contentType: 'image/jpeg',
      fileSizeBytes: 2048,
      status: 'pending_upload',
      createdAt: now,
      updatedAt: now,
    });

    // 1. Convert to Supplier
    await convertCustomerToSupplier(db, partyId);

    // Verify attachment entity_type updated to SUPPLIER_LEDGER_ENTRY
    const attRow1 = await db.getFirstAsync<{ entity_type: string }>(
      `SELECT entity_type FROM attachments WHERE id = 'att-1';`
    );
    assert.equal(attRow1?.entity_type, 'SUPPLIER_LEDGER_ENTRY');

    // 2. Convert back to Customer
    await convertSupplierToCustomer(db, partyId);

    // Verify attachment entity_type restored to LEDGER_ENTRY
    const attRow2 = await db.getFirstAsync<{ entity_type: string }>(
      `SELECT entity_type FROM attachments WHERE id = 'att-1';`
    );
    assert.equal(attRow2?.entity_type, 'LEDGER_ENTRY');
  });

  it('I10: Converts customer to supplier with legacy NULL opening balance without balance flip', async () => {
    const db = await getLocalDb();

    const customerId = 'cust-legacy-null-ob-1';
    await saveLocalCustomer(db, {
      id: customerId,
      businessId,
      name: 'Legacy Null OB Customer',
      phone: '+919876543299',
      address: 'Main Market',
      email: null,
      notes: 'Customer with legacy null openingBalanceType',
      parentCustomerId: null,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    // Directly insert legacy row with opening_balance_type = NULL in SQLite
    const now = '2026-11-01T00:00:00Z';
    await db.runAsync(
      `INSERT INTO ledger_entries (
         id, business_id, customer_id, entry_type, opening_balance_type,
         amount_minor, currency, occurred_at, due_date, description,
         payment_method, reference, attachment_uri, status, reversal_of_id,
         reversal_reason, created_by_user_id, created_at, updated_at
       ) VALUES (?, ?, ?, 'OPENING_BALANCE', NULL, 500000, 'INR', ?, NULL, 'Legacy Opening Balance', NULL, NULL, NULL, 'POSTED', NULL, NULL, NULL, ?, ?)`,
      ['entry-legacy-null-1', businessId, customerId, now, now, now]
    );

    // Also add regular transaction: YOU_GAVE ₹2,000
    await saveLocalLedgerEntry(db, {
      id: 'entry-gave-2',
      businessId,
      customerId,
      entryType: 'YOU_GAVE',
      openingBalanceType: null,
      amountMinor: 200000,
      currency: 'INR',
      occurredAt: '2026-11-02T00:00:00Z',
      dueDate: null,
      description: 'Sale on credit',
      paymentMethod: null,
      reference: null,
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-02T00:00:00Z',
      updatedAt: '2026-11-02T00:00:00Z',
    });

    // Pre-conversion customer balance check:
    // Opening balance (null defaults to YOU_GAVE = ₹5,000 receivable) + Gave ₹2,000 = ₹7,000 Net Receivable (+700000)
    const custPreEntries = await getLocalLedger(db, customerId);
    assert.equal(custPreEntries.length, 2);
    const custPreBal = calculateCustomerBalance(custPreEntries);
    assert.equal(custPreBal.openingReceivableMinor, 500000);
    assert.equal(custPreBal.totalGaveMinor, 200000);
    assert.equal(custPreBal.netBalanceMinor, 700000);
    assert.equal(custPreBal.balanceType, 'RECEIVABLE');

    // Convert Customer -> Supplier
    const resultingSupplierId = await convertCustomerToSupplier(db, customerId);
    assert.equal(resultingSupplierId, customerId);

    // Verify SQLite supplier_ledger_entries row has normalized opening_balance_type
    const rawRow = await db.getFirstAsync<{ opening_balance_type: string | null }>(
      `SELECT opening_balance_type FROM supplier_ledger_entries WHERE id = 'entry-legacy-null-1'`
    );
    assert.equal(rawRow?.opening_balance_type, 'YOU_GAVE');

    // Post-conversion supplier balance check:
    // Opening balance was receivable (+₹5,000), so for supplier it is advance (-₹5,000)
    // Gave ₹2,000 to supplier = advance payment (-₹2,000)
    // Net Supplier Balance = -₹7,000 (-700000, ADVANCE)
    const suppEntries = await getLocalSupplierLedger(db, resultingSupplierId);
    assert.equal(suppEntries.length, 2);
    const suppBal = calculateSupplierBalance(suppEntries);
    assert.equal(suppBal.openingAdvanceMinor, 500000);
    assert.equal(suppBal.totalGaveMinor, 200000);
    assert.equal(suppBal.netBalanceMinor, -700000);
    assert.equal(suppBal.balanceType, 'ADVANCE');

    // Verify mathematical symmetry invariant: Supplier Net === -1 * Customer Net
    const inv = verifyConversionBalanceInvariant({
      customerBalance: custPreBal,
      supplierBalance: suppBal,
    });
    assert.equal(inv.invariantPreserved, true);
    assert.equal(suppBal.netBalanceMinor, -custPreBal.netBalanceMinor);
  });

  it('I11: Converts supplier to customer with legacy NULL opening balance without balance flip', async () => {
    const db = await getLocalDb();

    const supplierId = 'supp-legacy-null-ob-1';
    await saveLocalSupplier(db, {
      id: supplierId,
      businessId,
      name: 'Legacy Null OB Supplier',
      phone: '+919876543288',
      address: 'Industrial Area',
      email: null,
      gstin: null,
      notes: 'Supplier with legacy null openingBalanceType',
      openingBalanceMinor: 0,
      openingBalanceType: 'YOU_GOT',
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    // Directly insert legacy row with opening_balance_type = NULL in supplier_ledger_entries
    const now = '2026-11-01T00:00:00Z';
    await db.runAsync(
      `INSERT INTO supplier_ledger_entries (
         id, business_id, supplier_id, entry_type, opening_balance_type,
         amount_minor, currency, occurred_at, transaction_date, due_date, description,
         payment_method, reference, attachment_uri, attachments, status, reversal_of_id,
         reversal_reason, created_by_user_id, is_synced, version, created_at, updated_at
       ) VALUES (?, ?, ?, 'OPENING_BALANCE', NULL, 400000, 'INR', ?, ?, NULL, 'Legacy Supplier Opening', NULL, NULL, NULL, '[]', 'POSTED', NULL, NULL, NULL, 0, 1, ?, ?)`,
      ['supp-entry-null-1', businessId, supplierId, now, now, now, now]
    );

    // Also add regular transaction: YOU_GOT ₹3,000 (credit purchase)
    await saveLocalSupplierTransaction(db, {
      id: 'supp-entry-got-2',
      businessId,
      supplierId,
      entryType: 'YOU_GOT',
      openingBalanceType: null,
      amountMinor: 300000,
      currency: 'INR',
      occurredAt: '2026-11-02T00:00:00Z',
      transactionDate: '2026-11-02T00:00:00Z',
      dueDate: null,
      description: 'Raw materials credit',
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
      createdAt: '2026-11-02T00:00:00Z',
      updatedAt: '2026-11-02T00:00:00Z',
    });

    // Pre-conversion supplier balance check:
    // Opening balance (null defaults to YOU_GOT = ₹4,000 payable) + Got ₹3,000 = ₹7,000 Net Payable (+700000)
    const suppPreEntries = await getLocalSupplierLedger(db, supplierId);
    assert.equal(suppPreEntries.length, 2);
    const suppPreBal = calculateSupplierBalance(suppPreEntries);
    assert.equal(suppPreBal.openingPayableMinor, 400000);
    assert.equal(suppPreBal.totalGotMinor, 300000);
    assert.equal(suppPreBal.netBalanceMinor, 700000);
    assert.equal(suppPreBal.balanceType, 'PAYABLE');

    // Convert Supplier -> Customer
    const resultingCustId = await convertSupplierToCustomer(db, supplierId);
    assert.equal(resultingCustId, supplierId);

    // Verify SQLite ledger_entries row has normalized opening_balance_type
    const rawRow = await db.getFirstAsync<{ opening_balance_type: string | null }>(
      `SELECT opening_balance_type FROM ledger_entries WHERE id = 'supp-entry-null-1'`
    );
    assert.equal(rawRow?.opening_balance_type, 'YOU_GOT');

    // Post-conversion customer balance check:
    // Opening balance was payable (+₹4,000), so for customer it is advance (-₹4,000)
    // Got ₹3,000 from customer = advance (-₹3,000)
    // Net Customer Balance = -₹7,000 (-700000, ADVANCE)
    const custEntries = await getLocalLedger(db, resultingCustId);
    assert.equal(custEntries.length, 2);
    const custBal = calculateCustomerBalance(custEntries);
    assert.equal(custBal.openingAdvanceMinor, 400000);
    assert.equal(custBal.totalGotMinor, 300000);
    assert.equal(custBal.netBalanceMinor, -700000);
    assert.equal(custBal.balanceType, 'ADVANCE');

    // Verify mathematical symmetry invariant: Customer Net === -1 * Supplier Net
    const inv = verifyConversionBalanceInvariant({
      customerBalance: custBal,
      supplierBalance: suppPreBal,
    });
    assert.equal(inv.invariantPreserved, true);
    assert.equal(custBal.netBalanceMinor, -suppPreBal.netBalanceMinor);
  });

  it('I12: Round-trip conversion with legacy NULL opening balance preserves exact state idempotently', async () => {
    const db = await getLocalDb();

    const partyId = 'round-trip-null-ob-party';
    await saveLocalCustomer(db, {
      id: partyId,
      businessId,
      name: 'Round Trip Null OB Party',
      parentCustomerId: null,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    const now = '2026-11-01T00:00:00Z';
    await db.runAsync(
      `INSERT INTO ledger_entries (
         id, business_id, customer_id, entry_type, opening_balance_type,
         amount_minor, currency, occurred_at, status, created_at, updated_at
       ) VALUES (?, ?, ?, 'OPENING_BALANCE', NULL, 100000, 'INR', ?, 'POSTED', ?, ?)`,
      ['rt-null-ob-entry', businessId, partyId, now, now, now]
    );

    const initialCustEntries = await getLocalLedger(db, partyId);
    const initialCustBal = calculateCustomerBalance(initialCustEntries);
    assert.equal(initialCustBal.netBalanceMinor, 100000);

    // 1. Convert to Supplier
    await convertCustomerToSupplier(db, partyId);
    const suppEntries = await getLocalSupplierLedger(db, partyId);
    const suppBal = calculateSupplierBalance(suppEntries);
    assert.equal(suppBal.netBalanceMinor, -100000);
    assert.equal(suppEntries[0].openingBalanceType, 'YOU_GAVE');

    // 2. Convert back to Customer
    await convertSupplierToCustomer(db, partyId);
    const finalCustEntries = await getLocalLedger(db, partyId);
    const finalCustBal = calculateCustomerBalance(finalCustEntries);
    assert.equal(finalCustBal.netBalanceMinor, 100000);
    assert.equal(finalCustEntries[0].openingBalanceType, 'YOU_GAVE');
  });

  it('I13: Double round-trip (Customer -> Supplier -> Customer -> Supplier -> Customer) on legacy null opening balance with mixed transactions & attachments', async () => {
    const db = await getLocalDb();

    const partyId = 'cust-double-rt-legacy-null';
    await saveLocalCustomer(db, {
      id: partyId,
      businessId,
      name: 'Double RT Legacy Null Party',
      phone: '+919900011223',
      parentCustomerId: null,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    // 1. Insert legacy null opening balance row
    const now = '2026-11-01T00:00:00Z';
    await db.runAsync(
      `INSERT INTO ledger_entries (
         id, business_id, customer_id, entry_type, opening_balance_type,
         amount_minor, currency, occurred_at, status, created_at, updated_at
       ) VALUES (?, ?, ?, 'OPENING_BALANCE', NULL, 500000, 'INR', ?, 'POSTED', ?, ?)`,
      ['e-double-rt-ob', businessId, partyId, now, now, now]
    );

    // 2. Insert regular YOU_GAVE and YOU_GOT entries
    await saveLocalLedgerEntry(db, {
      id: 'e-double-rt-gave-1',
      businessId,
      customerId: partyId,
      entryType: 'YOU_GAVE',
      openingBalanceType: null,
      amountMinor: 200000,
      currency: 'INR',
      occurredAt: '2026-11-02T00:00:00Z',
      dueDate: '2026-12-01',
      description: 'Credit sale invoice #100',
      paymentMethod: null,
      reference: 'INV-100',
      attachmentUri: 'file:///data/invoice-100.pdf',
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-02T00:00:00Z',
      updatedAt: '2026-11-02T00:00:00Z',
    });

    await saveLocalLedgerEntry(db, {
      id: 'e-double-rt-got-1',
      businessId,
      customerId: partyId,
      entryType: 'YOU_GOT',
      openingBalanceType: null,
      amountMinor: 150000,
      currency: 'INR',
      occurredAt: '2026-11-03T00:00:00Z',
      dueDate: null,
      description: 'UPI partial payment',
      paymentMethod: 'UPI',
      reference: 'UPI-100',
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-03T00:00:00Z',
      updatedAt: '2026-11-03T00:00:00Z',
    });

    await saveLocalAttachment(db, {
      id: 'att-double-rt-1',
      businessId,
      entityType: 'LEDGER_ENTRY',
      entityId: 'e-double-rt-gave-1',
      localFilePath: 'file:///data/invoice-100.pdf',
      fileKey: 'keys/invoice-100.pdf',
      fileName: 'invoice-100.pdf',
      contentType: 'application/pdf',
      fileSizeBytes: 2048,
      status: 'synced',
      createdAt: '2026-11-02T00:00:00Z',
      updatedAt: '2026-11-02T00:00:00Z',
    });

    // Initial Customer Balance: 500k + 200k - 150k = 550k (RECEIVABLE)
    const cBal0 = calculateCustomerBalance(await getLocalLedger(db, partyId));
    assert.equal(cBal0.netBalanceMinor, 550000);
    assert.equal(cBal0.balanceType, 'RECEIVABLE');

    // --- ROUND TRIP 1 ---
    // Hop 1: Customer -> Supplier
    await convertCustomerToSupplier(db, partyId);
    const sEntries1 = await getLocalSupplierLedger(db, partyId);
    assert.equal(sEntries1.length, 3);
    const sBal1 = calculateSupplierBalance(sEntries1);
    assert.equal(sBal1.netBalanceMinor, -550000);
    assert.equal(sBal1.balanceType, 'ADVANCE');
    assert.equal(
      verifyConversionBalanceInvariant({ customerBalance: cBal0, supplierBalance: sBal1 })
        .invariantPreserved,
      true
    );

    const attHop1 = await db.getFirstAsync<{ entity_type: string }>(
      `SELECT entity_type FROM attachments WHERE id = 'att-double-rt-1'`
    );
    assert.equal(attHop1?.entity_type, 'SUPPLIER_LEDGER_ENTRY');

    // Hop 2: Supplier -> Customer
    await convertSupplierToCustomer(db, partyId);
    const cEntries1 = await getLocalLedger(db, partyId);
    assert.equal(cEntries1.length, 3);
    const cBal1 = calculateCustomerBalance(cEntries1);
    assert.equal(cBal1.netBalanceMinor, 550000);
    assert.equal(cBal1.balanceType, 'RECEIVABLE');

    const attHop2 = await db.getFirstAsync<{ entity_type: string }>(
      `SELECT entity_type FROM attachments WHERE id = 'att-double-rt-1'`
    );
    assert.equal(attHop2?.entity_type, 'LEDGER_ENTRY');

    // --- ROUND TRIP 2 ---
    // Hop 3: Customer -> Supplier
    await convertCustomerToSupplier(db, partyId);
    const sEntries2 = await getLocalSupplierLedger(db, partyId);
    assert.equal(sEntries2.length, 3);
    const sBal2 = calculateSupplierBalance(sEntries2);
    assert.equal(sBal2.netBalanceMinor, -550000);
    assert.equal(sBal2.balanceType, 'ADVANCE');

    // Hop 4: Supplier -> Customer
    await convertSupplierToCustomer(db, partyId);
    const cEntries2 = await getLocalLedger(db, partyId);
    assert.equal(cEntries2.length, 3);
    const cBal2 = calculateCustomerBalance(cEntries2);
    assert.equal(cBal2.netBalanceMinor, 550000);
    assert.equal(cBal2.totalGaveMinor, cBal0.totalGaveMinor);
    assert.equal(cBal2.totalGotMinor, cBal0.totalGotMinor);
    assert.equal(cBal2.balanceType, 'RECEIVABLE');

    // Verify 0 orphan rows
    const orphanSuppEntries = await db.getAllAsync(
      `SELECT * FROM supplier_ledger_entries WHERE supplier_id = ?`,
      [partyId]
    );
    assert.equal(orphanSuppEntries.length, 0);

    const attFinal = await db.getFirstAsync<{ entity_type: string }>(
      `SELECT entity_type FROM attachments WHERE id = 'att-double-rt-1'`
    );
    assert.equal(attFinal?.entity_type, 'LEDGER_ENTRY');
  });

  it('I14: Round-trip (Supplier -> Customer -> Supplier) on legacy null opening balance rows', async () => {
    const db = await getLocalDb();

    const partyId = 'supp-rt-legacy-null-party';
    await saveLocalSupplier(db, {
      id: partyId,
      businessId,
      name: 'Supplier RT Legacy Null Party',
      phone: '+919876500112',
      address: 'Industrial Estate',
      email: null,
      gstin: null,
      notes: null,
      openingBalanceMinor: 0,
      openingBalanceType: 'YOU_GOT',
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    // 1. Insert legacy null opening balance row in supplier_ledger_entries
    const now = '2026-11-01T00:00:00Z';
    await db.runAsync(
      `INSERT INTO supplier_ledger_entries (
         id, business_id, supplier_id, entry_type, opening_balance_type,
         amount_minor, currency, occurred_at, transaction_date, due_date, description,
         payment_method, reference, attachment_uri, attachments, status, reversal_of_id,
         reversal_reason, created_by_user_id, is_synced, version, created_at, updated_at
       ) VALUES (?, ?, ?, 'OPENING_BALANCE', NULL, 450000, 'INR', ?, ?, NULL, 'Legacy Supplier Opening', NULL, NULL, NULL, '[]', 'POSTED', NULL, NULL, NULL, 0, 1, ?, ?)`,
      ['supp-rt-e-ob', businessId, partyId, now, now, now, now]
    );

    // 2. Insert regular YOU_GOT and YOU_GAVE entries
    await saveLocalSupplierTransaction(db, {
      id: 'supp-rt-e-got-1',
      businessId,
      supplierId: partyId,
      entryType: 'YOU_GOT',
      openingBalanceType: null,
      amountMinor: 100000,
      currency: 'INR',
      occurredAt: '2026-11-02T00:00:00Z',
      transactionDate: '2026-11-02T00:00:00Z',
      dueDate: null,
      description: 'Raw materials credit',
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
      createdAt: '2026-11-02T00:00:00Z',
      updatedAt: '2026-11-02T00:00:00Z',
    });

    await saveLocalSupplierTransaction(db, {
      id: 'supp-rt-e-gave-1',
      businessId,
      supplierId: partyId,
      entryType: 'YOU_GAVE',
      openingBalanceType: null,
      amountMinor: 50000,
      currency: 'INR',
      occurredAt: '2026-11-03T00:00:00Z',
      transactionDate: '2026-11-03T00:00:00Z',
      dueDate: null,
      description: 'Payment made',
      paymentMethod: 'CASH',
      reference: null,
      attachmentUri: null,
      attachments: '[]',
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      isSynced: false,
      version: 1,
      createdAt: '2026-11-03T00:00:00Z',
      updatedAt: '2026-11-03T00:00:00Z',
    });

    // Supplier initial balance: OB null (defaults to YOU_GOT = 450k payable) + Got 100k - Gave 50k = 500k PAYABLE (+500000)
    const sPreEntries = await getLocalSupplierLedger(db, partyId);
    assert.equal(sPreEntries.length, 3);
    const sPreBal = calculateSupplierBalance(sPreEntries);
    assert.equal(sPreBal.netBalanceMinor, 500000);
    assert.equal(sPreBal.balanceType, 'PAYABLE');

    // 1. Convert Supplier -> Customer
    await convertSupplierToCustomer(db, partyId);
    const cEntries = await getLocalLedger(db, partyId);
    assert.equal(cEntries.length, 3);
    const cBal = calculateCustomerBalance(cEntries);
    assert.equal(cBal.netBalanceMinor, -500000);
    assert.equal(cBal.balanceType, 'ADVANCE');
    assert.equal(
      verifyConversionBalanceInvariant({ customerBalance: cBal, supplierBalance: sPreBal })
        .invariantPreserved,
      true
    );

    // 2. Convert Customer -> Supplier
    await convertCustomerToSupplier(db, partyId);
    const sFinalEntries = await getLocalSupplierLedger(db, partyId);
    assert.equal(sFinalEntries.length, 3);
    const sFinalBal = calculateSupplierBalance(sFinalEntries);
    assert.equal(sFinalBal.netBalanceMinor, 500000);
    assert.equal(sFinalBal.balanceType, 'PAYABLE');
    assert.equal(sFinalBal.totalGotMinor, sPreBal.totalGotMinor);
    assert.equal(sFinalBal.totalGaveMinor, sPreBal.totalGaveMinor);
  });

  it('I15: Invariant verification: count mismatch (destCount !== sourceCount) aborts and rolls back completely', async () => {
    const db = await getLocalDb();

    const partyId = 'cust-count-mismatch-stress';
    await saveLocalCustomer(db, {
      id: partyId,
      businessId,
      name: 'Count Mismatch Cust',
      phone: null,
      parentCustomerId: null,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    const now = '2026-11-01T00:00:00Z';
    await db.runAsync(
      `INSERT INTO ledger_entries (
         id, business_id, customer_id, entry_type, opening_balance_type,
         amount_minor, currency, occurred_at, status, created_at, updated_at
       ) VALUES (?, ?, ?, 'OPENING_BALANCE', NULL, 100000, 'INR', ?, 'POSTED', ?, ?)`,
      ['e-mismatch-1', businessId, partyId, now, now, now]
    );

    // Pre-insert an unrelated rogue row into supplier_ledger_entries with same supplier_id
    // This will cause destCount (2) !== sourceCount (1) after the insert-select migration
    await db.runAsync(
      `INSERT INTO supplier_ledger_entries (
         id, business_id, supplier_id, entry_type, opening_balance_type,
         amount_minor, currency, occurred_at, transaction_date, status, created_at, updated_at
       ) VALUES ('pre-seed-rogue-entry', ?, ?, 'YOU_GOT', NULL, 50000, 'INR', ?, ?, 'POSTED', ?, ?)`,
      [businessId, partyId, now, now, now, now]
    );

    // Attempt conversion: MUST reject with count invariant mismatch error
    await assert.rejects(
      async () => {
        await convertCustomerToSupplier(db, partyId);
      },
      (err: Error) => {
        assert.match(
          err.message,
          /Conversion invariant failed: expected 1 ledger entries, migrated 2/
        );
        return true;
      }
    );

    // Verify rollback: customer remains active, ledger entry intact with NULL opening_balance_type
    const custAfter = await getLocalCustomerById(db, partyId);
    assert.ok(custAfter);
    assert.equal(custAfter.isArchived, false);

    const custEntries = await db.getAllAsync<{ id: string; opening_balance_type: string | null }>(
      `SELECT id, opening_balance_type FROM ledger_entries WHERE customer_id = ?`,
      [partyId]
    );
    assert.equal(custEntries.length, 1);
    assert.equal(custEntries[0].id, 'e-mismatch-1');
    assert.equal(custEntries[0].opening_balance_type, null);

    // Clean up rogue entry for clean database state
    await db.runAsync(`DELETE FROM supplier_ledger_entries WHERE id = 'pre-seed-rogue-entry'`);
  });

  it('I16: Atomic rollback on mid-transaction failure during conversion with legacy rows', async () => {
    const db = await getLocalDb();

    const partyId = 'cust-tx-fail-legacy-stress';
    await saveLocalCustomer(db, {
      id: partyId,
      businessId,
      name: 'Tx Fail Legacy Cust',
      parentCustomerId: null,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    const now = '2026-11-01T00:00:00Z';
    await db.runAsync(
      `INSERT INTO ledger_entries (
         id, business_id, customer_id, entry_type, opening_balance_type,
         amount_minor, currency, occurred_at, status, created_at, updated_at
       ) VALUES (?, ?, ?, 'OPENING_BALANCE', NULL, 250000, 'INR', ?, 'POSTED', ?, ?)`,
      ['e-fail-ob-1', businessId, partyId, now, now, now]
    );

    // Install a trigger that aborts on DELETE FROM ledger_entries (step 8 of convertCustomerToSupplier)
    await db.execAsync(`
      CREATE TRIGGER abort_delete_ledger_entries_stress BEFORE DELETE ON ledger_entries
      WHEN OLD.customer_id = '${partyId}'
      BEGIN
        SELECT RAISE(ABORT, 'Simulated failure during source deletion step');
      END;
    `);

    // Conversion must fail
    await assert.rejects(
      async () => {
        await convertCustomerToSupplier(db, partyId);
      },
      (err: Error) => {
        assert.match(err.message, /Simulated failure during source deletion step/);
        return true;
      }
    );

    await db.execAsync(`DROP TRIGGER abort_delete_ledger_entries_stress;`);

    // Verify full rollback:
    // 1. Customer still unarchived
    const cust = await getLocalCustomerById(db, partyId);
    assert.ok(cust);
    assert.equal(cust.isArchived, false);

    // 2. Original ledger entry intact with NULL opening_balance_type
    const rawCustEntries = await db.getAllAsync<{
      id: string;
      opening_balance_type: string | null;
    }>(`SELECT id, opening_balance_type FROM ledger_entries WHERE customer_id = ?`, [partyId]);
    assert.equal(rawCustEntries.length, 1);
    assert.equal(rawCustEntries[0].id, 'e-fail-ob-1');
    assert.equal(rawCustEntries[0].opening_balance_type, null);

    // 3. No supplier ledger entries exist
    const suppEntries = await db.getAllAsync(
      `SELECT * FROM supplier_ledger_entries WHERE supplier_id = ?`,
      [partyId]
    );
    assert.equal(suppEntries.length, 0);

    // 4. No supplier was created or supplier was rolled back
    const supp = await getLocalSupplierById(db, partyId);
    assert.equal(supp, null);
  });

  it('I17: Atomic rollback on reverse conversion failure (Supplier -> Customer) with legacy rows', async () => {
    const db = await getLocalDb();

    const partyId = 'supp-tx-fail-legacy-stress';
    await saveLocalSupplier(db, {
      id: partyId,
      businessId,
      name: 'Supplier Tx Fail Legacy',
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    const now = '2026-11-01T00:00:00Z';
    await db.runAsync(
      `INSERT INTO supplier_ledger_entries (
         id, business_id, supplier_id, entry_type, opening_balance_type,
         amount_minor, currency, occurred_at, transaction_date, status, created_at, updated_at
       ) VALUES (?, ?, ?, 'OPENING_BALANCE', NULL, 450000, 'INR', ?, ?, 'POSTED', ?, ?)`,
      ['e-supp-fail-ob-1', businessId, partyId, now, now, now, now]
    );

    // Trigger abort on DELETE FROM supplier_ledger_entries (step 7 of convertSupplierToCustomer)
    await db.execAsync(`
      CREATE TRIGGER abort_delete_supp_ledger_stress BEFORE DELETE ON supplier_ledger_entries
      WHEN OLD.supplier_id = '${partyId}'
      BEGIN
        SELECT RAISE(ABORT, 'Simulated failure during supplier source deletion step');
      END;
    `);

    await assert.rejects(
      async () => {
        await convertSupplierToCustomer(db, partyId);
      },
      (err: Error) => {
        assert.match(err.message, /Simulated failure during supplier source deletion step/);
        return true;
      }
    );

    await db.execAsync(`DROP TRIGGER abort_delete_supp_ledger_stress;`);

    // Verify supplier rollback
    const supp = await getLocalSupplierById(db, partyId);
    assert.ok(supp);
    assert.equal(supp.isArchived, false);

    const rawSuppEntries = await db.getAllAsync<{
      id: string;
      opening_balance_type: string | null;
    }>(`SELECT id, opening_balance_type FROM supplier_ledger_entries WHERE supplier_id = ?`, [
      partyId,
    ]);
    assert.equal(rawSuppEntries.length, 1);
    assert.equal(rawSuppEntries[0].id, 'e-supp-fail-ob-1');
    assert.equal(rawSuppEntries[0].opening_balance_type, null);

    const custEntries = await db.getAllAsync(`SELECT * FROM ledger_entries WHERE customer_id = ?`, [
      partyId,
    ]);
    assert.equal(custEntries.length, 0);

    const cust = await getLocalCustomerById(db, partyId);
    assert.equal(cust, null);
  });

  it('I18: High-volume stress test: 50 diverse entries including legacy NULL opening balance', async () => {
    const db = await getLocalDb();

    const partyId = 'cust-50-entries-stress';
    await saveLocalCustomer(db, {
      id: partyId,
      businessId,
      name: 'Party 50 Entries Stress',
      parentCustomerId: null,
      isArchived: false,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    });

    const now = '2026-11-01T00:00:00Z';
    // Entry 0: legacy null OB (100,000 paise = ₹1,000 receivable)
    await db.runAsync(
      `INSERT INTO ledger_entries (
         id, business_id, customer_id, entry_type, opening_balance_type,
         amount_minor, currency, occurred_at, status, created_at, updated_at
       ) VALUES (?, ?, ?, 'OPENING_BALANCE', NULL, 100000, 'INR', ?, 'POSTED', ?, ?)`,
      ['p50-e-0', businessId, partyId, now, now, now]
    );

    // Entries 1..49 (49 diverse entries)
    for (let i = 1; i < 50; i++) {
      const isGave = i % 2 === 1;
      await saveLocalLedgerEntry(db, {
        id: `p50-e-${i}`,
        businessId,
        customerId: partyId,
        entryType: isGave ? 'YOU_GAVE' : 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: i * 1000,
        currency: 'INR',
        occurredAt: `2026-11-01T${String(i % 24).padStart(2, '0')}:00:00Z`,
        dueDate: isGave ? `2026-12-${String((i % 28) + 1).padStart(2, '0')}` : null,
        description: `Entry #${i} test`,
        paymentMethod: isGave ? null : 'CASH',
        reference: `REF-${i}`,
        attachmentUri: i % 5 === 0 ? `file:///att-${i}.jpg` : null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: `2026-11-01T${String(i % 24).padStart(2, '0')}:00:00Z`,
        updatedAt: `2026-11-01T${String(i % 24).padStart(2, '0')}:00:00Z`,
      });
    }

    const initialEntries = await getLocalLedger(db, partyId);
    assert.equal(initialEntries.length, 50);
    const initialCustBal = calculateCustomerBalance(initialEntries);

    // 1. Convert Customer -> Supplier
    await convertCustomerToSupplier(db, partyId);
    const suppEntries = await getLocalSupplierLedger(db, partyId);
    assert.equal(suppEntries.length, 50);
    const suppBal = calculateSupplierBalance(suppEntries);
    assert.equal(suppBal.netBalanceMinor, -initialCustBal.netBalanceMinor);
    assert.equal(
      verifyConversionBalanceInvariant({
        customerBalance: initialCustBal,
        supplierBalance: suppBal,
      }).invariantPreserved,
      true
    );

    // 2. Convert Supplier -> Customer
    await convertSupplierToCustomer(db, partyId);
    const restoredCustEntries = await getLocalLedger(db, partyId);
    assert.equal(restoredCustEntries.length, 50);
    const restoredCustBal = calculateCustomerBalance(restoredCustEntries);
    assert.equal(restoredCustBal.netBalanceMinor, initialCustBal.netBalanceMinor);
    assert.equal(restoredCustBal.totalGaveMinor, initialCustBal.totalGaveMinor);
    assert.equal(restoredCustBal.totalGotMinor, initialCustBal.totalGotMinor);
    assert.equal(restoredCustBal.openingBalanceMinor, initialCustBal.openingBalanceMinor);
  });
});
