import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import { initDatabase, resetDbInstance, getLocalDb } from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  saveLocalLedgerEntry,
  getLocalLedger,
  saveLocalPayment,
  getSubCustomerOldestDebtDates,
  getLocalParentConsolidatedView,
} from '../../apps/mobile/src/db/local-queries';
import type { Customer, LedgerEntry, Payment } from '../../packages/contracts/src';

describe('Milestone M2 Adversarial Challenge: Payment Persistence, Rollback & Debt Dates', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  describe('Adversarial Mission 1: saveLocalPayment Multi-Tranche Stress Testing', () => {
    it('repeatedly allocates the same parent payment across 10 rounds with ZERO PK collisions and exact conservation', async () => {
      const db = await getLocalDb();

      // Setup Parent and 5 Sub-Customers
      const parentId = 'p-00000000-0000-4000-8000-000000000001';
      const parentCust: Customer = {
        id: parentId,
        businessId,
        name: 'Apex Central Holdings',
        phone: '+919999900000',
        address: 'MG Road, Bengaluru',
        email: 'apex@example.com',
        notes: 'Central parent account',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      };
      await saveLocalCustomer(db, parentCust);

      const subIds = [
        'sub-00000000-0000-4000-8000-000000000001',
        'sub-00000000-0000-4000-8000-000000000002',
        'sub-00000000-0000-4000-8000-000000000003',
        'sub-00000000-0000-4000-8000-000000000004',
        'sub-00000000-0000-4000-8000-000000000005',
      ];

      for (let i = 0; i < subIds.length; i++) {
        await saveLocalCustomer(db, {
          id: subIds[i],
          businessId,
          name: `Apex Branch Outlet ${i + 1}`,
          phone: `+91999990000${i + 1}`,
          address: `Location ${i + 1}`,
          email: null,
          notes: null,
          parentCustomerId: parentId,
          isArchived: false,
          createdAt: '2026-11-01T08:00:00.000Z',
          updatedAt: '2026-11-01T08:00:00.000Z',
        });
      }

      // 1. Initial Parent Payment: ₹1,00,000 (10,000,000 paise)
      const paymentId = 'pay-00000000-0000-4000-8000-000000000001';
      const initialTotalMinor = 10000000;
      let currentUnallocatedMinor = initialTotalMinor;

      const parentPayment: Payment = {
        id: paymentId,
        businessId,
        customerId: parentId,
        amountMinor: initialTotalMinor,
        unallocatedAmountMinor: currentUnallocatedMinor,
        paymentDate: '2026-11-05T10:00:00.000Z',
        paymentMethod: 'RTGS',
        reference: 'RTGS-PARENT-001',
        notes: 'Bulk advance settlement',
        createdByUserId: 'user-admin',
        createdAt: '2026-11-05T10:00:00.000Z',
        updatedAt: '2026-11-05T10:00:00.000Z',
        allocations: [],
      };

      await saveLocalPayment(db, parentPayment, []);

      // Verify payment inserted once
      const pRow0 = await db.getFirstAsync<any>(`SELECT * FROM payments WHERE id = ?`, [paymentId]);
      assert.ok(pRow0);
      assert.equal(pRow0.amount_minor, initialTotalMinor);
      assert.equal(pRow0.unallocated_amount_minor, initialTotalMinor);

      // Define 10 allocation tranches with varying amounts and sub-customers
      const tranches = [
        // Tranche 1: ₹15,000 to Sub 1
        { allocations: [{ subCustomerId: subIds[0], amountMinor: 1500000 }] },
        // Tranche 2: ₹10,000 to Sub 2 and ₹5,000 to Sub 3
        {
          allocations: [
            { subCustomerId: subIds[1], amountMinor: 1000000 },
            { subCustomerId: subIds[2], amountMinor: 500000 },
          ],
        },
        // Tranche 3: ₹20,000 to Sub 1 again (re-allocation to same sub-customer)
        { allocations: [{ subCustomerId: subIds[0], amountMinor: 2000000 }] },
        // Tranche 4: ₹5,000 to Sub 4 and ₹5,000 to Sub 5
        {
          allocations: [
            { subCustomerId: subIds[3], amountMinor: 500000 },
            { subCustomerId: subIds[4], amountMinor: 500000 },
          ],
        },
        // Tranche 5: ₹12,500 to Sub 2
        { allocations: [{ subCustomerId: subIds[1], amountMinor: 1250000 }] },
        // Tranche 6: ₹7,500 to Sub 3
        { allocations: [{ subCustomerId: subIds[2], amountMinor: 750000 }] },
        // Tranche 7: ₹10,000 to Sub 1 (third time allocating to Sub 1)
        { allocations: [{ subCustomerId: subIds[0], amountMinor: 1000000 }] },
        // Tranche 8: ₹5,000 to Sub 4
        { allocations: [{ subCustomerId: subIds[3], amountMinor: 500000 }] },
        // Tranche 9: ₹4,999 (499,900 paise) to Sub 5
        { allocations: [{ subCustomerId: subIds[4], amountMinor: 499900 }] },
        // Tranche 10: remaining ₹1 (100 paise) to Sub 2, exhausting payment to exactly 0
        { allocations: [{ subCustomerId: subIds[1], amountMinor: 100 }] },
      ];

      let cumulativeAllocationsCount = 0;
      let cumulativeAllocatedMinor = 0;
      const seenAllocationIds = new Set<string>();

      for (let round = 0; round < tranches.length; round++) {
        const tranche = tranches[round];
        const trancheSum = tranche.allocations.reduce((sum, a) => sum + a.amountMinor, 0);

        currentUnallocatedMinor -= trancheSum;
        cumulativeAllocatedMinor += trancheSum;
        cumulativeAllocationsCount += tranche.allocations.length;

        const updatedPaymentObj: Payment = {
          ...parentPayment,
          unallocatedAmountMinor: currentUnallocatedMinor,
          updatedAt: new Date(
            Date.parse('2026-11-05T10:00:00.000Z') + (round + 1) * 3600000
          ).toISOString(),
        };

        // Execution of re-allocation: MUST NOT THROW ANY PK COLLISION
        await saveLocalPayment(db, updatedPaymentObj, tranche.allocations);

        // Verification 1: Exactly 1 row in payments table for paymentId
        const paymentRows = await db.getAllAsync<any>(`SELECT * FROM payments WHERE id = ?`, [
          paymentId,
        ]);
        assert.equal(
          paymentRows.length,
          1,
          `Payment count in round ${round + 1} must be exactly 1`
        );
        assert.equal(
          paymentRows[0].unallocated_amount_minor,
          currentUnallocatedMinor,
          `unallocated_amount_minor in round ${round + 1} mismatch`
        );
        assert.equal(
          paymentRows[0].amount_minor,
          initialTotalMinor,
          `amount_minor in round ${round + 1} must remain untouched`
        );

        // Verification 2: Payment allocations count and uniqueness
        const allAllocations = await db.getAllAsync<any>(
          `SELECT * FROM payment_allocations WHERE payment_id = ?`,
          [paymentId]
        );
        assert.equal(
          allAllocations.length,
          cumulativeAllocationsCount,
          `payment_allocations row count in round ${round + 1} mismatch`
        );

        for (const alloc of allAllocations) {
          assert.ok(alloc.id, 'Allocation row must have non-null id');
          seenAllocationIds.add(alloc.id);
        }
        assert.equal(
          seenAllocationIds.size,
          cumulativeAllocationsCount,
          `Every payment_allocation row must have a unique primary key! Zero collisions permitted.`
        );

        // Verification 3: Total Conservation Invariant
        const allocSumRow = await db.getFirstAsync<{ sum_minor: number }>(
          `SELECT SUM(amount_minor) as sum_minor FROM payment_allocations WHERE payment_id = ?`,
          [paymentId]
        );
        const totalAllocatedInDb = allocSumRow?.sum_minor ?? 0;
        assert.equal(
          totalAllocatedInDb,
          cumulativeAllocatedMinor,
          `Sum of allocations in round ${round + 1} mismatch`
        );
        assert.equal(
          totalAllocatedInDb + currentUnallocatedMinor,
          initialTotalMinor,
          `Conservation law: allocated (${totalAllocatedInDb}) + unallocated (${currentUnallocatedMinor}) must equal total (${initialTotalMinor})`
        );
      }

      // Final state assertion after all 10 rounds:
      assert.equal(
        currentUnallocatedMinor,
        0,
        'Payment must be completely allocated (0 unallocated minor)'
      );
      const finalPayment = await db.getFirstAsync<any>(`SELECT * FROM payments WHERE id = ?`, [
        paymentId,
      ]);
      assert.equal(finalPayment.unallocated_amount_minor, 0);

      // Verify each sub-customer's total allocated credit in ledger:
      // Sub 0: 15,000 + 20,000 + 10,000 = ₹45,000 (4,500,000 paise)
      // Sub 1: 10,000 + 12,500 + 1 (100 paise) = 22,500 + 1 (2,250,100 paise)
      // Sub 2: 5,000 + 7,500 = ₹12,500 (1,250,000 paise)
      // Sub 3: 5,000 + 5,000 = ₹10,000 (1,000,000 paise)
      // Sub 4: 5,000 + 4,999 = ₹9,999 (999,900 paise)
      // Sum = 4,500,000 + 2,250,100 + 1,250,000 + 1,000,000 + 999,900 = 10,000,000 paise.
      const expectedSubCredits = [4500000, 2250100, 1250000, 1000000, 999900];
      for (let i = 0; i < subIds.length; i++) {
        const subLedger = await getLocalLedger(db, subIds[i]);
        const totalCredit = subLedger
          .filter((e) => e.entryType === 'YOU_GOT')
          .reduce((sum, e) => sum + e.amountMinor, 0);
        assert.equal(
          totalCredit,
          expectedSubCredits[i],
          `Sub-customer ${i + 1} credit total mismatch after 10 re-allocations`
        );
      }
    });
  });

  describe('Adversarial Mission 2: Complete Transaction Rollback on Mid-Batch Failure', () => {
    it('rolls back payment update, allocation rows, child ledger entries, and outbox when mid-batch constraint fails', async () => {
      const db = await getLocalDb();

      const parentId = 'p-rollback-001';
      const sub1 = 'sub-rollback-001';
      const sub2 = 'sub-rollback-002';

      await saveLocalCustomer(db, {
        id: parentId,
        businessId,
        name: 'Parent Rollback Target',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      });

      await saveLocalCustomer(db, {
        id: sub1,
        businessId,
        name: 'Sub 1 Rollback',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      });

      await saveLocalCustomer(db, {
        id: sub2,
        businessId,
        name: 'Sub 2 Rollback',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      });

      // Seed baseline payment: ₹50,000, 100% unallocated
      const paymentId = 'pay-rollback-test';
      const initialPayment: Payment = {
        id: paymentId,
        businessId,
        customerId: parentId,
        amountMinor: 5000000,
        unallocatedAmountMinor: 5000000,
        paymentDate: '2026-11-06T12:00:00.000Z',
        paymentMethod: 'CASH',
        reference: 'BASE-PAY-01',
        notes: 'Initial state',
        createdByUserId: null,
        createdAt: '2026-11-06T12:00:00.000Z',
        updatedAt: '2026-11-06T12:00:00.000Z',
        allocations: [],
      };
      await saveLocalPayment(db, initialPayment, []);

      // Snapshot database state before the failed transaction
      const prePayment = await db.getFirstAsync<any>(`SELECT * FROM payments WHERE id = ?`, [
        paymentId,
      ]);
      const preAllocationsCount = (
        await db.getAllAsync<any>(`SELECT * FROM payment_allocations WHERE payment_id = ?`, [
          paymentId,
        ])
      ).length;
      const preSub1LedgerCount = (await getLocalLedger(db, sub1)).length;
      const preSub2LedgerCount = (await getLocalLedger(db, sub2)).length;
      const preOutboxCount = (await db.getAllAsync<any>(`SELECT * FROM sync_outbox`)).length;

      // Construct an adversarial allocation batch:
      // Item 1: Valid allocation of ₹20,000 to Sub 1
      // Item 2: INVALID allocation with null subCustomerId (violating NOT NULL constraint on payment_allocations.sub_customer_id)
      const faultyAllocations = [
        { subCustomerId: sub1, amountMinor: 2000000 },
        { subCustomerId: null as any, amountMinor: 1000000 }, // Deliberate SQLITE_CONSTRAINT_NOTNULL
      ];

      const attemptedPaymentUpdate: Payment = {
        ...initialPayment,
        unallocatedAmountMinor: 2000000, // Reduced from 5,000,000 to 2,000,000
        notes: 'Corrupted update that should rollback',
        updatedAt: '2026-11-06T13:00:00.000Z',
      };

      let errorThrown: any = null;
      try {
        await saveLocalPayment(db, attemptedPaymentUpdate, faultyAllocations);
      } catch (err) {
        errorThrown = err;
      }

      assert.ok(errorThrown, 'saveLocalPayment must throw when constraint violation occurs');
      assert.match(
        String(errorThrown),
        /NOT NULL|constraint/i,
        'Error should be SQLite constraint violation'
      );

      // RIGOROUS POST-ROLLBACK AUDIT: Verify 100% pristine rollback
      // 1. Payment record MUST remain exactly in pre-transaction state
      const postPayment = await db.getFirstAsync<any>(`SELECT * FROM payments WHERE id = ?`, [
        paymentId,
      ]);
      assert.equal(
        postPayment.unallocated_amount_minor,
        prePayment.unallocated_amount_minor,
        'unallocated_amount_minor must NOT be updated when transaction fails'
      );
      assert.equal(
        postPayment.notes,
        prePayment.notes,
        'payment notes must remain in original state'
      );
      assert.equal(
        postPayment.updated_at,
        prePayment.updated_at,
        'payment updated_at must remain in original state'
      );

      // 2. ZERO allocation rows must have been persisted
      const postAllocations = await db.getAllAsync<any>(
        `SELECT * FROM payment_allocations WHERE payment_id = ?`,
        [paymentId]
      );
      assert.equal(
        postAllocations.length,
        preAllocationsCount,
        'payment_allocations must contain ZERO rows from aborted batch'
      );

      // 3. Sub 1 ledger MUST NOT have received the ₹20,000 credit that was processed before the error in the loop
      const postSub1Ledger = await getLocalLedger(db, sub1);
      assert.equal(
        postSub1Ledger.length,
        preSub1LedgerCount,
        'Sub 1 ledger entries must be rolled back completely'
      );

      const postSub2Ledger = await getLocalLedger(db, sub2);
      assert.equal(
        postSub2Ledger.length,
        preSub2LedgerCount,
        'Sub 2 ledger entries must remain unchanged'
      );

      // 4. Outbox MUST NOT contain orphaned mutation payloads
      const postOutboxCount = (await db.getAllAsync<any>(`SELECT * FROM sync_outbox`)).length;
      assert.equal(
        postOutboxCount,
        preOutboxCount,
        'sync_outbox must NOT contain any mutations from rolled back transaction'
      );
    });

    it('rolls back when an explicit JS error is thrown inside transaction callback', async () => {
      const db = await getLocalDb();

      const paymentId = 'pay-tx-js-error';
      await db.runAsync(
        `INSERT INTO payments (id, business_id, customer_id, amount_minor, unallocated_amount_minor, payment_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [paymentId, businessId, 'cust-x', 100000, 100000, '2026-11-06', '2026-11-06', '2026-11-06']
      );

      let threw = false;
      try {
        await db.withTransactionAsync(async () => {
          await db.runAsync(`UPDATE payments SET unallocated_amount_minor = 0 WHERE id = ?`, [
            paymentId,
          ]);
          throw new Error('Simulated network/hardware failure in allocation pipeline');
        });
      } catch (err: any) {
        threw = true;
        assert.equal(err.message, 'Simulated network/hardware failure in allocation pipeline');
      }

      assert.equal(threw, true);
      const row = await db.getFirstAsync<any>(`SELECT * FROM payments WHERE id = ?`, [paymentId]);
      assert.equal(
        row.unallocated_amount_minor,
        100000,
        'Rollback must restore previous unallocated amount'
      );
    });
  });

  describe('Adversarial Mission 3: Auto-Allocation Date Resolution with Complex Ledger Histories', () => {
    it('accurately resolves oldest uncleared debt timestamps under debts, advances, partial payments, and reversals', async () => {
      const db = await getLocalDb();

      // Customer A: Single debt with due_date
      const custA = 'cust-date-test-a';
      await saveLocalCustomer(db, {
        id: custA,
        businessId,
        name: 'Customer A (Due Date Priority)',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-05-01T00:00:00Z',
        updatedAt: '2026-05-01T00:00:00Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'deb-a1',
        businessId,
        customerId: custA,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-05-01T10:00:00Z',
        dueDate: '2026-05-20',
        description: 'Invoice with due date',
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

      // Customer B: Single debt without due_date (falls back to occurred_at)
      const custB = 'cust-date-test-b';
      await saveLocalCustomer(db, {
        id: custB,
        businessId,
        name: 'Customer B (Occurred At Fallback)',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-04-15T00:00:00Z',
        updatedAt: '2026-04-15T00:00:00Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'deb-b1',
        businessId,
        customerId: custB,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 75000,
        currency: 'INR',
        occurredAt: '2026-04-15T14:30:00Z',
        dueDate: null,
        description: 'Invoice without due date',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-04-15T14:30:00Z',
        updatedAt: '2026-04-15T14:30:00Z',
      });

      // Customer C: Multiple debts where 1st debt is 100% cleared by credit -> resolves 2nd debt date
      const custC = 'cust-date-test-c';
      await saveLocalCustomer(db, {
        id: custC,
        businessId,
        name: 'Customer C (First Debt Cleared)',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      });
      // Debt 1: ₹500 on Jan 1 (due Jan 10)
      await saveLocalLedgerEntry(db, {
        id: 'deb-c1',
        businessId,
        customerId: custC,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-01-01T10:00:00Z',
        dueDate: '2026-01-10',
        description: 'Jan debt',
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
      // Credit: ₹500 on Jan 15 (settles Debt 1 completely)
      await saveLocalLedgerEntry(db, {
        id: 'cred-c1',
        businessId,
        customerId: custC,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-01-15T10:00:00Z',
        dueDate: null,
        description: 'Jan payment',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-01-15T10:00:00Z',
        updatedAt: '2026-01-15T10:00:00Z',
      });
      // Debt 2: ₹300 on Feb 1 (due Feb 15) -> THIS IS THE EARLIEST UNCLEARED DEBT
      await saveLocalLedgerEntry(db, {
        id: 'deb-c2',
        businessId,
        customerId: custC,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 30000,
        currency: 'INR',
        occurredAt: '2026-02-01T10:00:00Z',
        dueDate: '2026-02-15',
        description: 'Feb debt',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-02-01T10:00:00Z',
        updatedAt: '2026-02-01T10:00:00Z',
      });

      // Customer D: Multiple debts where 1st debt is only PARTIALLY cleared -> resolves 1st debt date
      const custD = 'cust-date-test-d';
      await saveLocalCustomer(db, {
        id: custD,
        businessId,
        name: 'Customer D (First Debt Partially Cleared)',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      });
      // Debt 1: ₹500 on Jan 1 (due Jan 10)
      await saveLocalLedgerEntry(db, {
        id: 'deb-d1',
        businessId,
        customerId: custD,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-01-01T10:00:00Z',
        dueDate: '2026-01-10',
        description: 'Jan debt',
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
      // Credit: ₹300 on Jan 15 (only partial payment, ₹200 remains unpaid)
      await saveLocalLedgerEntry(db, {
        id: 'cred-d1',
        businessId,
        customerId: custD,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 30000,
        currency: 'INR',
        occurredAt: '2026-01-15T10:00:00Z',
        dueDate: null,
        description: 'Jan partial payment',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-01-15T10:00:00Z',
        updatedAt: '2026-01-15T10:00:00Z',
      });
      // Debt 2: ₹400 on Feb 1 (due Feb 15)
      await saveLocalLedgerEntry(db, {
        id: 'deb-d2',
        businessId,
        customerId: custD,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 40000,
        currency: 'INR',
        occurredAt: '2026-02-01T10:00:00Z',
        dueDate: '2026-02-15',
        description: 'Feb debt',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-02-01T10:00:00Z',
        updatedAt: '2026-02-01T10:00:00Z',
      });

      // Customer E: Advance received BEFORE any debts occur
      const custE = 'cust-date-test-e';
      await saveLocalCustomer(db, {
        id: custE,
        businessId,
        name: 'Customer E (Advance Before Debts)',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      });
      // Advance: ₹200 on Jan 01
      await saveLocalLedgerEntry(db, {
        id: 'adv-e1',
        businessId,
        customerId: custE,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 20000,
        currency: 'INR',
        occurredAt: '2026-01-01T10:00:00Z',
        dueDate: null,
        description: 'Early advance',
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
      // Debt 1: ₹500 on Feb 01 (due Feb 10) -> covered partially by advance, ₹300 unpaid
      await saveLocalLedgerEntry(db, {
        id: 'deb-e1',
        businessId,
        customerId: custE,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-02-01T10:00:00Z',
        dueDate: '2026-02-10',
        description: 'First order after advance',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-02-01T10:00:00Z',
        updatedAt: '2026-02-01T10:00:00Z',
      });

      // Customer F: Interleaved advances and debts
      // Adv 1: 10,000 on Jan 01
      // Adv 2: 20,000 on Jan 15
      // Total advances = 30,000
      // Deb 1: 15,000 on Feb 01 (due Feb 05) -> cleared
      // Deb 2: 10,000 on Feb 10 (due Feb 15) -> cleared (25,000 cleared, 5,000 advance left)
      // Deb 3: 20,000 on Mar 01 (due Mar 10) -> partially cleared by 5,000 (15,000 remains unpaid) -> THIS IS OLDEST UNCLEARED
      // Deb 4: 10,000 on Mar 15 (due Mar 20)
      const custF = 'cust-date-test-f';
      await saveLocalCustomer(db, {
        id: custF,
        businessId,
        name: 'Customer F (Interleaved Advances and Debts)',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'adv-f1',
        businessId,
        customerId: custF,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 10000,
        currency: 'INR',
        occurredAt: '2026-01-01T10:00:00Z',
        dueDate: null,
        description: 'Advance 1',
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
      await saveLocalLedgerEntry(db, {
        id: 'adv-f2',
        businessId,
        customerId: custF,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 20000,
        currency: 'INR',
        occurredAt: '2026-01-15T10:00:00Z',
        dueDate: null,
        description: 'Advance 2',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-01-15T10:00:00Z',
        updatedAt: '2026-01-15T10:00:00Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'deb-f1',
        businessId,
        customerId: custF,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 15000,
        currency: 'INR',
        occurredAt: '2026-02-01T10:00:00Z',
        dueDate: '2026-02-05',
        description: 'Order 1',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-02-01T10:00:00Z',
        updatedAt: '2026-02-01T10:00:00Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'deb-f2',
        businessId,
        customerId: custF,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 10000,
        currency: 'INR',
        occurredAt: '2026-02-10T10:00:00Z',
        dueDate: '2026-02-15',
        description: 'Order 2',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-02-10T10:00:00Z',
        updatedAt: '2026-02-10T10:00:00Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'deb-f3',
        businessId,
        customerId: custF,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 20000,
        currency: 'INR',
        occurredAt: '2026-03-01T10:00:00Z',
        dueDate: '2026-03-10',
        description: 'Order 3',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-03-01T10:00:00Z',
        updatedAt: '2026-03-01T10:00:00Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'deb-f4',
        businessId,
        customerId: custF,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 10000,
        currency: 'INR',
        occurredAt: '2026-03-15T10:00:00Z',
        dueDate: '2026-03-20',
        description: 'Order 4',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-03-15T10:00:00Z',
        updatedAt: '2026-03-15T10:00:00Z',
      });

      // Customer G: Reversed debt entry should NOT count
      const custG = 'cust-date-test-g';
      await saveLocalCustomer(db, {
        id: custG,
        businessId,
        name: 'Customer G (Reversed Entry Ignored)',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      });
      // Oldest entry on Jan 1 is REVERSED
      await saveLocalLedgerEntry(db, {
        id: 'deb-g-rev',
        businessId,
        customerId: custG,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 999999,
        currency: 'INR',
        occurredAt: '2026-01-01T10:00:00Z',
        dueDate: '2026-01-05',
        description: 'Reversed old invoice',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'REVERSED',
        reversalOfId: null,
        reversalReason: 'Billing mistake',
        createdByUserId: null,
        createdAt: '2026-01-01T10:00:00Z',
        updatedAt: '2026-01-02T10:00:00Z',
      });
      // Valid POSTED debt on May 1
      await saveLocalLedgerEntry(db, {
        id: 'deb-g-valid',
        businessId,
        customerId: custG,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-05-01T10:00:00Z',
        dueDate: '2026-05-15',
        description: 'Valid May invoice',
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

      // Customer H: No debts at all (only credits/advances)
      const custH = 'cust-date-test-h';
      await saveLocalCustomer(db, {
        id: custH,
        businessId,
        name: 'Customer H (Pure Credit Advance)',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'cred-h1',
        businessId,
        customerId: custH,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 100000,
        currency: 'INR',
        occurredAt: '2026-01-01T10:00:00Z',
        dueDate: null,
        description: 'Pure advance deposit',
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

      // Query all customers in a single batch call to getSubCustomerOldestDebtDates
      const queriedIds = [custA, custB, custC, custD, custE, custF, custG, custH];
      const datesMap = await getSubCustomerOldestDebtDates(db, queriedIds);

      // RIGOROUS ASSERTIONS FOR EACH CUSTOMER:
      // Customer A: Single debt with due_date
      assert.equal(datesMap[custA], '2026-05-20', 'Customer A must return due_date 2026-05-20');

      // Customer B: Single debt with null due_date
      assert.equal(
        datesMap[custB],
        '2026-04-15T14:30:00Z',
        'Customer B must fall back to occurred_at 2026-04-15T14:30:00Z'
      );

      // Customer C: First debt settled, second debt uncleared
      assert.equal(
        datesMap[custC],
        '2026-02-15',
        'Customer C must return 2026-02-15 (Debt 2 due date) because Debt 1 was completely settled'
      );

      // Customer D: First debt partially settled, still uncleared
      assert.equal(
        datesMap[custD],
        '2026-01-10',
        'Customer D must return 2026-01-10 (Debt 1 due date) because Debt 1 is still partially unpaid'
      );

      // Customer E: Advance received before debt, debt partially covers
      assert.equal(
        datesMap[custE],
        '2026-02-10',
        'Customer E must return 2026-02-10 (Debt 1 due date)'
      );

      // Customer F: Interleaved advances and debts
      assert.equal(
        datesMap[custF],
        '2026-03-10',
        'Customer F must return 2026-03-10 (Debt 3 due date) as Debts 1 & 2 were cleared by advances'
      );

      // Customer G: Reversed entry ignored, picks valid posted entry
      assert.equal(
        datesMap[custG],
        '2026-05-15',
        'Customer G must return 2026-05-15 (ignoring the reversed Jan entry)'
      );

      // Customer H: No debits at all -> must be undefined
      assert.equal(
        datesMap[custH],
        undefined,
        'Customer H with pure advance credit must not have an oldest debt date entry'
      );
    });
  });
});
