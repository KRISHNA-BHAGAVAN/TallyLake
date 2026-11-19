import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetTestDb, openDatabaseAsync } from '../adapters/sqlite-test-adapter';
import { initDatabase, resetDbInstance, getLocalDb } from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  getLocalCustomerById,
  getLocalCustomers,
  saveLocalLedgerEntry,
  getLocalLedger,
  saveLocalPayment,
  getSubCustomerOldestDebtDates,
  convertCustomerHierarchy,
  saveLocalCashTransaction,
  getLocalCashTransactions,
  getLocalCashbookSummary,
  saveLocalExpense,
  getLocalExpenses,
  getLocalExpenseSummary,
  getLocalFinancialReports,
  getLocalParentConsolidatedView,
} from '../../apps/mobile/src/db/local-queries';
import { allocatePaymentOldestFirst, calculateCustomerBalance } from '../../packages/core/src';
import type { Customer, LedgerEntry, Payment } from '../../packages/contracts/src';

describe('Milestone M2: Local SQLite Database, Offline Bookkeeping & Payment Persistence', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';
  const businessId2 = '22222222-2222-4222-8222-222222222222';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  describe('Suite 1: Payment Persistence, Atomic Upsert & Allocation (No PK Collision)', () => {
    it('saves a parent payment, updates it on allocation without PK collision, and creates child YOU_GOT entries', async () => {
      const db = await getLocalDb();

      // 1. Create parent customer and two sub-customers
      const parentId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const child1Id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
      const child2Id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

      const parentCust: Customer = {
        id: parentId,
        businessId,
        name: 'Apex Enterprises (Head Office)',
        phone: '+919876543210',
        address: 'Banjara Hills, Hyderabad',
        email: 'apex@example.com',
        notes: 'Parent account',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      };
      await saveLocalCustomer(db, parentCust);

      const child1Cust: Customer = {
        id: child1Id,
        businessId,
        name: 'Apex Branch 1 (Kukatpally)',
        phone: '+919876543211',
        address: 'Kukatpally, Hyderabad',
        email: null,
        notes: 'Branch 1',
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-01T08:30:00.000Z',
        updatedAt: '2026-11-01T08:30:00.000Z',
      };
      await saveLocalCustomer(db, child1Cust);

      const child2Cust: Customer = {
        id: child2Id,
        businessId,
        name: 'Apex Branch 2 (Madhapur)',
        phone: '+919876543212',
        address: 'Madhapur, Hyderabad',
        email: null,
        notes: 'Branch 2',
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-01T08:30:00.000Z',
        updatedAt: '2026-11-01T08:30:00.000Z',
      };
      await saveLocalCustomer(db, child2Cust);

      // Seed debts for branches
      const debit1: LedgerEntry = {
        id: '11110000-0000-4000-8000-000000000001',
        businessId,
        customerId: child1Id,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 600000, // ₹6,000 debt
        currency: 'INR',
        occurredAt: '2026-11-02T10:00:00.000Z',
        dueDate: '2026-11-15',
        description: 'Electrical supplies invoice #101',
        paymentMethod: null,
        reference: 'INV-101',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-02T10:00:00.000Z',
        updatedAt: '2026-11-02T10:00:00.000Z',
      };
      await saveLocalLedgerEntry(db, debit1);

      const debit2: LedgerEntry = {
        id: '11110000-0000-4000-8000-000000000002',
        businessId,
        customerId: child2Id,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 400000, // ₹4,000 debt
        currency: 'INR',
        occurredAt: '2026-11-03T10:00:00.000Z',
        dueDate: '2026-11-16',
        description: 'Plumbing supplies invoice #102',
        paymentMethod: null,
        reference: 'INV-102',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-03T10:00:00.000Z',
        updatedAt: '2026-11-03T10:00:00.000Z',
      };
      await saveLocalLedgerEntry(db, debit2);

      // Verify initial branch balances
      const balChild1Before = calculateCustomerBalance(await getLocalLedger(db, child1Id));
      assert.equal(balChild1Before.netBalanceMinor, 600000);

      // 2. Record central unallocated payment of ₹10,000 (1,000,000 paise)
      const paymentId = '99999999-9999-4999-8999-999999999999';
      const initialPayment: Payment = {
        id: paymentId,
        businessId,
        customerId: parentId,
        amountMinor: 1000000,
        unallocatedAmountMinor: 1000000,
        paymentDate: '2026-11-05T12:00:00.000Z',
        paymentMethod: 'BANK',
        reference: 'NEFT-554433',
        notes: 'Central parent payment',
        createdByUserId: null,
        createdAt: '2026-11-05T12:00:00.000Z',
        updatedAt: '2026-11-05T12:00:00.000Z',
        allocations: [],
      };
      await saveLocalPayment(db, initialPayment, []);

      // Verify payment stored
      const pRow1 = await db.getFirstAsync<any>(`SELECT * FROM payments WHERE id = ?`, [paymentId]);
      assert.ok(pRow1);
      assert.equal(pRow1.unallocated_amount_minor, 1000000);

      // 3. Allocate: ₹4,000 to child 1, ₹3,000 to child 2, leaving ₹3,000 unallocated
      // Re-invoke saveLocalPayment with the SAME paymentId
      const updatedPayment: Payment = {
        ...initialPayment,
        unallocatedAmountMinor: 300000, // ₹3,000 left unallocated
        updatedAt: '2026-11-05T14:00:00.000Z',
      };

      const allocations = [
        { subCustomerId: child1Id, amountMinor: 400000 }, // ₹4,000
        { subCustomerId: child2Id, amountMinor: 300000 }, // ₹3,000
      ];

      // THIS MUST NOT THROW UNIQUE CONSTRAINT ERROR (Bug fixed with ON CONFLICT)
      await saveLocalPayment(db, updatedPayment, allocations);

      // Verify updated payment in database
      const pRow2 = await db.getFirstAsync<any>(`SELECT * FROM payments WHERE id = ?`, [paymentId]);
      assert.equal(pRow2.unallocated_amount_minor, 300000);
      assert.equal(pRow2.amount_minor, 1000000);

      // Verify allocation records created in payment_allocations
      const allocRows = await db.getAllAsync<any>(
        `SELECT * FROM payment_allocations WHERE payment_id = ? ORDER BY amount_minor DESC`,
        [paymentId]
      );
      assert.equal(allocRows.length, 2);
      assert.equal(allocRows[0].sub_customer_id, child1Id);
      assert.equal(allocRows[0].amount_minor, 400000);
      assert.equal(allocRows[1].sub_customer_id, child2Id);
      assert.equal(allocRows[1].amount_minor, 300000);

      // Verify child YOU_GOT entries created
      const child1Ledger = await getLocalLedger(db, child1Id);
      const child1CreditEntry = child1Ledger.find((e) => e.entryType === 'YOU_GOT');
      assert.ok(child1CreditEntry);
      assert.equal(child1CreditEntry.amountMinor, 400000);

      const balChild1After = calculateCustomerBalance(child1Ledger);
      assert.equal(balChild1After.netBalanceMinor, 200000); // 6,000 - 4,000 = ₹2,000 due

      const child2Ledger = await getLocalLedger(db, child2Id);
      const child2CreditEntry = child2Ledger.find((e) => e.entryType === 'YOU_GOT');
      assert.ok(child2CreditEntry);
      assert.equal(child2CreditEntry.amountMinor, 300000);

      const balChild2After = calculateCustomerBalance(child2Ledger);
      assert.equal(balChild2After.netBalanceMinor, 100000); // 4,000 - 3,000 = ₹1,000 due

      // Verify parent consolidated view
      const consolidated = await getLocalParentConsolidatedView(parentId, businessId);
      assert.ok(consolidated);
      // gross = 0 (parent own) + 2,000 (child1) + 1,000 (child2) = ₹3,000
      assert.equal(consolidated.summary.grossConsolidatedOutstandingMinor, 300000);
      // unallocated credits = 3,000
      assert.equal(consolidated.summary.unallocatedCreditsMinor, 300000);
      // net = 3,000 - 3,000 = 0
      assert.equal(consolidated.summary.netConsolidatedDueMinor, 0);
      assert.equal(consolidated.summary.balanceType, 'SETTLED');
    });

    it('rolls back completely if an error occurs during allocation transaction', async () => {
      const db = await getLocalDb();
      const parentId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab';
      const paymentId = '99999999-9999-4999-8999-99999999999a';

      const parentCust: Customer = {
        id: parentId,
        businessId,
        name: 'Rollback Test Parent',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      };
      await saveLocalCustomer(db, parentCust);

      const payment: Payment = {
        id: paymentId,
        businessId,
        customerId: parentId,
        amountMinor: 500000,
        unallocatedAmountMinor: 500000,
        paymentDate: '2026-11-05T12:00:00.000Z',
        paymentMethod: 'CASH',
        reference: null,
        notes: null,
        createdByUserId: null,
        createdAt: '2026-11-05T12:00:00.000Z',
        updatedAt: '2026-11-05T12:00:00.000Z',
        allocations: [],
      };
      await saveLocalPayment(db, payment, []);

      // Now attempt an allocation with a deliberate sub-customer ID that violates null or foreign constraint
      let threw = false;
      try {
        await db.withTransactionAsync(async () => {
          // Attempt an insert with null sub_customer_id which violates NOT NULL
          await db.runAsync(
            `INSERT INTO payment_allocations (id, payment_id, business_id, sub_customer_id, amount_minor, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
            ['alloc-fail', paymentId, businessId, null as any, 100000, new Date().toISOString()]
          );
        });
      } catch {
        threw = true;
      }

      assert.equal(threw, true);
      // Verify no allocation was saved
      const allocRows = await db.getAllAsync(
        `SELECT * FROM payment_allocations WHERE payment_id = ?`,
        [paymentId]
      );
      assert.equal(allocRows.length, 0);
    });
  });

  describe('Suite 2: Real-Date Oldest-Debt Querying for Auto-Allocation', () => {
    it('queries MIN(COALESCE(due_date, occurred_at)) accurately across sub-customers', async () => {
      const db = await getLocalDb();

      const sub1 = 'sub11111-1111-4111-8111-111111111111';
      const sub2 = 'sub22222-2222-4222-8222-222222222222';
      const sub3 = 'sub33333-3333-4333-8333-333333333333';

      // Seed debts:
      // Sub 1: oldest due date = 2026-08-01
      await saveLocalLedgerEntry(db, {
        id: 'e1-1',
        businessId,
        customerId: sub1,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 500000,
        currency: 'INR',
        occurredAt: '2026-07-20T10:00:00Z',
        dueDate: '2026-08-01',
        description: 'Invoice 1',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-07-20T10:00:00Z',
        updatedAt: '2026-07-20T10:00:00Z',
      });

      // Sub 2: oldest occurred_at = 2026-09-15 (no due_date)
      await saveLocalLedgerEntry(db, {
        id: 'e2-1',
        businessId,
        customerId: sub2,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 300000,
        currency: 'INR',
        occurredAt: '2026-09-15T10:00:00Z',
        dueDate: null,
        description: 'Invoice 2',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-09-15T10:00:00Z',
        updatedAt: '2026-09-15T10:00:00Z',
      });

      // Sub 3: oldest due date = 2026-10-10
      await saveLocalLedgerEntry(db, {
        id: 'e3-1',
        businessId,
        customerId: sub3,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 400000,
        currency: 'INR',
        occurredAt: '2026-10-01T10:00:00Z',
        dueDate: '2026-10-10',
        description: 'Invoice 3',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-10-01T10:00:00Z',
        updatedAt: '2026-10-01T10:00:00Z',
      });

      const datesMap = await getSubCustomerOldestDebtDates(db, [sub1, sub2, sub3]);

      assert.equal(datesMap[sub1], '2026-08-01');
      assert.equal(datesMap[sub2], '2026-09-15T10:00:00Z');
      assert.equal(datesMap[sub3], '2026-10-10');

      // Now test that allocatePaymentOldestFirst allocates in exact chronological order (Sub1 -> Sub2 -> Sub3)
      const outstandingItems = [
        {
          id: sub3,
          subCustomerId: sub3,
          subCustomerName: 'Sub 3',
          dueOrOccurredDate: datesMap[sub3],
          outstandingMinor: 400000,
        },
        {
          id: sub1,
          subCustomerId: sub1,
          subCustomerName: 'Sub 1',
          dueOrOccurredDate: datesMap[sub1],
          outstandingMinor: 500000,
        },
        {
          id: sub2,
          subCustomerId: sub2,
          subCustomerName: 'Sub 2',
          dueOrOccurredDate: datesMap[sub2],
          outstandingMinor: 300000,
        },
      ];

      // Allocate ₹7,000 (700,000 paise): should fully pay Sub1 (5,000) and partially pay Sub2 (2,000), leaving Sub3 untouched
      const result = allocatePaymentOldestFirst({
        paymentAmountMinor: 700000,
        outstandingItems,
      });

      assert.equal(result.allocations.length, 2);
      assert.equal(result.allocations[0].subCustomerId, sub1);
      assert.equal(result.allocations[0].amountMinor, 500000);
      assert.equal(result.allocations[1].subCustomerId, sub2);
      assert.equal(result.allocations[1].amountMinor, 200000);
      assert.equal(result.remainingUnallocatedMinor, 0);
    });

    it('uses FIFO credit tracing to find the true oldest unsatisfied debt when older debts are settled', async () => {
      const db = await getLocalDb();
      const subCust = 'sub44444-4444-4444-8444-444444444444';

      // 1. Debt 1 on 2026-01-01 of ₹5,000
      await saveLocalLedgerEntry(db, {
        id: 'fifo-d1',
        businessId,
        customerId: subCust,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 500000,
        currency: 'INR',
        occurredAt: '2026-01-01T10:00:00Z',
        dueDate: '2026-01-15',
        description: 'Invoice 1',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-01-01T10:00:00Z',
        updatedAt: '2026-01-01T10:00:00Z',
      });

      // 2. Payment/Credit on 2026-02-01 of ₹5,000 (fully settling Invoice 1)
      await saveLocalLedgerEntry(db, {
        id: 'fifo-c1',
        businessId,
        customerId: subCust,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 500000,
        currency: 'INR',
        occurredAt: '2026-02-01T10:00:00Z',
        dueDate: null,
        description: 'Settlement for Invoice 1',
        paymentMethod: 'UPI',
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-02-01T10:00:00Z',
        updatedAt: '2026-02-01T10:00:00Z',
      });

      // 3. Debt 2 on 2026-05-01 of ₹3,000 (this remains unpaid!)
      await saveLocalLedgerEntry(db, {
        id: 'fifo-d2',
        businessId,
        customerId: subCust,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 300000,
        currency: 'INR',
        occurredAt: '2026-05-01T10:00:00Z',
        dueDate: '2026-05-15',
        description: 'Invoice 2',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-05-01T10:00:00Z',
        updatedAt: '2026-05-01T10:00:00Z',
      });

      const datesMap = await getSubCustomerOldestDebtDates(db, [subCust]);

      // Should identify 2026-05-15 as the oldest open debt, NOT 2026-01-15 (which was paid)
      assert.equal(datesMap[subCust], '2026-05-15');
    });
  });

  describe('Suite 3: Customer Conversion & Ledger History Invariant Preservation', () => {
    it('converts independent customer to sub-customer and preserves 100% of past ledger entries', async () => {
      const db = await getLocalDb();

      const parentId = 'par11111-1111-4111-8111-111111111111';
      const custId = 'cust2222-2222-4222-8222-222222222222';

      // 1. Create parent
      await saveLocalCustomer(db, {
        id: parentId,
        businessId,
        name: 'Southern Logistics Corp',
        phone: '+919988776655',
        address: 'Chennai',
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-10-01T00:00:00Z',
        updatedAt: '2026-10-01T00:00:00Z',
      });

      // 2. Create independent customer with opening balance of ₹2,000 (advance)
      await saveLocalCustomer(
        db,
        {
          id: custId,
          businessId,
          name: 'Salem Regional Depot',
          phone: '+919988776644',
          address: 'Salem',
          email: null,
          notes: 'Started independent',
          parentCustomerId: null,
          isArchived: false,
          createdAt: '2026-10-01T00:00:00Z',
          updatedAt: '2026-10-01T00:00:00Z',
        },
        200000,
        'YOU_GOT' // Advance
      );

      // Add 3 transactions
      await saveLocalLedgerEntry(db, {
        id: 'tx-1',
        businessId,
        customerId: custId,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 800000, // ₹8,000 goods
        currency: 'INR',
        occurredAt: '2026-10-05T10:00:00Z',
        dueDate: null,
        description: 'Stock batch 1',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-10-05T10:00:00Z',
        updatedAt: '2026-10-05T10:00:00Z',
      });

      await saveLocalLedgerEntry(db, {
        id: 'tx-2',
        businessId,
        customerId: custId,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 300000, // ₹3,000 payment
        currency: 'INR',
        occurredAt: '2026-10-10T10:00:00Z',
        dueDate: null,
        description: 'Bank transfer',
        paymentMethod: 'BANK',
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-10-10T10:00:00Z',
        updatedAt: '2026-10-10T10:00:00Z',
      });

      // Verify pre-conversion state
      const preEntries = await getLocalLedger(db, custId);
      assert.equal(preEntries.length, 3); // 1 opening balance + 2 transactions
      const preBal = calculateCustomerBalance(preEntries);
      // Net balance: -2,000 (advance) + 8,000 - 3,000 = ₹3,000 receivable
      assert.equal(preBal.netBalanceMinor, 300000);

      // 3. Convert independent customer to sub-customer of parent
      const convResult = await convertCustomerHierarchy(db, {
        customerId: custId,
        newParentCustomerId: parentId,
      });

      assert.equal(convResult.success, true);
      assert.equal(convResult.preservedLedgerCount, 3);

      // 4. Invariant verifications post-conversion
      const updatedCust = await getLocalCustomerById(custId);
      assert.equal(updatedCust?.parentCustomerId, parentId);

      const postEntries = await getLocalLedger(db, custId);
      assert.equal(postEntries.length, 3); // EXACTLY 3 preserved!
      assert.equal(postEntries[0].id, preEntries[0].id);
      assert.equal(postEntries[1].id, preEntries[1].id);
      assert.equal(postEntries[2].id, preEntries[2].id);

      const postBal = calculateCustomerBalance(postEntries);
      assert.equal(postBal.netBalanceMinor, 300000); // 100% identical financial balance

      // 5. Verify parent consolidated summary now aggregates this converted sub-customer
      const parentView = await getLocalParentConsolidatedView(parentId, businessId);
      assert.ok(parentView);
      assert.equal(parentView.summary.subCustomers.length, 1);
      assert.equal(parentView.summary.subCustomers[0].customerId, custId);
      assert.equal(parentView.summary.grossConsolidatedOutstandingMinor, 300000);
    });

    it('blocks conversion if customer already has sub-customers or if parent is already a child', async () => {
      const db = await getLocalDb();

      const topGrandparent = 'gpar1111-1111-4111-8111-111111111111';
      const middleParent = 'mid22222-2222-4222-8222-222222222222';
      const bottomChild = 'bot33333-3333-4333-8333-333333333333';

      await saveLocalCustomer(db, {
        id: topGrandparent,
        businessId,
        name: 'Top Grandparent',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-10-01T00:00:00Z',
        updatedAt: '2026-10-01T00:00:00Z',
      });

      await saveLocalCustomer(db, {
        id: middleParent,
        businessId,
        name: 'Middle Parent',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-10-01T00:00:00Z',
        updatedAt: '2026-10-01T00:00:00Z',
      });

      await saveLocalCustomer(db, {
        id: bottomChild,
        businessId,
        name: 'Bottom Child',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: middleParent, // Child of middleParent
        isArchived: false,
        createdAt: '2026-10-01T00:00:00Z',
        updatedAt: '2026-10-01T00:00:00Z',
      });

      // Rule 8: middleParent already has sub-customers (bottomChild), so middleParent CANNOT become a sub-customer of topGrandparent
      await assert.rejects(
        async () => {
          await convertCustomerHierarchy(db, {
            customerId: middleParent,
            newParentCustomerId: topGrandparent,
          });
        },
        {
          name: 'Error',
          message: /Cannot convert customer that already has sub-customers/,
        }
      );

      // Self parenting check
      await assert.rejects(
        async () => {
          await convertCustomerHierarchy(db, {
            customerId: topGrandparent,
            newParentCustomerId: topGrandparent,
          });
        },
        {
          name: 'Error',
          message: /A customer cannot be its own parent/,
        }
      );
    });

    it('allows making a sub-customer independent by passing null parent', async () => {
      const db = await getLocalDb();
      const parentId = 'p-indep-1111-4111-8111-111111111111';
      const childId = 'c-indep-2222-4222-8222-222222222222';

      await saveLocalCustomer(db, {
        id: parentId,
        businessId,
        name: 'Parent Holding',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-10-01T00:00:00Z',
        updatedAt: '2026-10-01T00:00:00Z',
      });

      await saveLocalCustomer(db, {
        id: childId,
        businessId,
        name: 'Branch to Make Independent',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-10-01T00:00:00Z',
        updatedAt: '2026-10-01T00:00:00Z',
      });

      const res = await convertCustomerHierarchy(db, {
        customerId: childId,
        newParentCustomerId: null,
      });
      assert.equal(res.success, true);

      const cust = await getLocalCustomerById(childId);
      assert.equal(cust?.parentCustomerId, null);
    });
  });

  describe('Suite 4: Offline Cashbook Ledger & Running Balances', () => {
    it('records cash in and out, handles out-of-order timestamps, and computes running balance in paise', async () => {
      const db = await getLocalDb();

      // Record out-of-order cash transactions
      await saveLocalCashTransaction(db, {
        id: 'tx-c3',
        businessId,
        type: 'CASH_IN',
        amountMinor: 100000, // ₹1,000 on Day 3
        occurredAt: '2026-11-03T10:00:00Z',
        category: 'COUNTER_SALE',
        notes: 'Counter sales day 3',
      });

      await saveLocalCashTransaction(db, {
        id: 'tx-c1',
        businessId,
        type: 'CASH_IN',
        amountMinor: 200000, // ₹2,000 on Day 1
        occurredAt: '2026-11-01T10:00:00Z',
        category: 'COUNTER_SALE',
        notes: 'Counter sales day 1',
      });

      await saveLocalCashTransaction(db, {
        id: 'tx-c2',
        businessId,
        type: 'CASH_OUT',
        amountMinor: 50000, // ₹500 on Day 2
        occurredAt: '2026-11-02T10:00:00Z',
        category: 'TEA_EXPENSE',
        contactName: 'Ramesh Chaiwala',
        notes: 'Office tea',
      });

      // Verify sorted query
      const txs = await getLocalCashTransactions(db, businessId);
      assert.equal(txs.length, 3);
      assert.equal(txs[0].id, 'tx-c1'); // Nov 1
      assert.equal(txs[1].id, 'tx-c2'); // Nov 2
      assert.equal(txs[2].id, 'tx-c3'); // Nov 3

      // Verify summary
      const summary = await getLocalCashbookSummary(db, businessId);
      assert.equal(summary.totalInMinor, 300000); // 200,000 + 100,000 = ₹3,000
      assert.equal(summary.totalOutMinor, 50000); // 50,000 = ₹500
      assert.equal(summary.netCashBalanceMinor, 250000); // ₹2,500 net cash in hand

      // Verify support for IN / OUT aliases
      await saveLocalCashTransaction(db, {
        id: 'tx-c4',
        businessId,
        type: 'IN',
        amountMinor: 50000,
        occurredAt: '2026-11-04T10:00:00Z',
      });
      await saveLocalCashTransaction(db, {
        id: 'tx-c5',
        businessId,
        type: 'OUT',
        amountMinor: 20000,
        occurredAt: '2026-11-04T11:00:00Z',
      });

      const updatedSummary = await getLocalCashbookSummary(db, businessId);
      assert.equal(updatedSummary.totalInMinor, 350000); // 3,000 + 500 = ₹3,500
      assert.equal(updatedSummary.totalOutMinor, 70000); // 500 + 200 = ₹700
      assert.equal(updatedSummary.netCashBalanceMinor, 280000); // ₹2,800
    });

    it('enforces tenant isolation between different business IDs in cashbook', async () => {
      const db = await getLocalDb();

      await saveLocalCashTransaction(db, {
        id: 'biz1-tx',
        businessId,
        type: 'CASH_IN',
        amountMinor: 100000,
        occurredAt: '2026-11-01T10:00:00Z',
      });

      await saveLocalCashTransaction(db, {
        id: 'biz2-tx',
        businessId: businessId2,
        type: 'CASH_IN',
        amountMinor: 999000,
        occurredAt: '2026-11-01T10:00:00Z',
      });

      const biz1Txs = await getLocalCashTransactions(db, businessId);
      assert.equal(biz1Txs.length, 1);
      assert.equal(biz1Txs[0].id, 'biz1-tx');

      const biz2Summary = await getLocalCashbookSummary(db, businessId2);
      assert.equal(biz2Summary.totalInMinor, 999000);
      assert.equal(biz2Summary.netCashBalanceMinor, 999000);
    });

    it('rejects zero or negative cash transaction amounts', async () => {
      const db = await getLocalDb();

      await assert.rejects(
        async () => {
          await saveLocalCashTransaction(db, {
            id: 'neg-tx',
            businessId,
            type: 'CASH_IN',
            amountMinor: -500,
            occurredAt: '2026-11-01T10:00:00Z',
          });
        },
        {
          name: 'Error',
          message: /greater than zero/,
        }
      );
    });
  });

  describe('Suite 5: Offline Expenses, Categorization & Local Financial Reports', () => {
    it('persists categorized expenses and aggregates category totals and date ranges', async () => {
      const db = await getLocalDb();

      await saveLocalExpense(db, {
        id: 'exp-1',
        businessId,
        category: 'RENT',
        amountMinor: 1500000, // ₹15,000
        expenseDate: '2026-11-01',
        paymentMethod: 'BANK',
        description: 'November godown rent',
      });

      await saveLocalExpense(db, {
        id: 'exp-2',
        businessId,
        category: 'TRANSPORT',
        amountMinor: 80000, // ₹800
        expenseDate: '2026-11-02',
        paymentMethod: 'CASH',
        description: 'Auto freight',
      });

      await saveLocalExpense(db, {
        id: 'exp-3',
        businessId,
        category: 'TEA_SNACKS',
        amountMinor: 15000, // ₹150
        expenseDate: '2026-11-02',
        paymentMethod: 'CASH',
        description: 'Tea for workers',
      });

      await saveLocalExpense(db, {
        id: 'exp-4',
        businessId,
        category: 'TRANSPORT',
        amountMinor: 120000, // ₹1,200
        expenseDate: '2026-11-03',
        paymentMethod: 'UPI',
        description: 'Van freight delivery',
      });

      await saveLocalExpense(db, {
        id: 'exp-5',
        businessId,
        category: 'WAGES',
        amountMinor: 500000, // ₹5,000
        expenseDate: '2026-11-04',
        paymentMethod: 'CASH',
        description: 'Weekly helper wage',
      });

      // Verify category totals
      const summary = await getLocalExpenseSummary(db, businessId);
      assert.equal(summary.totalExpenseMinor, 2215000); // ₹22,150
      assert.equal(summary.categoryTotals['RENT'], 1500000);
      assert.equal(summary.categoryTotals['TRANSPORT'], 200000); // 800 + 1,200 = ₹2,000
      assert.equal(summary.categoryTotals['TEA_SNACKS'], 15000);
      assert.equal(summary.categoryTotals['WAGES'], 500000);

      // Verify date-filtered query
      const filtered = await getLocalExpenses(db, businessId, {
        startDate: '2026-11-02',
        endDate: '2026-11-03',
      });
      assert.equal(filtered.length, 3); // exp-2, exp-3, exp-4
    });

    it('computes complete local financial reports (khata receivables + cashbook - expenses)', async () => {
      const db = await getLocalDb();

      // 1. Seed Customer Khata (Receivables)
      const cId = 'fin-cust-1111-4111-8111-111111111111';
      await saveLocalCustomer(db, {
        id: cId,
        businessId,
        name: 'Sharma Electronics',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      });

      // Customer owes ₹50,000 (5,000,000 paise)
      await saveLocalLedgerEntry(db, {
        id: 'fin-debt-1',
        businessId,
        customerId: cId,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 5000000,
        currency: 'INR',
        occurredAt: '2026-11-01T10:00:00Z',
        dueDate: null,
        description: 'Goods credit sale',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T10:00:00Z',
        updatedAt: '2026-11-01T10:00:00Z',
      });

      // 2. Seed Cashbook: Cash In ₹20,000, Cash Out ₹5,000 -> Net Cash = ₹15,000 (1,500,000 paise)
      await saveLocalCashTransaction(db, {
        id: 'fin-cash-1',
        businessId,
        type: 'CASH_IN',
        amountMinor: 2000000,
        occurredAt: '2026-11-01T11:00:00Z',
      });
      await saveLocalCashTransaction(db, {
        id: 'fin-cash-2',
        businessId,
        type: 'CASH_OUT',
        amountMinor: 500000,
        occurredAt: '2026-11-01T12:00:00Z',
      });

      // 3. Seed Operating Expenses: Total ₹10,000 (1,000,000 paise)
      await saveLocalExpense(db, {
        id: 'fin-exp-1',
        businessId,
        category: 'RENT',
        amountMinor: 800000, // ₹8,000
        expenseDate: '2026-11-01',
      });
      await saveLocalExpense(db, {
        id: 'fin-exp-2',
        businessId,
        category: 'UTILITIES',
        amountMinor: 200000, // ₹2,000
        expenseDate: '2026-11-01',
      });

      // 4. Generate Local Financial Report
      const report = await getLocalFinancialReports(db, businessId);

      assert.equal(report.totalKhataReceivablesMinor, 5000000); // ₹50,000
      assert.equal(report.totalCashBalanceMinor, 1500000); // ₹15,000
      assert.equal(report.totalExpensesMinor, 1000000); // ₹10,000

      // Net financial position = ₹50,000 (receivables) + ₹15,000 (cash in hand) - ₹10,000 (expenses) = ₹55,000 (5,500,000 paise)
      assert.equal(report.netFinancialPositionMinor, 5500000);
    });
  });
});
