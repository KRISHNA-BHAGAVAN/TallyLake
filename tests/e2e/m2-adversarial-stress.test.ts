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
  getLocalCustomerById,
  getLocalCustomers,
  saveLocalLedgerEntry,
  getLocalLedger,
  convertCustomerHierarchy,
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
import type { Customer, LedgerEntry } from '../../packages/contracts/src';

describe('Adversarial Challenge M2: Offline Bookkeeping, Reports & Invariants', () => {
  const businessIdA = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
  const businessIdB = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';
  const businessIdC = 'cccccccc-3333-4333-8333-cccccccccccc';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  describe('1. Cashbook Stress Test & Multi-Tenancy Isolation', () => {
    it('handles 500 interleaved CASH_IN and CASH_OUT entries, verifies running balance & multi-tenant isolation', async () => {
      const db = await getLocalDb();

      const categories = [
        'SALES',
        'SERVICES',
        'REFUND',
        'PETTY_CASH',
        'OFFICE_SUPPLIES',
        'TRANSPORT',
        'MAINTENANCE',
        'GENERAL',
      ];
      const types: ('CASH_IN' | 'CASH_OUT' | 'IN' | 'OUT')[] = ['CASH_IN', 'CASH_OUT', 'IN', 'OUT'];

      // Pseudorandom generator with fixed seed for deterministic reproducibility
      let seed = 42;
      function nextRandom() {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      }

      // 1. Generate 500 interleaved transactions for Business A
      const entriesA: LocalCashTransaction[] = [];
      let expectedInA = 0;
      let expectedOutA = 0;

      // Base time: 2026-11-01T00:00:00.000Z
      const baseTimeMs = new Date('2026-11-01T00:00:00.000Z').getTime();

      for (let i = 0; i < 500; i++) {
        const typeChoice = types[i % 4];
        const isIncome = typeChoice === 'CASH_IN' || typeChoice === 'IN';
        // Random amount between 1 paisa (₹0.01) and 10,00,000 paise (₹10,000.00)
        const amountMinor = Math.floor(nextRandom() * 1000000) + 1;
        const category = categories[Math.floor(nextRandom() * categories.length)];

        // Scramble timestamps across 30 days out of chronological order
        const randomOffsetMs = Math.floor(nextRandom() * 30 * 24 * 60 * 60 * 1000);
        const occurredAt = new Date(baseTimeMs + randomOffsetMs).toISOString();

        const tx: LocalCashTransaction = {
          id: `tx-a-${String(i).padStart(4, '0')}`,
          businessId: businessIdA,
          amountMinor,
          type: typeChoice,
          category,
          contactName: `Customer/Vendor ${(i % 25) + 1}`,
          notes: `Stress test entry #${i + 1}`,
          occurredAt,
        };

        entriesA.push(tx);
        if (isIncome) {
          expectedInA += amountMinor;
        } else {
          expectedOutA += amountMinor;
        }
      }

      // 2. Generate 300 interleaved transactions for Business B (Tenant Isolation check)
      const entriesB: LocalCashTransaction[] = [];
      let expectedInB = 0;
      let expectedOutB = 0;

      for (let i = 0; i < 300; i++) {
        const typeChoice = types[(i + 1) % 4];
        const isIncome = typeChoice === 'CASH_IN' || typeChoice === 'IN';
        const amountMinor = Math.floor(nextRandom() * 500000) + 1;
        const category = categories[Math.floor(nextRandom() * categories.length)];
        const randomOffsetMs = Math.floor(nextRandom() * 30 * 24 * 60 * 60 * 1000);
        const occurredAt = new Date(baseTimeMs + randomOffsetMs).toISOString();

        const tx: LocalCashTransaction = {
          id: `tx-b-${String(i).padStart(4, '0')}`,
          businessId: businessIdB,
          amountMinor,
          type: typeChoice,
          category,
          contactName: `Vendor B ${(i % 15) + 1}`,
          notes: `Tenant B entry #${i + 1}`,
          occurredAt,
        };

        entriesB.push(tx);
        if (isIncome) {
          expectedInB += amountMinor;
        } else {
          expectedOutB += amountMinor;
        }
      }

      // 3. Insert all 800 interleaved entries into SQLite
      for (let i = 0; i < 500; i++) {
        await saveLocalCashTransaction(db, entriesA[i]);
        if (i < 300) {
          await saveLocalCashTransaction(db, entriesB[i]);
        }
      }

      // 4. Verify Business A Cashbook Summary matches mathematical ground truth
      const summaryA = await getLocalCashbookSummary(db, businessIdA);
      assert.equal(
        summaryA.totalInMinor,
        expectedInA,
        'Business A total cash in must match sum of all IN/CASH_IN'
      );
      assert.equal(
        summaryA.totalOutMinor,
        expectedOutA,
        'Business A total cash out must match sum of all OUT/CASH_OUT'
      );
      assert.equal(
        summaryA.netCashBalanceMinor,
        expectedInA - expectedOutA,
        'Business A net cash balance must equal In minus Out'
      );

      // 5. Verify Business B Cashbook Summary is strictly isolated
      const summaryB = await getLocalCashbookSummary(db, businessIdB);
      assert.equal(
        summaryB.totalInMinor,
        expectedInB,
        'Business B total cash in isolated from Business A'
      );
      assert.equal(
        summaryB.totalOutMinor,
        expectedOutB,
        'Business B total cash out isolated from Business A'
      );
      assert.equal(
        summaryB.netCashBalanceMinor,
        expectedInB - expectedOutB,
        'Business B net balance isolated from Business A'
      );

      // 6. Query all transactions for Business A and verify sorting & running balance
      const fetchedA = await getLocalCashTransactions(db, businessIdA);
      assert.equal(fetchedA.length, 500, 'Must retrieve exactly 500 entries for Business A');

      // Verify zero leak from Business B into Business A
      for (const tx of fetchedA) {
        assert.equal(
          tx.businessId,
          businessIdA,
          'Every retrieved transaction must belong strictly to Business A'
        );
      }

      // Verify chronological ordering (occurred_at ASC)
      for (let i = 1; i < fetchedA.length; i++) {
        const prev = new Date(fetchedA[i - 1].occurredAt).getTime();
        const curr = new Date(fetchedA[i].occurredAt).getTime();
        assert.ok(
          prev <= curr,
          `Transactions must be ordered chronologically: ${fetchedA[i - 1].occurredAt} <= ${fetchedA[i].occurredAt}`
        );
      }

      // 7. Verify incremental running cash balance computation over chronologically ordered transactions
      let runningCashMinor = 0;
      for (const tx of fetchedA) {
        if (tx.type === 'IN' || tx.type === 'CASH_IN') {
          runningCashMinor += tx.amountMinor;
        } else {
          runningCashMinor -= tx.amountMinor;
        }
      }
      assert.equal(
        runningCashMinor,
        summaryA.netCashBalanceMinor,
        'Final running balance over ordered transactions must exactly match summary net balance'
      );

      // 8. Upsert test: update 20 existing entries with new amounts and verify no duplicate records created
      let adjustedInDelta = 0;
      for (let i = 0; i < 20; i++) {
        const original = entriesA[i];
        const newAmount = original.amountMinor + 10000; // add ₹100
        await saveLocalCashTransaction(db, {
          ...original,
          amountMinor: newAmount,
          notes: `Updated note #${i + 1}`,
        });
        if (original.type === 'IN' || original.type === 'CASH_IN') {
          adjustedInDelta += 10000;
        } else {
          adjustedInDelta -= 10000;
        }
      }

      const updatedFetchedA = await getLocalCashTransactions(db, businessIdA);
      assert.equal(updatedFetchedA.length, 500, 'Upserting must NOT duplicate existing rows');

      const updatedSummaryA = await getLocalCashbookSummary(db, businessIdA);
      assert.equal(
        updatedSummaryA.netCashBalanceMinor,
        summaryA.netCashBalanceMinor + adjustedInDelta,
        'Upserted transactions must accurately reflect updated balance in summary'
      );
    });

    it('rejects invalid amounts and invalid transaction types', async () => {
      const db = await getLocalDb();

      // Zero amount
      await assert.rejects(
        async () => {
          await saveLocalCashTransaction(db, {
            id: 'invalid-zero-amt',
            businessId: businessIdA,
            amountMinor: 0,
            type: 'CASH_IN',
            occurredAt: new Date().toISOString(),
          });
        },
        /greater than zero/i,
        'Should reject zero amount'
      );

      // Negative amount
      await assert.rejects(
        async () => {
          await saveLocalCashTransaction(db, {
            id: 'invalid-neg-amt',
            businessId: businessIdA,
            amountMinor: -5000,
            type: 'CASH_OUT',
            occurredAt: new Date().toISOString(),
          });
        },
        /greater than zero/i,
        'Should reject negative amount'
      );

      // Invalid type violating table CHECK constraint
      await assert.rejects(
        async () => {
          await saveLocalCashTransaction(db, {
            id: 'invalid-type',
            businessId: businessIdA,
            amountMinor: 1000,
            type: 'TRANSFER' as any,
            occurredAt: new Date().toISOString(),
          });
        },
        /CHECK constraint failed/i,
        'SQLite CHECK constraint must reject non-supported cash transaction type'
      );
    });
  });

  describe('2. Expense Categorization, Date-Range Filtering & Aggregation', () => {
    it('inserts expenses across 8 categories, tests date-range filtering, and tests category aggregation', async () => {
      const db = await getLocalDb();

      const expenseCategories = [
        'RENT',
        'SALARIES',
        'TEA_SNACKS',
        'ELECTRICITY',
        'TRANSPORT',
        'PACKAGING',
        'MAINTENANCE',
        'MISCELLANEOUS',
      ];

      // Generate 160 expenses for Business A: 20 per category across Oct, Nov, Dec 2026
      const expectedCategoryTotalsA: Record<string, number> = {};
      for (const cat of expenseCategories) {
        expectedCategoryTotalsA[cat] = 0;
      }

      let grandTotalExpenseA = 0;
      let octTotalExpenseA = 0;
      let novTotalExpenseA = 0;
      let decTotalExpenseA = 0;
      let salariesNovTotalA = 0;

      let expIndex = 0;
      for (const cat of expenseCategories) {
        for (let j = 0; j < 20; j++) {
          expIndex++;
          // Month alternation: j % 3 === 0 -> Oct (2026-10-10), j % 3 === 1 -> Nov (2026-11-15), j % 3 === 2 -> Dec (2026-12-20)
          let dateStr: string;
          const monthIndex = j % 3;
          if (monthIndex === 0) {
            dateStr = `2026-10-${String((j % 28) + 1).padStart(2, '0')}`;
          } else if (monthIndex === 1) {
            dateStr = `2026-11-${String((j % 28) + 1).padStart(2, '0')}`;
          } else {
            dateStr = `2026-12-${String((j % 28) + 1).padStart(2, '0')}`;
          }

          const amountMinor = expIndex * 250 + 1000; // e.g. ₹12.50 to ₹410.00
          expectedCategoryTotalsA[cat] += amountMinor;
          grandTotalExpenseA += amountMinor;

          if (monthIndex === 0) octTotalExpenseA += amountMinor;
          if (monthIndex === 1) {
            novTotalExpenseA += amountMinor;
            if (cat === 'SALARIES') salariesNovTotalA += amountMinor;
          }
          if (monthIndex === 2) decTotalExpenseA += amountMinor;

          await saveLocalExpense(db, {
            id: `exp-a-${expIndex}`,
            businessId: businessIdA,
            amountMinor,
            category: cat,
            description: `Expense ${cat} #${j + 1}`,
            paymentMethod: j % 2 === 0 ? 'CASH' : 'UPI',
            expenseDate: dateStr,
          });
        }
      }

      // Also insert 30 expenses for Business B to check multi-tenant isolation
      for (let k = 1; k <= 30; k++) {
        await saveLocalExpense(db, {
          id: `exp-b-${k}`,
          businessId: businessIdB,
          amountMinor: 50000, // ₹500
          category: 'RENT',
          expenseDate: '2026-11-05',
        });
      }

      // 1. Verify unfiltered category aggregation for Business A
      const summaryA = await getLocalExpenseSummary(db, businessIdA);
      assert.equal(
        summaryA.totalExpenseMinor,
        grandTotalExpenseA,
        'Total expense must equal sum of all inserted expenses'
      );
      for (const cat of expenseCategories) {
        assert.equal(
          summaryA.categoryTotals[cat],
          expectedCategoryTotalsA[cat],
          `Category total for ${cat} must match sum of expenses in that category`
        );
      }

      // 2. Verify date-range filtering for November 2026
      const novExpenses = await getLocalExpenses(db, businessIdA, {
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      });
      for (const exp of novExpenses) {
        assert.ok(
          exp.expenseDate >= '2026-11-01' && exp.expenseDate <= '2026-11-30',
          'Date must be within November'
        );
      }

      const novSummary = await getLocalExpenseSummary(db, businessIdA, {
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      });
      assert.equal(
        novSummary.totalExpenseMinor,
        novTotalExpenseA,
        'November summary total must match calculated sum'
      );

      // 3. Verify category filtering: SALARIES only
      const salaryExpenses = await getLocalExpenses(db, businessIdA, {
        category: 'SALARIES',
      });
      assert.equal(salaryExpenses.length, 20, 'Must retrieve 20 salary expenses');
      for (const exp of salaryExpenses) {
        assert.equal(exp.category, 'SALARIES', 'Category must be strictly SALARIES');
      }

      // 4. Verify combined category + date-range filtering
      const salaryNovExpenses = await getLocalExpenses(db, businessIdA, {
        category: 'SALARIES',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      });
      let calculatedSalaryNovTotal = 0;
      for (const exp of salaryNovExpenses) {
        assert.equal(exp.category, 'SALARIES');
        assert.ok(exp.expenseDate >= '2026-11-01' && exp.expenseDate <= '2026-11-30');
        calculatedSalaryNovTotal += exp.amountMinor;
      }
      assert.equal(calculatedSalaryNovTotal, salariesNovTotalA, 'Combined filter sum matches');

      // 5. Verify multi-tenant isolation: Business B expenses (30 * 50000 = 1500000) not leaking into Business A
      const summaryB = await getLocalExpenseSummary(db, businessIdB);
      assert.equal(summaryB.totalExpenseMinor, 30 * 50000, 'Business B total expense isolated');
      assert.equal(summaryB.categoryTotals['RENT'], 30 * 50000, 'Business B rent total isolated');
      assert.equal(
        summaryA.categoryTotals['RENT'],
        expectedCategoryTotalsA['RENT'],
        'Business A rent total untouched by Business B'
      );

      // 6. Test empty date range boundary returns empty list & 0 total
      const emptyExpenses = await getLocalExpenses(db, businessIdA, {
        startDate: '2029-01-01',
        endDate: '2029-01-02',
      });
      assert.equal(emptyExpenses.length, 0, 'No expenses in future date range');
      const emptySummary = await getLocalExpenseSummary(db, businessIdA, {
        startDate: '2029-01-01',
        endDate: '2029-01-02',
      });
      assert.equal(emptySummary.totalExpenseMinor, 0, 'Summary total is 0 for empty date range');
    });

    it('rejects zero and negative expense amounts', async () => {
      const db = await getLocalDb();

      await assert.rejects(async () => {
        await saveLocalExpense(db, {
          id: 'exp-zero',
          businessId: businessIdA,
          amountMinor: 0,
          category: 'RENT',
          expenseDate: '2026-11-01',
        });
      }, /greater than zero/i);

      await assert.rejects(async () => {
        await saveLocalExpense(db, {
          id: 'exp-neg',
          businessId: businessIdA,
          amountMinor: -1000,
          category: 'RENT',
          expenseDate: '2026-11-01',
        });
      }, /greater than zero/i);
    });
  });

  describe('3. Financial Report Reconciliation Invariant', () => {
    it('verifies getLocalFinancialReports satisfies: Net Position = Total Khata Receivables + Net Cash in Hand - Total Operating Expenses', async () => {
      const db = await getLocalDb();

      // Customer 1: Net Receivable (Opening: YOU_GAVE ₹5,000; YOU_GAVE ₹10,000; YOU_GOT ₹3,000) -> Net: +₹12,000 (1,200,000 paise)
      const c1: Customer = {
        id: 'c1111111-1111-4111-8111-111111111111',
        businessId: businessIdA,
        name: 'Ramesh Groceries',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      };
      await saveLocalCustomer(db, c1, 500000, 'YOU_GAVE');
      await saveLocalLedgerEntry(db, {
        id: 'l1-gave',
        businessId: businessIdA,
        customerId: c1.id,
        entryType: 'YOU_GAVE',
        amountMinor: 1000000,
        currency: 'INR',
        occurredAt: '2026-11-02T10:00:00.000Z',
        status: 'POSTED',
        createdAt: '2026-11-02T10:00:00.000Z',
        updatedAt: '2026-11-02T10:00:00.000Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'l1-got',
        businessId: businessIdA,
        customerId: c1.id,
        entryType: 'YOU_GOT',
        amountMinor: 300000,
        currency: 'INR',
        occurredAt: '2026-11-03T10:00:00.000Z',
        status: 'POSTED',
        createdAt: '2026-11-03T10:00:00.000Z',
        updatedAt: '2026-11-03T10:00:00.000Z',
      });

      // Customer 2: Net Receivable (Opening: YOU_GOT ₹2,000 advance; YOU_GAVE ₹8,000; YOU_GOT ₹1,000) -> Net: +₹5,000 (500,000 paise)
      const c2: Customer = {
        id: 'c2222222-2222-4222-8222-222222222222',
        businessId: businessIdA,
        name: 'Suresh Hardware',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      };
      await saveLocalCustomer(db, c2, 200000, 'YOU_GOT');
      await saveLocalLedgerEntry(db, {
        id: 'l2-gave',
        businessId: businessIdA,
        customerId: c2.id,
        entryType: 'YOU_GAVE',
        amountMinor: 800000,
        currency: 'INR',
        occurredAt: '2026-11-02T10:00:00.000Z',
        status: 'POSTED',
        createdAt: '2026-11-02T10:00:00.000Z',
        updatedAt: '2026-11-02T10:00:00.000Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'l2-got',
        businessId: businessIdA,
        customerId: c2.id,
        entryType: 'YOU_GOT',
        amountMinor: 100000,
        currency: 'INR',
        occurredAt: '2026-11-03T10:00:00.000Z',
        status: 'POSTED',
        createdAt: '2026-11-03T10:00:00.000Z',
        updatedAt: '2026-11-03T10:00:00.000Z',
      });

      // Customer 3: Net Advance / Overpaid (Opening YOU_GOT ₹15,000; YOU_GAVE ₹5,000) -> Net: -₹10,000
      // Advance is NOT receivable, so must NOT be included in totalKhataReceivablesMinor!
      const c3: Customer = {
        id: 'c3333333-3333-4333-8333-333333333333',
        businessId: businessIdA,
        name: 'Anita Textiles',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      };
      await saveLocalCustomer(db, c3, 1500000, 'YOU_GOT');
      await saveLocalLedgerEntry(db, {
        id: 'l3-gave',
        businessId: businessIdA,
        customerId: c3.id,
        entryType: 'YOU_GAVE',
        amountMinor: 500000,
        currency: 'INR',
        occurredAt: '2026-11-02T10:00:00.000Z',
        status: 'POSTED',
        createdAt: '2026-11-02T10:00:00.000Z',
        updatedAt: '2026-11-02T10:00:00.000Z',
      });

      // Customer 4: Settled (YOU_GAVE ₹4,000; YOU_GOT ₹4,000) -> Net: 0
      const c4: Customer = {
        id: 'c4444444-4444-4444-8444-444444444444',
        businessId: businessIdA,
        name: 'Vikas Dairy',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      };
      await saveLocalCustomer(db, c4);
      await saveLocalLedgerEntry(db, {
        id: 'l4-gave',
        businessId: businessIdA,
        customerId: c4.id,
        entryType: 'YOU_GAVE',
        amountMinor: 400000,
        currency: 'INR',
        occurredAt: '2026-11-02T10:00:00.000Z',
        status: 'POSTED',
        createdAt: '2026-11-02T10:00:00.000Z',
        updatedAt: '2026-11-02T10:00:00.000Z',
      });
      await saveLocalLedgerEntry(db, {
        id: 'l4-got',
        businessId: businessIdA,
        customerId: c4.id,
        entryType: 'YOU_GOT',
        amountMinor: 400000,
        currency: 'INR',
        occurredAt: '2026-11-03T10:00:00.000Z',
        status: 'POSTED',
        createdAt: '2026-11-03T10:00:00.000Z',
        updatedAt: '2026-11-03T10:00:00.000Z',
      });

      // Customer 5: Archived customer with outstanding debt (MUST BE EXCLUDED)
      const c5: Customer = {
        id: 'c5555555-5555-4555-8555-555555555555',
        businessId: businessIdA,
        name: 'Old Archived Customer',
        parentCustomerId: null,
        isArchived: true,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      };
      await saveLocalCustomer(db, c5, 999900, 'YOU_GAVE');

      // Total active khata receivables: C1 (1,200,000) + C2 (500,000) = 1,700,000 paise (₹17,000.00)
      const expectedReceivablesMinor = 1700000;

      // Seed Cashbook: Net Cash in Hand
      // CASH_IN ₹50,000 (5,000,000) and CASH_OUT ₹22,000 (2,200,000) -> Net Cash: ₹28,000 (2,800,000)
      await saveLocalCashTransaction(db, {
        id: 'cash-in-1',
        businessId: businessIdA,
        amountMinor: 5000000,
        type: 'CASH_IN',
        category: 'SALES',
        occurredAt: '2026-11-05T09:00:00.000Z',
      });
      await saveLocalCashTransaction(db, {
        id: 'cash-out-1',
        businessId: businessIdA,
        amountMinor: 2200000,
        type: 'CASH_OUT',
        category: 'STOCK_PURCHASE',
        occurredAt: '2026-11-06T14:00:00.000Z',
      });
      const expectedCashBalanceMinor = 2800000;

      // Seed Expenses:
      // Rent ₹10,000 (1,000,000) + Utilities ₹4,500 (450,000) -> Total: ₹14,500 (1,450,000)
      await saveLocalExpense(db, {
        id: 'exp-1',
        businessId: businessIdA,
        amountMinor: 1000000,
        category: 'RENT',
        expenseDate: '2026-11-01',
      });
      await saveLocalExpense(db, {
        id: 'exp-2',
        businessId: businessIdA,
        amountMinor: 450000,
        category: 'UTILITIES',
        expenseDate: '2026-11-07',
      });
      const expectedExpensesMinor = 1450000;

      // Net Financial Position = Receivables (1,700,000) + Cash (2,800,000) - Expenses (1,450,000)
      // = 3,050,000 paise (₹30,500.00)
      const expectedNetPositionMinor =
        expectedReceivablesMinor + expectedCashBalanceMinor - expectedExpensesMinor;

      // Execute getLocalFinancialReports
      const reports = await getLocalFinancialReports(db, businessIdA);

      assert.equal(
        reports.totalKhataReceivablesMinor,
        expectedReceivablesMinor,
        'Khata receivables must sum positive balances of unarchived customers only'
      );
      assert.equal(
        reports.totalCashBalanceMinor,
        expectedCashBalanceMinor,
        'Cash balance must match cashbook net in hand'
      );
      assert.equal(
        reports.totalExpensesMinor,
        expectedExpensesMinor,
        'Total expenses must match sum of all recorded expenses'
      );
      assert.equal(
        reports.netFinancialPositionMinor,
        expectedNetPositionMinor,
        'Net position must satisfy: Net Position = Total Khata Receivables + Net Cash in Hand - Total Operating Expenses'
      );
      assert.equal(
        reports.netFinancialPositionMinor,
        reports.totalKhataReceivablesMinor +
          reports.totalCashBalanceMinor -
          reports.totalExpensesMinor,
        'Mathematical reconciliation formula must hold to the exact single paisa'
      );
    });
  });

  describe('4. Conversion Ledger Invariant & Immutability Under Hierarchy Transitions', () => {
    it('asserts 100% of historical ledger entries remain strictly immutable through: independent -> sub-customer -> re-parent -> restore to independent', async () => {
      const db = await getLocalDb();

      // Parent Customer P1
      const parent1: Customer = {
        id: 'p1111111-1111-4111-8111-111111111111',
        businessId: businessIdA,
        name: 'Alpha Holding Co.',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      };
      await saveLocalCustomer(db, parent1);

      // Parent Customer P2
      const parent2: Customer = {
        id: 'p2222222-2222-4222-8222-222222222222',
        businessId: businessIdA,
        name: 'Beta Global Industries',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      };
      await saveLocalCustomer(db, parent2);

      // Independent Customer to be converted
      const candidate: Customer = {
        id: 'c9999999-9999-4999-8999-999999999999',
        businessId: businessIdA,
        name: 'Independent Store #42',
        phone: '+919988776655',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T09:00:00.000Z',
        updatedAt: '2026-11-01T09:00:00.000Z',
      };
      await saveLocalCustomer(db, candidate, 100000, 'YOU_GAVE'); // ₹1,000 opening debit

      // Insert 20 complex historical ledger entries for Candidate:
      // Includes YOU_GAVE, YOU_GOT, custom descriptions, attachments, references, and REVERSED items
      for (let i = 1; i <= 20; i++) {
        const isGave = i % 2 === 1;
        const isReversed = i === 7 || i === 14;

        await saveLocalLedgerEntry(db, {
          id: `entry-hist-${String(i).padStart(3, '0')}`,
          businessId: businessIdA,
          customerId: candidate.id,
          entryType: isGave ? 'YOU_GAVE' : 'YOU_GOT',
          amountMinor: i * 50000, // ₹500 to ₹10,000
          currency: 'INR',
          occurredAt: `2026-11-${String((i % 25) + 1).padStart(2, '0')}T10:${String(i).padStart(2, '0')}:00.000Z`,
          dueDate: isGave ? `2026-12-${String((i % 25) + 1).padStart(2, '0')}` : null,
          description: `Historical transaction #${i} with specific metadata`,
          paymentMethod: isGave ? null : i % 4 === 0 ? 'UPI' : 'CASH',
          reference: `REF-HIST-${i}`,
          attachmentUri: i % 5 === 0 ? `file:///data/receipts/rec-${i}.jpg` : null,
          status: isReversed ? 'REVERSED' : 'POSTED',
          reversalOfId: null,
          reversalReason: isReversed ? `Disputed ledger transaction #${i}` : null,
          createdAt: `2026-11-02T00:${String(i).padStart(2, '0')}:00.000Z`,
          updatedAt: `2026-11-02T00:${String(i).padStart(2, '0')}:00.000Z`,
        });
      }

      // Capture Snapshot 0: exact ground truth of Candidate's ledger
      // Total entries: 1 OPENING_BALANCE + 20 transactions = 21 entries
      const baselineEntries = await getLocalLedger(db, candidate.id);
      assert.equal(baselineEntries.length, 21, 'Candidate must have exactly 21 historical entries');
      const baselineJson = JSON.stringify(baselineEntries);

      // --- TRANSITION 1: Convert Independent Customer -> Sub-customer of Parent 1 ---
      const conv1Result = await convertCustomerHierarchy(db, {
        customerId: candidate.id,
        newParentCustomerId: parent1.id,
      });
      assert.equal(conv1Result.success, true);
      assert.equal(conv1Result.preservedLedgerCount, 21);

      // Verify customer record updated
      const custAfterConv1 = await getLocalCustomerById(candidate.id);
      assert.equal(custAfterConv1?.parentCustomerId, parent1.id);

      // INVARIANT ASSERTION 1: 100% of historical ledger entries identical
      const entriesAfterConv1 = await getLocalLedger(db, candidate.id);
      assert.equal(
        JSON.stringify(entriesAfterConv1),
        baselineJson,
        'Historical ledger entries must remain 100% byte-for-byte identical after conversion to sub-customer'
      );

      // Verify Parent 1 has NOT stolen or duplicated candidate's ledger entries
      const parent1Entries = await getLocalLedger(db, parent1.id);
      assert.equal(parent1Entries.length, 0, 'Parent 1 ledger must NOT absorb child entries');

      // --- TRANSITION 2: Re-parent Candidate from Parent 1 -> Parent 2 ---
      const conv2Result = await convertCustomerHierarchy(db, {
        customerId: candidate.id,
        newParentCustomerId: parent2.id,
      });
      assert.equal(conv2Result.success, true);
      assert.equal(conv2Result.preservedLedgerCount, 21);

      const custAfterConv2 = await getLocalCustomerById(candidate.id);
      assert.equal(custAfterConv2?.parentCustomerId, parent2.id);

      // INVARIANT ASSERTION 2: 100% of historical ledger entries identical
      const entriesAfterConv2 = await getLocalLedger(db, candidate.id);
      assert.equal(
        JSON.stringify(entriesAfterConv2),
        baselineJson,
        'Historical ledger entries must remain 100% byte-for-byte identical after re-parenting'
      );

      // Verify Parent 2 ledger remains clean
      const parent2Entries = await getLocalLedger(db, parent2.id);
      assert.equal(parent2Entries.length, 0, 'Parent 2 ledger must NOT absorb child entries');

      // --- TRANSITION 3: Restore Candidate to Independent (parentCustomerId = null) ---
      const conv3Result = await convertCustomerHierarchy(db, {
        customerId: candidate.id,
        newParentCustomerId: null,
      });
      assert.equal(conv3Result.success, true);
      assert.equal(conv3Result.preservedLedgerCount, 21);

      const custAfterConv3 = await getLocalCustomerById(candidate.id);
      assert.equal(custAfterConv3?.parentCustomerId, null);

      // INVARIANT ASSERTION 3: 100% of historical ledger entries identical
      const entriesAfterConv3 = await getLocalLedger(db, candidate.id);
      assert.equal(
        JSON.stringify(entriesAfterConv3),
        baselineJson,
        'Historical ledger entries must remain 100% byte-for-byte identical after restoring to independent'
      );

      // --- TRANSITION 4: Outbox verification ---
      // Check that mutations were enqueued in sync_outbox
      const pendingOutbox = await getPendingOutbox(100);
      const hierarchyUpdates = pendingOutbox.filter(
        (m) =>
          m.entity_type === 'CUSTOMER' && m.operation === 'UPDATE' && m.entity_id === candidate.id
      );
      assert.ok(
        hierarchyUpdates.length >= 3,
        'Must enqueue sync outbox mutation for each hierarchy transition'
      );

      // --- TRANSITION 5: Adversarial Rejection Tests ---
      // 5a. Attempt to make Parent 1 a child of Candidate when Candidate has sub-customers (if candidate becomes parent)
      // First make candidate a parent of child X
      const childX: Customer = {
        id: 'cx-child-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
        businessId: businessIdA,
        name: 'Branch X of Candidate',
        parentCustomerId: candidate.id,
        isArchived: false,
        createdAt: '2026-11-01T09:00:00.000Z',
        updatedAt: '2026-11-01T09:00:00.000Z',
      };
      await saveLocalCustomer(db, childX);

      // Now candidate has a sub-customer (childX). Attempting to convert candidate to a sub-customer of parent1 MUST fail.
      await assert.rejects(
        async () => {
          await convertCustomerHierarchy(db, {
            customerId: candidate.id,
            newParentCustomerId: parent1.id,
          });
        },
        /Cannot convert customer that already has sub-customers/i,
        'Must reject converting a customer who has existing sub-customers'
      );

      // 5b. Attempt cross-tenant conversion: Candidate (Business A) to Parent in Business B
      const parentInBizB: Customer = {
        id: 'pb-bizb-yyyy-yyyy-yyyy-yyyyyyyyyyyy',
        businessId: businessIdB,
        name: 'Tenant B Parent',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      };
      await saveLocalCustomer(db, parentInBizB);

      await assert.rejects(
        async () => {
          await convertCustomerHierarchy(db, {
            customerId: candidate.id,
            newParentCustomerId: parentInBizB.id,
          });
        },
        /must belong to the same business/i,
        'Must reject cross-tenant hierarchy assignment'
      );

      // Verify candidate's 21 entries still 100% intact after rejected attempts
      const entriesFinal = await getLocalLedger(db, candidate.id);
      assert.equal(
        JSON.stringify(entriesFinal),
        baselineJson,
        'Historical entries remain 100% identical even after failed/rejected conversions'
      );
    });
  });
});
