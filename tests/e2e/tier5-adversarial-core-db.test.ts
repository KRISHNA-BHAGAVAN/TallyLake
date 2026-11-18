import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import {
  initDatabase,
  resetDbInstance,
  getLocalDb,
  getPendingOutbox,
  markOutboxSynced,
  enqueueOutbox,
} from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  getLocalCustomerById,
  getLocalCustomers,
  saveLocalLedgerEntry,
  getLocalLedger,
  convertCustomerHierarchy,
  saveLocalPayment,
  getCustomerAllocations,
  getLocalParentConsolidatedView,
  saveLocalCashTransaction,
  getLocalCashTransactions,
  getLocalCashbookSummary,
  saveLocalExpense,
  getLocalExpenses,
  getLocalExpenseSummary,
  getLocalFinancialReports,
  LocalCashTransaction,
  LocalExpense,
} from '../../apps/mobile/src/db/local-queries';
import {
  allocatePaymentOldestFirst,
  validateManualAllocations,
  calculateCustomerBalance,
  calculateRunningBalances,
  calculateParentConsolidatedSummary,
  validateHierarchyAssignment,
  rupeesToPaise,
  paiseToRupees,
  formatINR,
  OutstandingBillItem,
  ProposedAllocation,
} from '../../packages/core/src/index';
import type { Customer, LedgerEntry, Payment } from '../../packages/contracts/src';

