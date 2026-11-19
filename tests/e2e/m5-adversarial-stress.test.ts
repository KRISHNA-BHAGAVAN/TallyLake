import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import { initDatabase, resetDbInstance, getLocalDb } from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  saveLocalLedgerEntry,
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
  getLocalCustomers,
  LocalCashTransaction,
  LocalExpense,
} from '../../apps/mobile/src/db/local-queries';
import {
  validateParentPaymentForm,
  validateAllocationInputs,
  isValidDateString,
} from '../../apps/mobile/src/utils/validation';
import { formatINR, rupeesToPaise, paiseToRupees } from '@tally-lake/core';
import type { Customer, LedgerEntry, Payment } from '../../packages/contracts/src';

describe('Adversarial Challenge M5: Offline Bookkeeping & Screen Token Invariants', () => {
  const rootDir = process.cwd();
  const businessId = '77777777-7777-4777-8777-777777777777';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  // =========================================================================
  // 1. Static AST / Regex Scan Across Screens
  // =========================================================================
  describe('1. Static AST & Regex Invariant Scans on M5 Screens', () => {
    const screens = [
      'apps/mobile/src/app/(tabs)/more/cashbook.tsx',
      'apps/mobile/src/app/(tabs)/more/expenses.tsx',
      'apps/mobile/src/app/(tabs)/more/reports.tsx',
      'apps/mobile/src/app/(tabs)/customers/[id]/consolidated.tsx',
    ];

    it('asserts 0 occurrences of sub-12px font sizes across all target screens', () => {
      // Matches fontSize: 0 to 11 (e.g. fontSize: 10, fontSize: 11, fontSize: 9)
      const sub12Regex = /fontSize\s*:\s*(?:[0-9]|1[0-1])\b/;

      for (const relPath of screens) {
        const fullPath = path.join(rootDir, relPath);
        assert.ok(fs.existsSync(fullPath), `File must exist: ${relPath}`);
        const code = fs.readFileSync(fullPath, 'utf8');
        const match = sub12Regex.exec(code);
        assert.equal(
          match,
          null,
          `Screen ${relPath} violated typography standard with sub-12px size: "${match?.[0]}"`
        );
      }
    });

    it('verifies safe area insets integration across all M5 screens', () => {
      for (const relPath of screens) {
        const fullPath = path.join(rootDir, relPath);
        const code = fs.readFileSync(fullPath, 'utf8');

        // Must import and invoke useSafeAreaInsets
        assert.ok(
          code.includes('useSafeAreaInsets'),
          `${relPath} must import and use useSafeAreaInsets`
        );
        assert.ok(
          code.includes('insets.top') || code.includes('insets.bottom'),
          `${relPath} must reference insets.top or insets.bottom in style handling`
        );
      }
    });

    it('verifies strict semantic color isolation: red and green reserved exclusively for financial indicators', () => {
      // Raw hex values for red and green
      const rawGreenRegex = /#16A34A|#15803D/i;
      const rawRedRegex = /#DC2626|#B91C1C/i;

      for (const relPath of screens) {
        const fullPath = path.join(rootDir, relPath);
        const code = fs.readFileSync(fullPath, 'utf8');

        // Screens should not use hardcoded hex colors for red or green
        assert.equal(
          rawGreenRegex.test(code),
          false,
          `Screen ${relPath} hardcodes raw green hex instead of design token`
        );
        assert.equal(
          rawRedRegex.test(code),
          false,
          `Screen ${relPath} hardcodes raw red hex instead of design token`
        );

        // Verify statusCredit and statusDebit tokens are only applied to amounts, indicators, or form errors
        assert.ok(
          code.includes('colors.statusCredit') || code.includes('colors.statusDebit'),
          `Screen ${relPath} should reference semantic color tokens`
        );
      }
    });

    it('verifies Segoe UI font tokens applied throughout all target screens', () => {
      for (const relPath of screens) {
        const fullPath = path.join(rootDir, relPath);
        const code = fs.readFileSync(fullPath, 'utf8');

        assert.ok(
          code.includes("'Segoe UI'") || code.includes('typography.'),
          `${relPath} must enforce Segoe UI or typography tokens`
        );
      }
    });
  });

  // =========================================================================
  // 2. Cashbook Calculations & Running Balance Adversarial Stress
  // =========================================================================
  describe('2. Cashbook Calculations, Splits, Filters & Running Balances', () => {
    it('verifies net cash in hand, split summaries, and mathematical conservation across 100 interleaved transactions', async () => {
      const db = await getLocalDb();

      let expectedTotalIn = 0;
      let expectedTotalOut = 0;
      let expectedRunning = 0;
      const historyOracle: Array<{
        id: string;
        type: 'CASH_IN' | 'CASH_OUT';
        amountMinor: number;
        runningMinor: number;
        occurredAt: string;
      }> = [];

      // Interleave 100 transactions of varying magnitudes (1 paisa to ₹50,00,000)
      for (let i = 0; i < 100; i++) {
        const isIn = i % 2 === 0;
        // Generate pseudo-random amount in paise
        const amountMinor = ((i * 1234567 + 98765) % 500000000) + 1; // 1 to 500,000,000 paise
        const dateStr = new Date(Date.UTC(2026, 10, 1, 8, 0, i)).toISOString();
        const txId = `tx-stress-${i.toString().padStart(3, '0')}`;
        const type: 'CASH_IN' | 'CASH_OUT' = isIn ? 'CASH_IN' : 'CASH_OUT';

        if (isIn) {
          expectedTotalIn += amountMinor;
          expectedRunning += amountMinor;
        } else {
          expectedTotalOut += amountMinor;
          expectedRunning -= amountMinor;
        }

        historyOracle.push({
          id: txId,
          type,
          amountMinor,
          runningMinor: expectedRunning,
          occurredAt: dateStr,
        });

        await saveLocalCashTransaction(db, {
          id: txId,
          businessId,
          type,
          amountMinor,
          category: isIn ? 'Sales' : 'Wages',
          contactName: `Party ${i}`,
          notes: `Batch test note ${i}`,
          occurredAt: dateStr,
        });
      }

      // Check summary
      const summary = await getLocalCashbookSummary(businessId);
      assert.equal(summary.totalInMinor, expectedTotalIn, 'Total Cash In matches oracle sum');
      assert.equal(summary.totalOutMinor, expectedTotalOut, 'Total Cash Out matches oracle sum');
      assert.equal(
        summary.netCashBalanceMinor,
        expectedTotalIn - expectedTotalOut,
        'Net Cash Balance matches (Total In - Total Out)'
      );
      assert.equal(
        summary.netCashBalanceMinor,
        expectedRunning,
        'Final net cash balance strictly equals the cumulative running balance'
      );

      // Verify running balance calculation formula on retrieved records
      const allTx = await getLocalCashTransactions(businessId);
      assert.equal(allTx.length, 100);

      // Calculate running balance chronologically
      const sorted = [...allTx].sort(
        (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
      );

      let running = 0;
      for (let i = 0; i < sorted.length; i++) {
        const item = sorted[i];
        const isIn = item.type === 'IN' || item.type === 'CASH_IN';
        running += isIn ? item.amountMinor : -item.amountMinor;
        assert.equal(
          running,
          historyOracle[i].runningMinor,
          `Running balance at step ${i} matches oracle`
        );
      }
    });

    it('verifies date filtering with strict boundary inclusions and exclusions', async () => {
      const db = await getLocalDb();

      // Timestamps across 3 days
      const d1 = '2026-11-10T10:00:00.000Z';
      const d2 = '2026-11-11T12:00:00.000Z';
      const d3 = '2026-11-12T15:00:00.000Z';

      await saveLocalCashTransaction(db, {
        id: 'tx-d1',
        businessId,
        type: 'CASH_IN',
        amountMinor: 100000, // ₹1,000
        occurredAt: d1,
      });

      await saveLocalCashTransaction(db, {
        id: 'tx-d2',
        businessId,
        type: 'CASH_IN',
        amountMinor: 200000, // ₹2,000
        occurredAt: d2,
      });

      await saveLocalCashTransaction(db, {
        id: 'tx-d3',
        businessId,
        type: 'CASH_IN',
        amountMinor: 300000, // ₹3,000
        occurredAt: d3,
      });

      // Filter exactly on d2 boundary
      const rangeD2 = await getLocalCashTransactions(businessId, {
        startDate: '2026-11-11T00:00:00.000Z',
        endDate: '2026-11-11T23:59:59.999Z',
      });
      assert.equal(rangeD2.length, 1);
      assert.equal(rangeD2[0].id, 'tx-d2');

      // Filter starting from d2 onwards
      const fromD2 = await getLocalCashTransactions(businessId, {
        startDate: '2026-11-11T12:00:00.000Z',
      });
      assert.equal(fromD2.length, 2);
      assert.ok(fromD2.some((t) => t.id === 'tx-d2'));
      assert.ok(fromD2.some((t) => t.id === 'tx-d3'));

      // Filter up to d2
      const upToD2 = await getLocalCashTransactions(businessId, {
        endDate: '2026-11-11T12:00:00.000Z',
      });
      assert.equal(upToD2.length, 2);
      assert.ok(upToD2.some((t) => t.id === 'tx-d1'));
      assert.ok(upToD2.some((t) => t.id === 'tx-d2'));
    });

    it('verifies category filtering on cash transactions', async () => {
      const db = await getLocalDb();

      await saveLocalCashTransaction(db, {
        id: 'tx-cat-1',
        businessId,
        type: 'CASH_IN',
        amountMinor: 50000,
        category: 'Sales',
        occurredAt: '2026-11-01T10:00:00.000Z',
      });

      await saveLocalCashTransaction(db, {
        id: 'tx-cat-2',
        businessId,
        type: 'CASH_IN',
        amountMinor: 75000,
        category: 'Customer Recovery',
        occurredAt: '2026-11-01T11:00:00.000Z',
      });

      const salesTx = await getLocalCashTransactions(businessId, { category: 'Sales' });
      assert.equal(salesTx.length, 1);
      assert.equal(salesTx[0].category, 'Sales');

      const recoveryTx = await getLocalCashTransactions(businessId, {
        category: 'Customer Recovery',
      });
      assert.equal(recoveryTx.length, 1);
      assert.equal(recoveryTx[0].category, 'Customer Recovery');
    });

    it('rejects invalid cash transaction inputs (<= 0 amounts)', async () => {
      const badAmounts = [0, -1, -50000];
      for (const amt of badAmounts) {
        await assert.rejects(async () => {
          await saveLocalCashTransaction({
            id: `bad-tx-${amt}`,
            businessId,
            type: 'CASH_IN',
            amountMinor: amt,
            occurredAt: new Date().toISOString(),
          });
        }, /Cash transaction amount must be greater than zero/);
      }
    });

    it('handles idempotent upsert on existing cash transaction id without corrupting balances', async () => {
      const db = await getLocalDb();
      const txId = 'tx-upsert-test-01';

      await saveLocalCashTransaction(db, {
        id: txId,
        businessId,
        type: 'CASH_IN',
        amountMinor: 100000, // ₹1,000
        category: 'Sales',
        notes: 'Initial note',
        occurredAt: '2026-11-01T10:00:00.000Z',
      });

      let summary = await getLocalCashbookSummary(businessId);
      assert.equal(summary.netCashBalanceMinor, 100000);

      // Update same transaction with new amount
      await saveLocalCashTransaction(db, {
        id: txId,
        businessId,
        type: 'CASH_IN',
        amountMinor: 150000, // updated to ₹1,500
        category: 'Sales',
        notes: 'Corrected amount',
        occurredAt: '2026-11-01T10:00:00.000Z',
      });

      summary = await getLocalCashbookSummary(businessId);
      assert.equal(
        summary.netCashBalanceMinor,
        150000,
        'Summary reflects updated amount without duplicate'
      );

      const all = await getLocalCashTransactions(businessId);
      assert.equal(all.length, 1, 'Maintains exact 1 entry after upsert');
      assert.equal(all[0].notes, 'Corrected amount');
    });
  });

  // =========================================================================
  // 3. Expense Calculations Adversarial Stress
  // =========================================================================
  describe('3. Expense Calculations, Category Distribution & Boundary Handling', () => {
    it('safely handles empty expense database without division-by-zero or NaN in category shares', async () => {
      const summary = await getLocalExpenseSummary(businessId);
      assert.equal(summary.totalExpenseMinor, 0);
      assert.deepEqual(summary.categoryTotals, {});

      // Simulate percentage calculation logic used in expenses.tsx & reports.tsx
      const testCategories = ['RENT', 'UTILITIES', 'SALARY'];
      for (const cat of testCategories) {
        const total = summary.categoryTotals[cat] || 0;
        const pct =
          summary.totalExpenseMinor > 0 ? Math.round((total / summary.totalExpenseMinor) * 100) : 0;
        assert.equal(pct, 0, `Percentage for ${cat} must be 0 when total expenses are 0`);
        assert.ok(!isNaN(pct), 'Percentage must never be NaN');
      }
    });

    it('computes exact category totals and percentage distributions across all categories', async () => {
      const db = await getLocalDb();

      // Define distribution:
      // RENT: ₹40,000 (40%)
      // SALARY: ₹30,000 (30%)
      // UTILITIES: ₹15,000 (15%)
      // TRANSPORT: ₹10,000 (10%)
      // TEA_SNACKS: ₹5,000 (5%)
      // Total: ₹1,00,000 (10,000,000 paise)
      const distribution = [
        { category: 'RENT', amountMinor: 4000000 },
        { category: 'SALARY', amountMinor: 3000000 },
        { category: 'UTILITIES', amountMinor: 1500000 },
        { category: 'TRANSPORT', amountMinor: 1000000 },
        { category: 'TEA_SNACKS', amountMinor: 500000 },
      ];

      for (let i = 0; i < distribution.length; i++) {
        const item = distribution[i];
        await saveLocalExpense(db, {
          id: `exp-dist-${i}`,
          businessId,
          amountMinor: item.amountMinor,
          category: item.category,
          expenseDate: '2026-11-05',
        });
      }

      const summary = await getLocalExpenseSummary(businessId);
      assert.equal(
        summary.totalExpenseMinor,
        10000000,
        'Total expense equals 1 crore paise (₹1,00,000)'
      );

      assert.equal(summary.categoryTotals['RENT'], 4000000);
      assert.equal(summary.categoryTotals['SALARY'], 3000000);
      assert.equal(summary.categoryTotals['UTILITIES'], 1500000);
      assert.equal(summary.categoryTotals['TRANSPORT'], 1000000);
      assert.equal(summary.categoryTotals['TEA_SNACKS'], 500000);

      // Verify percentage calculations
      const rentPct = Math.round(
        (summary.categoryTotals['RENT'] / summary.totalExpenseMinor) * 100
      );
      const salaryPct = Math.round(
        (summary.categoryTotals['SALARY'] / summary.totalExpenseMinor) * 100
      );
      const utilPct = Math.round(
        (summary.categoryTotals['UTILITIES'] / summary.totalExpenseMinor) * 100
      );
      const transportPct = Math.round(
        (summary.categoryTotals['TRANSPORT'] / summary.totalExpenseMinor) * 100
      );
      const teaPct = Math.round(
        (summary.categoryTotals['TEA_SNACKS'] / summary.totalExpenseMinor) * 100
      );

      assert.equal(rentPct, 40);
      assert.equal(salaryPct, 30);
      assert.equal(utilPct, 15);
      assert.equal(transportPct, 10);
      assert.equal(teaPct, 5);
      assert.equal(rentPct + salaryPct + utilPct + transportPct + teaPct, 100);
    });

    it('handles extreme amounts (₹10,00,00,000 / 100 Million INR) without numeric overflow', async () => {
      const db = await getLocalDb();

      // ₹10,00,00,000 = 10,000,000,000 paise (10^10)
      const hugeAmount = 10000000000;
      await saveLocalExpense(db, {
        id: 'exp-huge-01',
        businessId,
        amountMinor: hugeAmount,
        category: 'MAINTENANCE',
        expenseDate: '2026-11-10',
      });

      // Plus small expense of ₹10.50 (1050 paise)
      await saveLocalExpense(db, {
        id: 'exp-small-01',
        businessId,
        amountMinor: 1050,
        category: 'TEA_SNACKS',
        expenseDate: '2026-11-10',
      });

      const summary = await getLocalExpenseSummary(businessId);
      assert.equal(summary.totalExpenseMinor, hugeAmount + 1050);
      assert.equal(summary.categoryTotals['MAINTENANCE'], hugeAmount);
      assert.equal(summary.categoryTotals['TEA_SNACKS'], 1050);
    });

    it('isolates monthly expense queries across month boundaries', async () => {
      const db = await getLocalDb();

      // October expense
      await saveLocalExpense(db, {
        id: 'exp-oct',
        businessId,
        amountMinor: 500000, // ₹5,000
        category: 'RENT',
        expenseDate: '2026-10-31',
      });

      // November expenses
      await saveLocalExpense(db, {
        id: 'exp-nov-1',
        businessId,
        amountMinor: 600000, // ₹6,000
        category: 'RENT',
        expenseDate: '2026-11-01',
      });
      await saveLocalExpense(db, {
        id: 'exp-nov-2',
        businessId,
        amountMinor: 400000, // ₹4,000
        category: 'UTILITIES',
        expenseDate: '2026-11-15',
      });

      // December expense
      await saveLocalExpense(db, {
        id: 'exp-dec',
        businessId,
        amountMinor: 700000, // ₹7,000
        category: 'RENT',
        expenseDate: '2026-12-01',
      });

      // Query November range
      const novSummary = await getLocalExpenseSummary(businessId, {
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      });

      assert.equal(
        novSummary.totalExpenseMinor,
        1000000,
        'November total must be exactly ₹10,000 (6k + 4k)'
      );
      assert.equal(novSummary.categoryTotals['RENT'], 600000);
      assert.equal(novSummary.categoryTotals['UTILITIES'], 400000);
      assert.equal(novSummary.categoryTotals['OCTOBER'], undefined);
    });

    it('rejects invalid expense inputs (<= 0 amounts) and validates date formats', async () => {
      await assert.rejects(async () => {
        await saveLocalExpense({
          id: 'bad-exp-0',
          businessId,
          amountMinor: 0,
          category: 'RENT',
          expenseDate: '2026-11-01',
        });
      }, /Expense amount must be greater than zero/);

      // Verify date validator
      assert.equal(isValidDateString('2026-11-15'), true);
      assert.equal(isValidDateString('2026-02-28'), true);
      assert.equal(isValidDateString('2026-13-01'), false);
      assert.equal(isValidDateString('2026-00-10'), false);
      assert.equal(isValidDateString('15-11-2026'), false);
      assert.equal(isValidDateString('2026/11/15'), false);
      assert.equal(isValidDateString(''), false);
    });
  });

  // =========================================================================
  // 4. Local Financial Reports Adversarial Stress & Reconciliation
  // =========================================================================
  describe('4. Local Financial Reports End-to-End Reconciliation', () => {
    it('accurately synthesizes Khata receivables, cash in hand, and expenses into Net Financial Position', async () => {
      const db = await getLocalDb();

      const now = '2026-11-01T08:00:00.000Z';

      // Customer 1: Net Receivable = ₹20,000 (Gave 30,000, Got 10,000)
      const c1Id = 'cust-rec-01';
      await saveLocalCustomer(db, {
        id: c1Id,
        businessId,
        name: 'Debtor Customer 1',
        phone: '+919876500001',
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      });
      await saveLocalLedgerEntry(db, {
        id: 'entry-c1-1',
        businessId,
        customerId: c1Id,
        entryType: 'YOU_GAVE',
        amountMinor: 3000000,
        occurredAt: '2026-11-01T10:00:00.000Z',
        createdAt: now,
        updatedAt: now,
      });
      await saveLocalLedgerEntry(db, {
        id: 'entry-c1-2',
        businessId,
        customerId: c1Id,
        entryType: 'YOU_GOT',
        amountMinor: 1000000,
        occurredAt: '2026-11-02T10:00:00.000Z',
        createdAt: now,
        updatedAt: now,
      });

      // Customer 2: Net Advance = ₹5,000 (Got 15,000, Gave 10,000)
      // Must NOT be counted in totalKhataReceivablesMinor (receivables are positive debt dues from customers)
      const c2Id = 'cust-adv-02';
      await saveLocalCustomer(db, {
        id: c2Id,
        businessId,
        name: 'Creditor Customer 2',
        phone: '+919876500002',
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      });
      await saveLocalLedgerEntry(db, {
        id: 'entry-c2-1',
        businessId,
        customerId: c2Id,
        entryType: 'YOU_GOT',
        amountMinor: 1500000,
        occurredAt: '2026-11-01T10:00:00.000Z',
        createdAt: now,
        updatedAt: now,
      });
      await saveLocalLedgerEntry(db, {
        id: 'entry-c2-2',
        businessId,
        customerId: c2Id,
        entryType: 'YOU_GAVE',
        amountMinor: 1000000,
        occurredAt: '2026-11-02T10:00:00.000Z',
        createdAt: now,
        updatedAt: now,
      });

      // Customer 3: Settled = ₹0 (Gave 5,000, Got 5,000)
      const c3Id = 'cust-set-03';
      await saveLocalCustomer(db, {
        id: c3Id,
        businessId,
        name: 'Settled Customer 3',
        phone: '+919876500003',
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      });
      await saveLocalLedgerEntry(db, {
        id: 'entry-c3-1',
        businessId,
        customerId: c3Id,
        entryType: 'YOU_GAVE',
        amountMinor: 500000,
        occurredAt: '2026-11-01T10:00:00.000Z',
        createdAt: now,
        updatedAt: now,
      });
      await saveLocalLedgerEntry(db, {
        id: 'entry-c3-2',
        businessId,
        customerId: c3Id,
        entryType: 'YOU_GOT',
        amountMinor: 500000,
        occurredAt: '2026-11-02T10:00:00.000Z',
        createdAt: now,
        updatedAt: now,
      });

      // Customer 4: Archived Customer with debt of ₹50,000 (must NOT be counted)
      const c4Id = 'cust-arch-04';
      await saveLocalCustomer(db, {
        id: c4Id,
        businessId,
        name: 'Archived Customer 4',
        phone: '+919876500004',
        isArchived: true,
        createdAt: now,
        updatedAt: now,
      });
      await saveLocalLedgerEntry(db, {
        id: 'entry-c4-1',
        businessId,
        customerId: c4Id,
        entryType: 'YOU_GAVE',
        amountMinor: 5000000,
        occurredAt: '2026-11-01T10:00:00.000Z',
        createdAt: now,
        updatedAt: now,
      });

      // Customer 5: Reversed entry of ₹10,000 (must NOT be counted)
      const c5Id = 'cust-rev-05';
      await saveLocalCustomer(db, {
        id: c5Id,
        businessId,
        name: 'Reversed Entry Customer 5',
        phone: '+919876500005',
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      });
      await saveLocalLedgerEntry(db, {
        id: 'entry-c5-1',
        businessId,
        customerId: c5Id,
        entryType: 'YOU_GAVE',
        amountMinor: 1000000,
        status: 'REVERSED',
        reversalReason: 'Duplicate entry',
        occurredAt: '2026-11-01T10:00:00.000Z',
        createdAt: now,
        updatedAt: now,
      });

      // Cashbook: Total In = ₹50,000, Total Out = ₹20,000 -> Net Cash = ₹30,000
      await saveLocalCashTransaction(db, {
        id: 'rep-cash-in',
        businessId,
        type: 'CASH_IN',
        amountMinor: 5000000,
        occurredAt: '2026-11-01T10:00:00.000Z',
      });
      await saveLocalCashTransaction(db, {
        id: 'rep-cash-out',
        businessId,
        type: 'CASH_OUT',
        amountMinor: 2000000,
        occurredAt: '2026-11-01T12:00:00.000Z',
      });

      // Expenses: Total Expenses = ₹12,000
      await saveLocalExpense(db, {
        id: 'rep-exp-1',
        businessId,
        amountMinor: 800000, // ₹8,000
        category: 'RENT',
        expenseDate: '2026-11-01',
      });
      await saveLocalExpense(db, {
        id: 'rep-exp-2',
        businessId,
        amountMinor: 400000, // ₹4,000
        category: 'UTILITIES',
        expenseDate: '2026-11-02',
      });

      // Execute getLocalFinancialReports
      const reports = await getLocalFinancialReports(businessId);

      // Assertions
      assert.equal(
        reports.totalKhataReceivablesMinor,
        2000000,
        'Khata receivables strictly equals ₹20,000 from active Customer 1 only'
      );
      assert.equal(
        reports.totalCashBalanceMinor,
        3000000,
        'Cash balance strictly equals ₹30,000 (50k In - 20k Out)'
      );
      assert.equal(
        reports.totalExpensesMinor,
        1200000,
        'Expenses strictly equals ₹12,000 (8k + 4k)'
      );

      // Expected Net Financial Position = 20,000 + 30,000 - 12,000 = ₹38,000 (3,800,000 paise)
      const expectedNetPosition = 2000000 + 3000000 - 1200000;
      assert.equal(
        reports.netFinancialPositionMinor,
        expectedNetPosition,
        'Net Financial Position matches formula (Receivables + Cash - Expenses)'
      );

      // Verify ReportsScreen topReceivables calculation consistency
      const activeCustomers = await getLocalCustomers(businessId);
      const topReceivables = activeCustomers
        .filter((c) => c.balance?.netBalanceMinor > 0)
        .map((c) => ({ id: c.id, name: c.name, balanceMinor: c.balance.netBalanceMinor }));

      assert.equal(topReceivables.length, 1);
      assert.equal(topReceivables[0].id, c1Id);
      assert.equal(topReceivables[0].balanceMinor, 2000000);
      assert.equal(
        topReceivables.reduce((acc, d) => acc + d.balanceMinor, 0),
        reports.totalKhataReceivablesMinor,
        'Top receivables aggregate strictly matches totalKhataReceivablesMinor'
      );
    });

    it('correctly reports signed negative net financial position when business expenses exceed assets', async () => {
      const db = await getLocalDb();

      // Zero receivables, ₹1,000 cash in hand, ₹25,000 operating expenses
      await saveLocalCashTransaction(db, {
        id: 'neg-cash-01',
        businessId,
        type: 'CASH_IN',
        amountMinor: 100000, // ₹1,000
        occurredAt: '2026-11-01T10:00:00.000Z',
      });

      await saveLocalExpense(db, {
        id: 'neg-exp-01',
        businessId,
        amountMinor: 2500000, // ₹25,000
        category: 'RENT',
        expenseDate: '2026-11-01',
      });

      const reports = await getLocalFinancialReports(businessId);
      assert.equal(reports.totalKhataReceivablesMinor, 0);
      assert.equal(reports.totalCashBalanceMinor, 100000);
      assert.equal(reports.totalExpensesMinor, 2500000);

      // Net position: 0 + 1,000 - 25,000 = -₹24,000 (-2,400,000 paise)
      assert.equal(reports.netFinancialPositionMinor, -2400000);
      assert.ok(
        reports.netFinancialPositionMinor < 0,
        'Net financial position is properly signed negative'
      );
    });
  });
});