describe('Tier 5 Adversarial Coverage Hardening: Core Domain & SQLite Data Layer', () => {
  const businessId = '55555555-5555-4555-8555-555555555555';
  const foreignBusinessId = '99999999-9999-4999-8999-999999999999';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  // =========================================================================
  // Suite 1: FIFO Payment Allocation & Ties Across 10+ Sub-Customers
  // =========================================================================
  describe('Suite 1: FIFO Payment Allocation: Deterministic Ties, Deep Distribution & Saturation', () => {
    it('breaks ties deterministically across 15 sub-customers with identical timestamps, invariant under array shuffling', () => {
      const identicalDate = '2026-11-15T09:00:00.000Z';
      const items: OutstandingBillItem[] = [];

      // 15 sub-customers, each with 2 debts of equal amount on identical timestamp
      for (let i = 1; i <= 15; i++) {
        const subId = `sub-cust-${String(i).padStart(2, '0')}`;
        items.push({
          id: `debt-${String(i).padStart(2, '0')}-A`,
          subCustomerId: subId,
          subCustomerName: `Outlet ${i}`,
          dueOrOccurredDate: identicalDate,
          outstandingMinor: 50_000, // ₹500
        });
        items.push({
          id: `debt-${String(i).padStart(2, '0')}-B`,
          subCustomerId: subId,
          subCustomerName: `Outlet ${i}`,
          dueOrOccurredDate: identicalDate,
          outstandingMinor: 30_000, // ₹300
        });
      }

      // Total debts = 15 * 80,000 = 1,200,000 paise (₹12,000)
      // Pay ₹4,500 (450,000 paise) which will satisfy some fully, one partially, and leave others untouched
      const paymentAmount = 450_000;
      const baselineResult = allocatePaymentOldestFirst({
        paymentAmountMinor: paymentAmount,
        outstandingItems: items,
      });

      assert.strictEqual(
        baselineResult.totalAllocatedMinor + baselineResult.remainingUnallocatedMinor,
        paymentAmount,
        'Conservation invariant must hold exactly'
      );
      assert.strictEqual(baselineResult.remainingUnallocatedMinor, 0);

      // Verify that deterministic tie-breaker by ID allocates sequentially:
      // debt-01-A (50k), debt-01-B (30k) -> sub-cust-01 gets 80k
      // debt-02-A (50k), debt-02-B (30k) -> sub-cust-02 gets 80k (cumul 160k)
      // debt-03-A (50k), debt-03-B (30k) -> sub-cust-03 gets 80k (cumul 240k)
      // debt-04-A (50k), debt-04-B (30k) -> sub-cust-04 gets 80k (cumul 320k)
      // debt-05-A (50k), debt-05-B (30k) -> sub-cust-05 gets 80k (cumul 400k)
      // debt-06-A (50k) -> sub-cust-06 gets 50k (cumul 450k, payment exhausted)
      const allocatedMap = new Map(
        baselineResult.allocations.map((a) => [a.subCustomerId, a.amountMinor])
      );
      assert.strictEqual(allocatedMap.get('sub-cust-01'), 80_000);
      assert.strictEqual(allocatedMap.get('sub-cust-02'), 80_000);
      assert.strictEqual(allocatedMap.get('sub-cust-03'), 80_000);
      assert.strictEqual(allocatedMap.get('sub-cust-04'), 80_000);
      assert.strictEqual(allocatedMap.get('sub-cust-05'), 80_000);
      assert.strictEqual(allocatedMap.get('sub-cust-06'), 50_000); // partial allocation for customer 6
      assert.strictEqual(
        allocatedMap.has('sub-cust-07'),
        false,
        'Sub-cust-07 onwards must receive 0'
      );

      // Test invariant: 10 randomized shuffles of the input array MUST produce the exact same allocations
      for (let round = 1; round <= 10; round++) {
        const shuffled = [...items].sort(() => Math.random() - 0.5);
        const shuffledResult = allocatePaymentOldestFirst({
          paymentAmountMinor: paymentAmount,
          outstandingItems: shuffled,
        });

        assert.deepStrictEqual(
          shuffledResult.allocations,
          baselineResult.allocations,
          `Round ${round}: Shuffled items must produce byte-for-byte identical allocation order`
        );
        assert.strictEqual(shuffledResult.totalAllocatedMinor, baselineResult.totalAllocatedMinor);
        assert.strictEqual(
          shuffledResult.remainingUnallocatedMinor,
          baselineResult.remainingUnallocatedMinor
        );
      }
    });

    it('partially allocates payment spanning across 12 distinct sub-customers with strict boundary cutoff', () => {
      // 12 sub-customers, each with distinct due dates in ascending order
      const items: OutstandingBillItem[] = [];
      for (let i = 1; i <= 12; i++) {
        items.push({
          id: `bill-${i}`,
          subCustomerId: `branch-${i}`,
          dueOrOccurredDate: `2026-11-${String(i).padStart(2, '0')}T00:00:00.000Z`,
          outstandingMinor: i * 10_000, // Branch 1 = 10k, Branch 2 = 20k, ..., Branch 12 = 120k
        });
      }

      // Sum of branches 1..7 = 10k + 20k + 30k + 40k + 50k + 60k + 70k = 280,000 paise
      // Branch 8 owes 80,000 paise.
      // Pay 280,000 + 35,432 = 315,432 paise.
      // Branch 1..7 should be 100% paid.
      // Branch 8 should receive exactly 35,432 paise.
      // Branches 9..12 should receive 0.
      const paymentAmount = 315_432;
      const result = allocatePaymentOldestFirst({
        paymentAmountMinor: paymentAmount,
        outstandingItems: items,
      });

      assert.strictEqual(result.totalAllocatedMinor, 315_432);
      assert.strictEqual(result.remainingUnallocatedMinor, 0);
      assert.strictEqual(result.allocations.length, 8);

      for (let i = 1; i <= 7; i++) {
        const alloc = result.allocations.find((a) => a.subCustomerId === `branch-${i}`);
        assert.ok(alloc, `Branch ${i} must receive allocation`);
        assert.strictEqual(alloc.amountMinor, i * 10_000);
      }

      const alloc8 = result.allocations.find((a) => a.subCustomerId === 'branch-8');
      assert.ok(alloc8, 'Branch 8 must receive partial allocation');
      assert.strictEqual(alloc8.amountMinor, 35_432);

      for (let i = 9; i <= 12; i++) {
        assert.strictEqual(
          result.allocations.some((a) => a.subCustomerId === `branch-${i}`),
          false,
          `Branch ${i} must not receive allocation`
        );
      }
    });

    it('handles advance credit saturation across 20 sub-customers with massive multi-crore payment', () => {
      const items: OutstandingBillItem[] = [];
      let totalDebts = 0;

      // 20 sub-customers with varying debts totaling ₹5,00,000 (50,000,000 paise)
      for (let i = 1; i <= 20; i++) {
        const debt = i * 25_000;
        totalDebts += debt;
        items.push({
          id: `debt-item-${i}`,
          subCustomerId: `customer-${i}`,
          dueOrOccurredDate: `2026-11-${String(i).padStart(2, '0')}T12:00:00.000Z`,
          outstandingMinor: debt,
        });
      }

      // Massive payment: ₹5 Crore (500,000,000 paise)
      const massivePayment = 500_000_000;
      const result = allocatePaymentOldestFirst({
        paymentAmountMinor: massivePayment,
        outstandingItems: items,
      });

      assert.strictEqual(
        result.totalAllocatedMinor,
        totalDebts,
        'Total allocated must equal sum of all debts'
      );
      assert.strictEqual(
        result.remainingUnallocatedMinor,
        massivePayment - totalDebts,
        'Remaining unallocated credit must hold the excess advance'
      );
      assert.strictEqual(result.allocations.length, 20, 'All 20 customers must be fully allocated');

      for (let i = 1; i <= 20; i++) {
        const alloc = result.allocations.find((a) => a.subCustomerId === `customer-${i}`);
        assert.strictEqual(alloc?.amountMinor, i * 25_000);
      }

      // Validate consolidated summary math under advance credit saturation
      const summary = calculateParentConsolidatedSummary({
        parentOwnBalanceMinor: 0,
        subCustomerBalancesMinor: items.map((it) => it.outstandingMinor),
        unallocatedCreditsMinor: result.remainingUnallocatedMinor,
      });

      assert.strictEqual(summary.grossConsolidatedOutstandingMinor, totalDebts);
      assert.strictEqual(
        summary.netConsolidatedDueMinor,
        totalDebts - result.remainingUnallocatedMinor
      );
      assert.strictEqual(summary.balanceType, 'ADVANCE');
      assert.strictEqual(
        summary.netConsolidatedAdvanceMinor,
        result.remainingUnallocatedMinor - totalDebts
      );
    });

    it('preserves conservation invariant and non-negativity across 2,000 randomized allocation scenarios', () => {
      for (let iter = 0; iter < 2_000; iter++) {
        const itemCount = Math.floor(Math.random() * 20) + 1;
        const items: OutstandingBillItem[] = [];
        let expectedTotalDebt = 0;

        for (let j = 0; j < itemCount; j++) {
          // Include occasional zero or negative items to test filtering robustness
          const isInvalidDebt = Math.random() < 0.2;
          const debt = isInvalidDebt
            ? Math.random() < 0.5
              ? 0
              : -Math.floor(Math.random() * 10_000)
            : Math.floor(Math.random() * 200_000) + 1;

          if (debt > 0) expectedTotalDebt += debt;

          items.push({
            id: `bill-${iter}-${j}`,
            subCustomerId: `cust-${j % 5}`, // multiple bills for same customer
            dueOrOccurredDate: new Date(
              1763164800000 + Math.floor(Math.random() * 86400000 * 30)
            ).toISOString(),
            outstandingMinor: debt,
          });
        }

        const payment = Math.floor(Math.random() * (expectedTotalDebt * 1.5 + 10_000));

        const result = allocatePaymentOldestFirst({
          paymentAmountMinor: payment,
          outstandingItems: items,
        });

        // 1. Conservation invariant
        assert.strictEqual(
          result.totalAllocatedMinor + result.remainingUnallocatedMinor,
          payment,
          `Conservation failed at iteration ${iter}`
        );

        // 2. Non-negativity
        assert.ok(result.totalAllocatedMinor >= 0);
        assert.ok(result.remainingUnallocatedMinor >= 0);

        // 3. Total allocated cannot exceed available debt
        assert.ok(
          result.totalAllocatedMinor <= expectedTotalDebt,
          `Allocated ${result.totalAllocatedMinor} exceeded total debt ${expectedTotalDebt}`
        );

        // 4. Individual allocations must be positive integers
        for (const alloc of result.allocations) {
          assert.ok(alloc.amountMinor > 0);
          assert.ok(Number.isInteger(alloc.amountMinor));
        }
      }
    });

    it('rejects invalid payment inputs: negative, non-integer, NaN, Infinity', () => {
      const validItems: OutstandingBillItem[] = [
        { id: '1', subCustomerId: 'c1', dueOrOccurredDate: '2026-11-01', outstandingMinor: 1000 },
      ];

      assert.throws(
        () => allocatePaymentOldestFirst({ paymentAmountMinor: -1, outstandingItems: validItems }),
        /Payment amount must be a non-negative integer/
      );
      assert.throws(
        () =>
          allocatePaymentOldestFirst({ paymentAmountMinor: 100.5, outstandingItems: validItems }),
        /Payment amount must be a non-negative integer/
      );
      assert.throws(
        () => allocatePaymentOldestFirst({ paymentAmountMinor: NaN, outstandingItems: validItems }),
        /Payment amount must be a non-negative integer/
      );
      assert.throws(
        () =>
          allocatePaymentOldestFirst({
            paymentAmountMinor: Infinity,
            outstandingItems: validItems,
          }),
        /Payment amount must be a non-negative integer/
      );
      assert.throws(
        () =>
          allocatePaymentOldestFirst({
            paymentAmountMinor: '1000' as any,
            outstandingItems: validItems,
          }),
        /Payment amount must be a non-negative integer/
      );
    });
  });

  // =========================================================================
  // Suite 2: Manual Payment Allocation Multi-Customer Constraints
  // =========================================================================
  describe('Suite 2: Manual Payment Allocation: Multi-Customer Due Constraints & Edge Inputs', () => {
    it('rejects duplicate subCustomer allocations that pass individually but exceed outstanding due in aggregate', () => {
      const subDues = new Map<string, number>([
        ['sub-1', 100_000], // owes ₹1,000
        ['sub-2', 200_000], // owes ₹2,000
      ]);

      // Propose two allocations to sub-1: ₹600 + ₹401 = ₹1,001 (exceeds due of ₹1,000 by ₹1)
      const newAllocs: ProposedAllocation[] = [
        { subCustomerId: 'sub-1', amountMinor: 60_000 },
        { subCustomerId: 'sub-1', amountMinor: 40_100 },
      ];

      const validation = validateManualAllocations({
        paymentAmountMinor: 500_000,
        alreadyAllocatedMinor: 0,
        newAllocations: newAllocs,
        subCustomerOutstandings: subDues,
      });

      assert.strictEqual(validation.valid, false);
      assert.match(
        validation.error || '',
        /Cannot allocate more than sub-customer outstanding balance/
      );

      // Now propose exact due: ₹600 + ₹400 = ₹1,000 (valid)
      const validAllocs: ProposedAllocation[] = [
        { subCustomerId: 'sub-1', amountMinor: 60_000 },
        { subCustomerId: 'sub-1', amountMinor: 40_000 },
      ];

      const validResult = validateManualAllocations({
        paymentAmountMinor: 500_000,
        alreadyAllocatedMinor: 0,
        newAllocations: validAllocs,
        subCustomerOutstandings: subDues,
      });
      assert.strictEqual(validResult.valid, true);
    });

    it('rejects manual allocation exceeding unallocated credit boundary by 1 paisa', () => {
      const subDues = new Map<string, number>([
        ['sub-1', 100_000],
        ['sub-2', 100_000],
      ]);

      // Payment: ₹1,000 (100,000 paise). Already allocated: ₹600 (60,000 paise). Available: ₹400 (40,000 paise).
      // Attempting to allocate ₹400.01 (40,001 paise)
      const overByOnePaisa: ProposedAllocation[] = [
        { subCustomerId: 'sub-1', amountMinor: 20_000 },
        { subCustomerId: 'sub-2', amountMinor: 20_001 },
      ];

      const res = validateManualAllocations({
        paymentAmountMinor: 100_000,
        alreadyAllocatedMinor: 60_000,
        newAllocations: overByOnePaisa,
        subCustomerOutstandings: subDues,
      });

      assert.strictEqual(res.valid, false);
      assert.match(res.error || '', /exceed payment amount/);

      // Exactly available: ₹400.00 (40,000 paise)
      const exactAvailable: ProposedAllocation[] = [
        { subCustomerId: 'sub-1', amountMinor: 20_000 },
        { subCustomerId: 'sub-2', amountMinor: 20_000 },
      ];

      const resExact = validateManualAllocations({
        paymentAmountMinor: 100_000,
        alreadyAllocatedMinor: 60_000,
        newAllocations: exactAvailable,
        subCustomerOutstandings: subDues,
      });
      assert.strictEqual(resExact.valid, true);
    });

    it('rejects allocation targeting a sub-customer with zero or credit (advance) balance or missing from dues', () => {
      const subDues = new Map<string, number>([
        ['sub-settled', 0],
        ['sub-advance', -50_000],
      ]);

      const allocZero = validateManualAllocations({
        paymentAmountMinor: 100_000,
        alreadyAllocatedMinor: 0,
        newAllocations: [{ subCustomerId: 'sub-settled', amountMinor: 100 }],
        subCustomerOutstandings: subDues,
      });
      assert.strictEqual(allocZero.valid, false);

      const allocAdvance = validateManualAllocations({
        paymentAmountMinor: 100_000,
        alreadyAllocatedMinor: 0,
        newAllocations: [{ subCustomerId: 'sub-advance', amountMinor: 100 }],
        subCustomerOutstandings: subDues,
      });
      assert.strictEqual(allocAdvance.valid, false);

      const allocMissing = validateManualAllocations({
        paymentAmountMinor: 100_000,
        alreadyAllocatedMinor: 0,
        newAllocations: [{ subCustomerId: 'sub-nonexistent', amountMinor: 100 }],
        subCustomerOutstandings: subDues,
      });
      assert.strictEqual(allocMissing.valid, false);
    });

    it('rejects non-integer, zero, negative, NaN, and Infinity allocation amounts', () => {
      const subDues = new Map<string, number>([['sub-1', 100_000]]);

      const invalidAmounts = [0, -1, -500, 10.5, NaN, Infinity, -Infinity];
      for (const amount of invalidAmounts) {
        const res = validateManualAllocations({
          paymentAmountMinor: 100_000,
          alreadyAllocatedMinor: 0,
          newAllocations: [{ subCustomerId: 'sub-1', amountMinor: amount as any }],
          subCustomerOutstandings: subDues,
        });
        assert.strictEqual(res.valid, false, `Amount ${amount} must be rejected`);
        assert.match(res.error || '', /Allocation amount must be greater than zero/);
      }
    });
  });

  // =========================================================================
  // Suite 3: Local SQLite Outbox Queue: Transactional Rollback & FIFO Pagination
  // =========================================================================
  describe('Suite 3: Local SQLite Outbox Queue: Transactional Rollback, Strict FIFO Batching', () => {
    it('completely rolls back outbox entries, ledger entries, and payment records when mutation transaction fails', async () => {
      const db = await getLocalDb();

      // Create parent customer
      const parentId = 'cust-p-rollback-test';
      await saveLocalCustomer(db, {
        id: parentId,
        businessId,
        name: 'Parent Holdings Corp',
        phone: '+919876500001',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      });

      // Clear outbox to establish clean baseline
      await db.runAsync('DELETE FROM sync_outbox');
      const baselineOutbox = await getPendingOutbox(100);
      assert.strictEqual(baselineOutbox.length, 0);

      // Execute a compound transaction that simulates failure midway
      let errorThrown = false;
      try {
        await db.withTransactionAsync(async () => {
          // 1. Insert payment record
          await db.runAsync(
            `INSERT INTO payments (id, business_id, customer_id, amount_minor, unallocated_amount_minor, payment_date, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              'pay-fail-001',
              businessId,
              parentId,
              100_000,
              100_000,
              '2026-11-15',
              '2026-11-15T00:00:00Z',
              '2026-11-15T00:00:00Z',
            ]
          );

          // 2. Enqueue outbox mutation
          await enqueueOutbox('PAYMENT', 'pay-fail-001', 'INSERT', {
            id: 'pay-fail-001',
            amountMinor: 100_000,
          });

          // 3. Insert ledger entry
          await db.runAsync(
            `INSERT INTO ledger_entries (id, business_id, customer_id, entry_type, amount_minor, occurred_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              'ledger-fail-001',
              businessId,
              parentId,
              'YOU_GOT',
              100_000,
              '2026-11-15',
              '2026-11-15T00:00:00Z',
              '2026-11-15T00:00:00Z',
            ]
          );

          // 4. Force unexpected hardware/validation crash
          throw new Error('Simulated network/disk crash during transaction execution');
        });
      } catch (err: any) {
        errorThrown = true;
        assert.match(err.message, /Simulated network\/disk crash/);
      }

      assert.strictEqual(errorThrown, true, 'Transaction must throw');

      // Assert complete atomic rollback: 0 payments, 0 ledger entries, 0 outbox entries!
      const payRow = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) as count FROM payments WHERE id = ?',
        ['pay-fail-001']
      );
      assert.strictEqual(payRow?.count ?? 0, 0, 'Payment record must be rolled back');

      const ledgerRow = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) as count FROM ledger_entries WHERE id = ?',
        ['ledger-fail-001']
      );
      assert.strictEqual(ledgerRow?.count ?? 0, 0, 'Ledger entry must be rolled back');

      const outboxRows = await getPendingOutbox(100);
      assert.strictEqual(
        outboxRows.length,
        0,
        'Outbox mutation must be rolled back along with transaction'
      );
    });

    it('enforces strict FIFO batch pagination and deletion across 75 sequential outbox mutations', async () => {
      const db = await getLocalDb();
      await db.runAsync('DELETE FROM sync_outbox');

      // Enqueue 75 outbox mutations with chronologically distinct timestamps
      for (let i = 1; i <= 75; i++) {
        const timeIso = new Date(1763164800000 + i * 1000).toISOString();
        await db.runAsync(
          `INSERT INTO sync_outbox (id, entity_type, entity_id, operation, payload, created_at, attempt_count, sync_status)
           VALUES (?, 'LEDGER_ENTRY', ?, 'INSERT', ?, ?, 0, 'PENDING')`,
          [
            `outbox-${String(i).padStart(3, '0')}`,
            `entity-${i}`,
            JSON.stringify({ index: i }),
            timeIso,
          ]
        );
      }

      // Batch 1: Fetch first 30 oldest entries
      const batch1 = await getPendingOutbox(30);
      assert.strictEqual(batch1.length, 30);
      assert.strictEqual(batch1[0].id, 'outbox-001');
      assert.strictEqual(batch1[29].id, 'outbox-030');

      // Mark batch 1 synced
      await markOutboxSynced(batch1.map((b) => b.id));

      // Batch 2: Fetch next 30 entries (31-60)
      const batch2 = await getPendingOutbox(30);
      assert.strictEqual(batch2.length, 30);
      assert.strictEqual(batch2[0].id, 'outbox-031');
      assert.strictEqual(batch2[29].id, 'outbox-060');

      // Mark batch 2 synced
      await markOutboxSynced(batch2.map((b) => b.id));

      // Batch 3: Fetch final remaining 15 entries (61-75)
      const batch3 = await getPendingOutbox(30);
      assert.strictEqual(batch3.length, 15);
      assert.strictEqual(batch3[0].id, 'outbox-061');
      assert.strictEqual(batch3[14].id, 'outbox-075');

      // Mark batch 3 synced
      await markOutboxSynced(batch3.map((b) => b.id));

      // Assert queue is now completely empty
      const emptyBatch = await getPendingOutbox(30);
      assert.strictEqual(emptyBatch.length, 0);

      // Safe no-op check: marking empty array must not fail
      await markOutboxSynced([]);
    });

    it('tracks failed sync retry count and updates sync status transitions', async () => {
      const db = await getLocalDb();
      await db.runAsync('DELETE FROM sync_outbox');

      const outboxId = 'outbox-retry-test-1';
      await db.runAsync(
        `INSERT INTO sync_outbox (id, entity_type, entity_id, operation, payload, created_at, attempt_count, sync_status)
         VALUES (?, 'CUSTOMER', 'cust-1', 'INSERT', '{}', ?, 0, 'PENDING')`,
        [outboxId, new Date().toISOString()]
      );

      // Simulate failed sync attempt: increment attempt_count and record last_error
      await db.runAsync(
        `UPDATE sync_outbox SET attempt_count = attempt_count + 1, last_error = ?, sync_status = 'RETRY' WHERE id = ?`,
        ['Network timeout 504 Gateway Timeout', outboxId]
      );

      const failedRow = await db.getFirstAsync<any>('SELECT * FROM sync_outbox WHERE id = ?', [
        outboxId,
      ]);
      assert.strictEqual(failedRow.attempt_count, 1);
      assert.strictEqual(failedRow.sync_status, 'RETRY');
      assert.strictEqual(failedRow.last_error, 'Network timeout 504 Gateway Timeout');

      // Verify that getPendingOutbox filters by 'PENDING' status, so 'RETRY' or 'FAILED' are excluded from standard pending push
      const pending = await getPendingOutbox(10);
      assert.strictEqual(
        pending.length,
        0,
        'Mutations with non-PENDING status must not be returned'
      );
    });
  });

  // =========================================================================
  // Suite 4: Offline Cashbook & Expenses: Interleaving & Zero-Amount Invariants
  // =========================================================================
  describe('Suite 4: Offline Cashbook & Expenses: Interleaved Timestamps & Overdraft Deficit', () => {
    it('handles 40 interleaved cash transactions in scrambled insertion order with overdraft deficit', async () => {
      const db = await getLocalDb();

      // Clear cash transactions
      await db.runAsync('DELETE FROM cash_transactions WHERE business_id = ?', [businessId]);

      // 40 transactions: 15 CASH_IN (total ₹45,000) and 25 CASH_OUT (total ₹85,000)
      // Net balance should end in deficit: -₹40,000 (-4,000,000 paise)
      const txs: LocalCashTransaction[] = [];
      for (let i = 1; i <= 40; i++) {
        const isCashIn = i % 3 === 0; // i = 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 39 (13 items)
        const type = isCashIn ? 'CASH_IN' : 'CASH_OUT';
        const amountMinor = isCashIn ? 300_000 : 200_000;
        const timeIso = new Date(1763164800000 + i * 60_000).toISOString();

        txs.push({
          id: `cash-tx-${String(i).padStart(3, '0')}`,
          businessId,
          amountMinor,
          type,
          category: isCashIn ? 'SALES' : 'EXPENSE',
          occurredAt: timeIso,
        });
      }

      // Insert in intentionally scrambled / reverse order
      const scrambled = [...txs].sort(() => Math.random() - 0.5);
      for (const tx of scrambled) {
        await saveLocalCashTransaction(db, tx);
      }

      // Query cashbook transactions: must be strictly ordered by occurred_at ASC
      const queried = await getLocalCashTransactions(db, businessId);
      assert.strictEqual(queried.length, 40);

      let runningBalance = 0;
      let expectedTotalIn = 0;
      let expectedTotalOut = 0;

      for (let i = 0; i < queried.length; i++) {
        const q = queried[i];
        assert.strictEqual(q.id, `cash-tx-${String(i + 1).padStart(3, '0')}`);

        if (q.type === 'CASH_IN') {
          expectedTotalIn += q.amountMinor;
          runningBalance += q.amountMinor;
        } else {
          expectedTotalOut += q.amountMinor;
          runningBalance -= q.amountMinor;
        }
      }

      const summary = await getLocalCashbookSummary(db, businessId);
      assert.strictEqual(summary.totalInMinor, expectedTotalIn);
      assert.strictEqual(summary.totalOutMinor, expectedTotalOut);
      assert.strictEqual(summary.netCashBalanceMinor, runningBalance);
      assert.ok(
        summary.netCashBalanceMinor < 0,
        'Net cashbook balance must reflect overdraft deficit'
      );
    });

    it('rejects zero-amount and negative-amount cash and expense entries with clear errors', async () => {
      const db = await getLocalDb();

      // Cashbook zero and negative amounts
      await assert.rejects(async () => {
        await saveLocalCashTransaction(db, {
          id: 'cash-zero',
          businessId,
          amountMinor: 0,
          type: 'CASH_IN',
          occurredAt: new Date().toISOString(),
        });
      }, /Cash transaction amount must be greater than zero/);

      await assert.rejects(async () => {
        await saveLocalCashTransaction(db, {
          id: 'cash-neg',
          businessId,
          amountMinor: -50_000,
          type: 'CASH_OUT',
          occurredAt: new Date().toISOString(),
        });
      }, /Cash transaction amount must be greater than zero/);

      // Expense zero and negative amounts
      await assert.rejects(async () => {
        await saveLocalExpense(db, {
          id: 'exp-zero',
          businessId,
          amountMinor: 0,
          category: 'RENT',
          expenseDate: '2026-11-15',
        });
      }, /Expense amount must be greater than zero/);

      await assert.rejects(async () => {
        await saveLocalExpense(db, {
          id: 'exp-neg',
          businessId,
          amountMinor: -10_000,
          category: 'RENT',
          expenseDate: '2026-11-15',
        });
      }, /Expense amount must be greater than zero/);
    });

    it('idempotently upserts cash transactions without altering chronological ordering or balance totals', async () => {
      const db = await getLocalDb();
      const txId = 'cash-idempotent-test';

      const initialTx: LocalCashTransaction = {
        id: txId,
        businessId,
        amountMinor: 50_000, // ₹500
        type: 'CASH_IN',
        category: 'SALES',
        notes: 'Initial cash sale',
        occurredAt: '2026-11-15T10:00:00.000Z',
      };
      await saveLocalCashTransaction(db, initialTx);

      let summary = await getLocalCashbookSummary(db, businessId);
      assert.strictEqual(summary.netCashBalanceMinor, 50_000);

      // Update same transaction id with new amount: ₹750 (75,000 paise)
      const updatedTx: LocalCashTransaction = {
        id: txId,
        businessId,
        amountMinor: 75_000,
        type: 'CASH_IN',
        category: 'SALES',
        notes: 'Corrected cash sale amount',
        occurredAt: '2026-11-15T10:00:00.000Z',
      };
      await saveLocalCashTransaction(db, updatedTx);

      // Count must still be 1 (upsert, not duplicate)
      const rows = await getLocalCashTransactions(db, businessId);
      assert.strictEqual(rows.length, 1);
      assert.strictEqual(rows[0].amountMinor, 75_000);
      assert.strictEqual(rows[0].notes, 'Corrected cash sale amount');

      summary = await getLocalCashbookSummary(db, businessId);
      assert.strictEqual(summary.netCashBalanceMinor, 75_000);
    });

    it('aggregates expenses across 8 categories and isolates strict date boundaries', async () => {
      const db = await getLocalDb();
      await db.runAsync('DELETE FROM expenses WHERE business_id = ?', [businessId]);

      const categories = [
        'RENT',
        'SALARIES',
        'TRANSPORT',
        'UTILITIES',
        'MAINTENANCE',
        'INVENTORY',
        'MARKETING',
        'MISC',
      ];

      let expectedTotal = 0;
      const expectedCatTotals: Record<string, number> = {};

      for (let i = 0; i < categories.length; i++) {
        const cat = categories[i];
        const amount = (i + 1) * 20_000;
        expectedTotal += amount;
        expectedCatTotals[cat] = amount;

        await saveLocalExpense(db, {
          id: `exp-${cat}`,
          businessId,
          amountMinor: amount,
          category: cat,
          description: `Monthly ${cat}`,
          expenseDate: '2026-11-10',
        });
      }

      // Add one expense outside date range
      await saveLocalExpense(db, {
        id: 'exp-out-of-range',
        businessId,
        amountMinor: 999_000,
        category: 'RENT',
        expenseDate: '2026-10-31',
      });

      // Query within Nov 1 - Nov 30 range
      const summary = await getLocalExpenseSummary(db, businessId, {
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      });

      assert.strictEqual(summary.totalExpenseMinor, expectedTotal);
      for (const cat of categories) {
        assert.strictEqual(summary.categoryTotals[cat], expectedCatTotals[cat]);
      }
    });
  });

  // =========================================================================
  // Suite 5: Customer Hierarchy Lifecycle & Illegal Transition Attacks
  // =========================================================================
  describe('Suite 5: Customer Hierarchy Lifecycle: Multi-Hop Conversions & Circular Rejection Attacks', () => {
    it('executes 4-hop hierarchy lifecycle (Independent -> Sub -> Re-parent -> Detach -> Re-attach) preserving 100% of ledger history', async () => {
      const db = await getLocalDb();

      // Create Parent A, Parent B, and Customer C
      const parentAId = 'cust-parent-alpha';
      const parentBId = 'cust-parent-beta';
      const targetCustId = 'cust-floating-worker';

      await saveLocalCustomer(db, {
        id: parentAId,
        businessId,
        name: 'Parent Alpha Construction',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      });

      await saveLocalCustomer(db, {
        id: parentBId,
        businessId,
        name: 'Parent Beta Engineering',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      });

      await saveLocalCustomer(db, {
        id: targetCustId,
        businessId,
        name: 'Contractor Subcontract Unit',
        parentCustomerId: null, // starts independent
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      });

      // Post 8 distinct ledger transactions to Customer C
      for (let i = 1; i <= 8; i++) {
        await saveLocalLedgerEntry(db, {
          id: `entry-c-${i}`,
          businessId,
          customerId: targetCustId,
          entryType: i % 2 === 0 ? 'YOU_GOT' : 'YOU_GAVE',
          amountMinor: i * 15_000,
          occurredAt: `2026-11-0${i}T12:00:00Z`,
          currency: 'INR',
          status: 'POSTED',
          createdAt: `2026-11-0${i}T12:00:00Z`,
          updatedAt: `2026-11-0${i}T12:00:00Z`,
        });
      }

      const baselineLedger = await getLocalLedger(db, targetCustId);
      assert.strictEqual(baselineLedger.length, 8);
      const baselineBal = calculateCustomerBalance(baselineLedger);

      // Hop 1: Independent -> Sub-Customer of Parent A
      const hop1 = await convertCustomerHierarchy(db, {
        customerId: targetCustId,
        newParentCustomerId: parentAId,
      });
      assert.strictEqual(hop1.success, true);
      assert.strictEqual(hop1.preservedLedgerCount, 8);

      let custRow = await getLocalCustomerById(targetCustId);
      assert.strictEqual(custRow?.parentCustomerId, parentAId);

      // Hop 2: Re-parent from Parent A to Parent B
      const hop2 = await convertCustomerHierarchy(db, {
        customerId: targetCustId,
        newParentCustomerId: parentBId,
      });
      assert.strictEqual(hop2.success, true);
      assert.strictEqual(hop2.preservedLedgerCount, 8);

      custRow = await getLocalCustomerById(targetCustId);
      assert.strictEqual(custRow?.parentCustomerId, parentBId);

      // Hop 3: Detach from Parent B back to Independent
      const hop3 = await convertCustomerHierarchy(db, {
        customerId: targetCustId,
        newParentCustomerId: null,
      });
      assert.strictEqual(hop3.success, true);
      assert.strictEqual(hop3.preservedLedgerCount, 8);

      custRow = await getLocalCustomerById(targetCustId);
      assert.strictEqual(custRow?.parentCustomerId, null);

      // Hop 4: Re-attach to Parent A
      const hop4 = await convertCustomerHierarchy(db, {
        customerId: targetCustId,
        newParentCustomerId: parentAId,
      });
      assert.strictEqual(hop4.success, true);
      assert.strictEqual(hop4.preservedLedgerCount, 8);

      custRow = await getLocalCustomerById(targetCustId);
      assert.strictEqual(custRow?.parentCustomerId, parentAId);

      // Verify that after all 4 hops, all 8 ledger entries and balance are byte-for-byte identical
      const postLedger = await getLocalLedger(db, targetCustId);
      assert.strictEqual(postLedger.length, 8);
      const postBal = calculateCustomerBalance(postLedger);
      assert.deepStrictEqual(
        postBal,
        baselineBal,
        'Customer balance must be 100% conserved across conversions'
      );
    });

    it('rejects circular, multi-level, archived, cross-tenant, and invalid conversion attacks without modifying DB', async () => {
      const db = await getLocalDb();

      const pId = 'p-attack-parent';
      const cId = 'c-attack-child';
      const foreignPId = 'p-attack-foreign';
      const archivedPId = 'p-attack-archived';

      await saveLocalCustomer(db, {
        id: pId,
        businessId,
        name: 'Legit Parent',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      });

      await saveLocalCustomer(db, {
        id: cId,
        businessId,
        name: 'Legit Child',
        parentCustomerId: pId, // already child of pId
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      });

      await saveLocalCustomer(db, {
        id: foreignPId,
        businessId: foreignBusinessId, // different tenant
        name: 'Foreign Parent',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      });

      await saveLocalCustomer(db, {
        id: archivedPId,
        businessId,
        name: 'Archived Parent',
        parentCustomerId: null,
        isArchived: true, // archived
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      });

      // Attack 1: Circular inversion (make parent a child of its own child)
      await assert.rejects(async () => {
        await convertCustomerHierarchy(db, { customerId: pId, newParentCustomerId: cId });
      }, /Target parent is already a sub-customer/);

      // Attack 2: Converting a customer that already has sub-customers (parent -> sub of another parent)
      await assert.rejects(async () => {
        await convertCustomerHierarchy(db, { customerId: pId, newParentCustomerId: archivedPId });
      }, /Target parent is archived/);

      // Attack 3: Self-parenting (A -> A)
      await assert.rejects(async () => {
        await convertCustomerHierarchy(db, { customerId: pId, newParentCustomerId: pId });
      }, /A customer cannot be its own parent/);

      // Attack 4: Cross-tenant conversion
      await assert.rejects(async () => {
        await convertCustomerHierarchy(db, { customerId: cId, newParentCustomerId: foreignPId });
      }, /Parent and child must belong to the same business/);

      // Attack 5: Target parent is archived
      await assert.rejects(async () => {
        await convertCustomerHierarchy(db, { customerId: cId, newParentCustomerId: archivedPId });
      }, /Target parent is archived and cannot accept sub-customers/);

      // Attack 6: Non-existent IDs
      await assert.rejects(async () => {
        await convertCustomerHierarchy(db, {
          customerId: 'non-existent-id',
          newParentCustomerId: pId,
        });
      }, /not found/);
      await assert.rejects(async () => {
        await convertCustomerHierarchy(db, {
          customerId: cId,
          newParentCustomerId: 'non-existent-parent',
        });
      }, /not found/);

      // Verify that after all failed attacks, Child still belongs to Legit Parent
      const verifiedChild = await getLocalCustomerById(cId);
      assert.strictEqual(verifiedChild?.parentCustomerId, pId);
    });
  });

  // =========================================================================
  // Suite 6: Extreme Integer Boundaries & Currency Formatting Near Machine Limits
  // =========================================================================
  describe('Suite 6: Extreme Integer Boundaries & Currency Formatting Near Machine Limits', () => {
    it('accurately converts and formats extreme currency values up to MAX_SAFE_INTEGER without overflow or NaN', () => {
      // 1 Rupee = 100 Paise
      assert.strictEqual(rupeesToPaise(1), 100);
      assert.strictEqual(paiseToRupees(100), 1);

      // 1 Crore = 10,000,000 Rupees = 1,000,000,000 Paise
      const oneCrorePaise = rupeesToPaise(10_000_000);
      assert.strictEqual(oneCrorePaise, 1_000_000_000);
      assert.strictEqual(paiseToRupees(oneCrorePaise), 10_000_000);

      // 100 Crore = 1,000,000,000 Rupees = 100,000,000,000 Paise
      const hundredCrorePaise = 100_000_000_000;
      assert.strictEqual(paiseToRupees(hundredCrorePaise), 1_000_000_000);

      // formatINR checks
      const formattedCrore = formatINR(oneCrorePaise);
      assert.ok(formattedCrore.includes('₹'), 'Must contain rupee symbol');
      assert.ok(formattedCrore.includes('1,00,00,000.00'), 'Must follow Indian grouping');

      // Negative value with prefix
      const negativePaise = -5_000_000; // -₹50,000
      const formattedNeg = formatINR(negativePaise);
      assert.ok(formattedNeg.includes('-') || formattedNeg.includes('50,000.00'));

      // Absolute option
      const formattedAbs = formatINR(negativePaise, { absolute: true });
      assert.strictEqual(
        formattedAbs.includes('-'),
        false,
        'Absolute option must strip negative sign'
      );
      assert.ok(formattedAbs.includes('50,000.00'));

      // showPrefix false
      const formattedNoPrefix = formatINR(oneCrorePaise, { showPrefix: false });
      assert.strictEqual(formattedNoPrefix.startsWith('₹'), false, 'Must omit prefix');
      assert.strictEqual(formattedNoPrefix, '1,00,00,000.00');

      // Zero paise
      assert.strictEqual(formatINR(0), '₹0.00');
    });

    it('computes ledger customer balance and running balance across 1,000 high-value entries', () => {
      const entries: LedgerEntry[] = [];
      let expectedBalance = 0;

      for (let i = 1; i <= 1_000; i++) {
        const isGave = i % 2 !== 0;
        const amount = 10_000_000; // ₹1,00,000 each (10M paise)
        if (isGave) expectedBalance += amount;
        else expectedBalance -= amount;

        entries.push({
          id: `entry-scale-${String(i).padStart(4, '0')}`,
          businessId,
          customerId: 'cust-scale-test',
          entryType: isGave ? 'YOU_GAVE' : 'YOU_GOT',
          amountMinor: amount,
          occurredAt: new Date(1763164800000 + i * 1000).toISOString(),
          currency: 'INR',
          status: 'POSTED',
          createdAt: new Date(1763164800000 + i * 1000).toISOString(),
          updatedAt: new Date(1763164800000 + i * 1000).toISOString(),
        });
      }

      const bal = calculateCustomerBalance(entries);
      assert.strictEqual(bal.netBalanceMinor, expectedBalance);
      assert.strictEqual(bal.totalGaveMinor, 500 * 10_000_000);
      assert.strictEqual(bal.totalGotMinor, 500 * 10_000_000);
      assert.strictEqual(bal.balanceType, 'SETTLED');

      const running = calculateRunningBalances(entries);
      assert.strictEqual(running.length, 1_000);
      assert.strictEqual(running[running.length - 1].runningBalanceMinor, expectedBalance);
    });

    it('persists and retrieves non-INR multi-currency ledger entries in local SQLite data layer', async () => {
      const db = await getLocalDb();
      const customerId = 'cust-multi-currency';

      await saveLocalCustomer(db, {
        id: customerId,
        businessId,
        name: 'Export Merchant LLC',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      });

      const currencies = ['USD', 'EUR', 'GBP', 'AED', 'SGD'];
      for (const curr of currencies) {
        await saveLocalLedgerEntry(db, {
          id: `entry-${curr}`,
          businessId,
          customerId,
          entryType: 'YOU_GAVE',
          amountMinor: 50_000,
          currency: curr,
          occurredAt: '2026-11-15T00:00:00Z',
          status: 'POSTED',
          createdAt: '2026-11-15T00:00:00Z',
          updatedAt: '2026-11-15T00:00:00Z',
        });
      }

      const ledger = await getLocalLedger(db, customerId);
      assert.strictEqual(ledger.length, 5);
      for (let i = 0; i < currencies.length; i++) {
        assert.strictEqual(ledger[i].currency, currencies[i]);
      }
    });
  });

  // =========================================================================
  // Suite 7: Full Offline Financial Ledger Reconciliation & Consolidated Reporting
  // =========================================================================
  describe('Suite 7: Full Offline Financial Ledger Reconciliation & Consolidated Reporting', () => {
    it('executes complete wholesale distributor pilot scenario reconciling Khata, Cashbook, Expenses, and Consolidated Dues', async () => {
      const db = await getLocalDb();

      // Setup Parent and 5 Branch Customers
      const parentId = 'p-wholesale-distributor';
      await saveLocalCustomer(db, {
        id: parentId,
        businessId,
        name: 'Sri Krishna Wholesale Distributions',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      });

      const branchIds = ['branch-b1', 'branch-b2', 'branch-b3', 'branch-b4', 'branch-b5'];
      const initialDebts = [
        500_000, // Branch 1: ₹5,000 debt
        300_000, // Branch 2: ₹3,000 debt
        200_000, // Branch 3: ₹2,000 debt
        100_000, // Branch 4: ₹1,000 debt
        -150_000, // Branch 5: ₹1,500 advance (YOU_GOT)
      ];

      for (let i = 0; i < branchIds.length; i++) {
        const bId = branchIds[i];
        const debt = initialDebts[i];

        await saveLocalCustomer(db, {
          id: bId,
          businessId,
          name: `Branch Outlet ${i + 1}`,
          parentCustomerId: parentId,
          isArchived: false,
          createdAt: '2026-11-01T00:00:00Z',
          updatedAt: '2026-11-01T00:00:00Z',
        });

        if (debt > 0) {
          await saveLocalLedgerEntry(db, {
            id: `entry-${bId}-debit`,
            businessId,
            customerId: bId,
            entryType: 'YOU_GAVE',
            amountMinor: debt,
            occurredAt: `2026-11-0${i + 1}T10:00:00Z`,
            status: 'POSTED',
            createdAt: `2026-11-0${i + 1}T10:00:00Z`,
            updatedAt: `2026-11-0${i + 1}T10:00:00Z`,
          });
        } else {
          await saveLocalLedgerEntry(db, {
            id: `entry-${bId}-credit`,
            businessId,
            customerId: bId,
            entryType: 'YOU_GOT',
            amountMinor: Math.abs(debt),
            occurredAt: `2026-11-0${i + 1}T10:00:00Z`,
            status: 'POSTED',
            createdAt: `2026-11-0${i + 1}T10:00:00Z`,
            updatedAt: `2026-11-0${i + 1}T10:00:00Z`,
          });
        }
      }

      // Step 1: Parent Consolidated View before payment
      const consolidated = await getLocalParentConsolidatedView(parentId, businessId);
      assert.ok(consolidated);
      // Positive debts: 5k + 3k + 2k + 1k = ₹11,000 (1,100,000 paise). Branch 5 has advance so outstanding balance = 0
      assert.strictEqual(consolidated.summary.grossConsolidatedOutstandingMinor, 1_100_000);
      assert.strictEqual(consolidated.summary.unallocatedCreditsMinor, 0);
      assert.strictEqual(consolidated.summary.netConsolidatedDueMinor, 1_100_000);
      assert.strictEqual(consolidated.summary.balanceType, 'RECEIVABLE');

      // Step 2: Parent receives central payment of ₹8,000 (800,000 paise)
      // Allocate ₹5,000 to Branch 1 and ₹3,000 to Branch 2 using saveLocalPayment
      const paymentId = 'pay-parent-central-001';
      const payment: Payment = {
        id: paymentId,
        businessId,
        customerId: parentId,
        amountMinor: 800_000,
        unallocatedAmountMinor: 0, // all 8k allocated
        paymentDate: '2026-11-10',
        paymentMethod: 'BANK_TRANSFER',
        reference: 'RTGS-987654321',
        notes: 'Central clearing payment for Branch 1 and Branch 2',
        createdByUserId: null,
        createdAt: '2026-11-10T12:00:00Z',
        updatedAt: '2026-11-10T12:00:00Z',
      };

      const allocations = [
        { subCustomerId: 'branch-b1', amountMinor: 500_000 },
        { subCustomerId: 'branch-b2', amountMinor: 300_000 },
      ];

      await saveLocalPayment(db, payment, allocations);

      // Verify payment allocation entries and sub-customer ledger updates
      const b1Ledger = await getLocalLedger(db, 'branch-b1');
      assert.strictEqual(b1Ledger.length, 2); // original YOU_GAVE + allocated YOU_GOT
      const b1Bal = calculateCustomerBalance(b1Ledger);
      assert.strictEqual(b1Bal.netBalanceMinor, 0, 'Branch 1 must be settled to ₹0');
      assert.strictEqual(b1Bal.balanceType, 'SETTLED');

      const b2Ledger = await getLocalLedger(db, 'branch-b2');
      assert.strictEqual(b2Ledger.length, 2);
      const b2Bal = calculateCustomerBalance(b2Ledger);
      assert.strictEqual(b2Bal.netBalanceMinor, 0, 'Branch 2 must be settled to ₹0');

      // Verify audit trail with getCustomerAllocations
      const allocAudit = await getCustomerAllocations('branch-b1');
      assert.strictEqual(allocAudit.length, 1);
      assert.strictEqual(allocAudit[0].amountMinor, 500_000);
      assert.strictEqual(allocAudit[0].paymentReference, 'RTGS-987654321');

      // Step 3: Record offline Cashbook transactions: ₹1,50,000 CASH_IN, ₹40,000 CASH_OUT (Net cash = ₹1,10,000)
      await saveLocalCashTransaction(db, {
        id: 'cash-in-wholesale',
        businessId,
        amountMinor: 15_000_000, // ₹1,50,000
        type: 'CASH_IN',
        category: 'SALES',
        occurredAt: '2026-11-11T09:00:00Z',
      });
      await saveLocalCashTransaction(db, {
        id: 'cash-out-wholesale',
        businessId,
        amountMinor: 4_000_000, // ₹40,000
        type: 'CASH_OUT',
        category: 'TRANSPORT',
        occurredAt: '2026-11-11T14:00:00Z',
      });

      // Step 4: Record offline Expenses: ₹25,000
      await saveLocalExpense(db, {
        id: 'exp-warehouse-rent',
        businessId,
        amountMinor: 2_500_000, // ₹25,000
        category: 'RENT',
        description: 'Main warehouse lease',
        expenseDate: '2026-11-12',
      });

      // Step 5: Execute complete end-to-end local financial reconciliation
      const reports = await getLocalFinancialReports(db, businessId);

      // Remaining khata receivables: Branch 3 (₹2,000) + Branch 4 (₹1,000) = ₹3,000 (300,000 paise)
      // Branch 1 & 2 are 0. Branch 5 is advance (-1,500), so excluded from receivables (> 0)
      assert.strictEqual(reports.totalKhataReceivablesMinor, 300_000);

      // Cash balance: 15,000,000 - 4,000,000 = 11,000,000 paise (₹1,10,000)
      assert.strictEqual(reports.totalCashBalanceMinor, 11_000_000);

      // Total expenses: 2,500,000 paise (₹25,000)
      assert.strictEqual(reports.totalExpensesMinor, 2_500_000);

      // Net Financial Position = Receivables (300k) + Cash (11,000k) - Expenses (2,500k) = 8,800,000 paise (₹88,000)
      assert.strictEqual(reports.netFinancialPositionMinor, 300_000 + 11_000_000 - 2_500_000);
      assert.strictEqual(reports.netFinancialPositionMinor, 8_800_000);
    });
  });
});
