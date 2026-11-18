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
} from '../../apps/mobile/src/db/local-queries';
import {
  validateParentPaymentForm,
  validateAllocationInputs,
} from '../../apps/mobile/src/utils/validation';
import type { Customer, LedgerEntry, Payment } from '../../packages/contracts/src';

describe('Milestone M5: Sub-Customer Hierarchy, Payment Allocation UI & Offline Bookkeeping Screens', () => {
  const rootDir = process.cwd();
  const businessId = '55555555-5555-4555-8555-555555555555';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  // =========================================================================
  // 1. Static Scan & Invariants across M5 Modified & Created Screens
  // =========================================================================
  describe('1. Screen Static Scans & Design System Invariants', () => {
    const screensToCheck = [
      'apps/mobile/src/app/(tabs)/customers/index.tsx',
      'apps/mobile/src/app/(tabs)/customers/[id].tsx',
      'apps/mobile/src/app/(tabs)/customers/[id]/convert.tsx',
      'apps/mobile/src/app/(tabs)/customers/[id]/consolidated.tsx',
      'apps/mobile/src/app/(tabs)/more/cashbook.tsx',
      'apps/mobile/src/app/(tabs)/more/expenses.tsx',
      'apps/mobile/src/app/(tabs)/more/reports.tsx',
      'apps/mobile/src/app/(tabs)/more/index.tsx',
    ];

    it('verifies all M5 screens and sub-screens exist on filesystem', () => {
      for (const relPath of screensToCheck) {
        const fullPath = path.join(rootDir, relPath);
        assert.ok(fs.existsSync(fullPath), `Expected screen file to exist: ${relPath}`);
      }
    });

    it('enforces 0 occurrences of sub-12px font sizes across all M5 screens', () => {
      // Regex matching font size definitions under 12px (e.g. fontSize: 10, fontSize: 11, fontSize: 9)
      const sub12pxRegex = /fontSize\s*:\s*(?:[0-9]|1[0-1])\b/;

      for (const relPath of screensToCheck) {
        const fullPath = path.join(rootDir, relPath);
        const content = fs.readFileSync(fullPath, 'utf8');
        const match = sub12pxRegex.exec(content);
        assert.equal(match, null, `File ${relPath} contains sub-12px font size: "${match?.[0]}"`);
      }
    });

    it('enforces Segoe UI font tokens and useSafeAreaInsets on newly created screens', () => {
      const newScreens = [
        'apps/mobile/src/app/(tabs)/more/cashbook.tsx',
        'apps/mobile/src/app/(tabs)/more/expenses.tsx',
        'apps/mobile/src/app/(tabs)/more/reports.tsx',
        'apps/mobile/src/app/(tabs)/customers/[id]/consolidated.tsx',
      ];

      for (const relPath of newScreens) {
        const fullPath = path.join(rootDir, relPath);
        const content = fs.readFileSync(fullPath, 'utf8');
        assert.ok(
          content.includes('Segoe UI') || content.includes('typography.'),
          `Expected ${relPath} to use Segoe UI or typography token`
        );
        assert.ok(
          content.includes('useSafeAreaInsets'),
          `Expected ${relPath} to use useSafeAreaInsets`
        );
      }
    });

    it('verifies (tabs)/_layout.tsx configures hidden tab bar for new bookkeeping routes', () => {
      const layoutPath = path.join(rootDir, 'apps/mobile/src/app/(tabs)/_layout.tsx');
      const content = fs.readFileSync(layoutPath, 'utf8');

      assert.ok(
        content.includes('name="more/cashbook"'),
        'Expected more/cashbook registered in _layout.tsx'
      );
      assert.ok(
        content.includes('name="more/expenses"'),
        'Expected more/expenses registered in _layout.tsx'
      );
      assert.ok(
        content.includes('name="more/reports"'),
        'Expected more/reports registered in _layout.tsx'
      );
      assert.ok(content.includes('href: null'), 'Expected hidden tab routes to specify href: null');
    });

    it('verifies more/index.tsx provides navigation links to cashbook, expenses, and reports', () => {
      const moreIndexPath = path.join(rootDir, 'apps/mobile/src/app/(tabs)/more/index.tsx');
      const content = fs.readFileSync(moreIndexPath, 'utf8');

      assert.ok(content.includes('/more/cashbook'), 'Expected link to /more/cashbook');
      assert.ok(content.includes('/more/expenses'), 'Expected link to /more/expenses');
      assert.ok(content.includes('/more/reports'), 'Expected link to /more/reports');
    });
  });

  // =========================================================================
  // 2. Parent Payment Form Validation (validateParentPaymentForm)
  // =========================================================================
  describe('2. Parent Payment Form Validation (validateParentPaymentForm)', () => {
    it('rejects empty or whitespace-only amount', () => {
      const r1 = validateParentPaymentForm({ amount: '' });
      assert.equal(r1.valid, false);
      assert.ok(r1.errors.amount);

      const r2 = validateParentPaymentForm({ amount: '   ' });
      assert.equal(r2.valid, false);
      assert.ok(r2.errors.amount);
    });

    it('rejects 0, negative, and non-numeric amounts', () => {
      const badAmounts = ['0', '0.00', '-500', 'abc', '12a', '10.555', '..'];
      for (const amt of badAmounts) {
        const res = validateParentPaymentForm({ amount: amt });
        assert.equal(res.valid, false, `Expected ${amt} to be rejected`);
        assert.ok(res.errors.amount);
      }
    });

    it('rejects amounts exceeding ₹10,00,00,000 (100 Million INR)', () => {
      const res = validateParentPaymentForm({ amount: '100000001' });
      assert.equal(res.valid, false);
      assert.ok(res.errors.amount.includes('₹10,00,00,000'));
    });

    it('accepts valid amounts and accurately converts to paise minor units', () => {
      const validCases = [
        { input: '100', expectedMinor: 10000 },
        { input: '2500.50', expectedMinor: 250050 },
        { input: '0.25', expectedMinor: 25 },
        { input: '100000000', expectedMinor: 10000000000 },
      ];
      for (const { input, expectedMinor } of validCases) {
        const res = validateParentPaymentForm({ amount: input });
        assert.equal(res.valid, true);
        assert.equal(res.amountMinor, expectedMinor);
        assert.equal(Object.keys(res.errors).length, 0);
      }
    });

    it('enforces reference length <= 100 characters', () => {
      const validRef = 'A'.repeat(100);
      const invalidRef = 'A'.repeat(101);

      assert.equal(validateParentPaymentForm({ amount: '1000', reference: validRef }).valid, true);
      const res = validateParentPaymentForm({ amount: '1000', reference: invalidRef });
      assert.equal(res.valid, false);
      assert.ok(res.errors.reference);
    });

    it('enforces notes length <= 500 characters', () => {
      const validNotes = 'B'.repeat(500);
      const invalidNotes = 'B'.repeat(501);

      assert.equal(validateParentPaymentForm({ amount: '1000', notes: validNotes }).valid, true);
      const res = validateParentPaymentForm({ amount: '1000', notes: invalidNotes });
      assert.equal(res.valid, false);
      assert.ok(res.errors.notes);
    });
  });

  // =========================================================================
  // 3. Payment Allocation Inputs Validation (validateAllocationInputs)
  // =========================================================================
  describe('3. Payment Allocation Inputs Validation (validateAllocationInputs)', () => {
    const sub1 = 'sub-1111';
    const sub2 = 'sub-2222';
    const outstandings = new Map<string, number>([
      [sub1, 500000], // ₹5,000 due
      [sub2, 300000], // ₹3,000 due
    ]);

    it('accepts empty allocation inputs without errors', () => {
      const res = validateAllocationInputs({
        paymentAmountMinor: 1000000, // ₹10,000 payment
        alreadyAllocatedMinor: 0,
        allocationInputs: { [sub1]: '', [sub2]: '' },
        subCustomerOutstandings: outstandings,
      });

      assert.equal(res.valid, true);
      assert.equal(res.allocationsToSave.length, 0);
      assert.equal(res.totalAllocatingMinor, 0);
      assert.equal(res.remainingUnallocatedMinor, 1000000);
    });

    it('rejects allocation amount exceeding sub-customer outstanding debt', () => {
      const res = validateAllocationInputs({
        paymentAmountMinor: 1000000, // ₹10,000 payment
        alreadyAllocatedMinor: 0,
        allocationInputs: {
          [sub1]: '5500', // exceeds ₹5,000 due
        },
        subCustomerOutstandings: outstandings,
      });

      assert.equal(res.valid, false);
      assert.ok(res.errors[sub1]);
      assert.ok(res.errors[sub1].includes('Cannot exceed debt of ₹5000.00'));
    });

    it('rejects total allocating amounts exceeding available payment balance', () => {
      const res = validateAllocationInputs({
        paymentAmountMinor: 500000, // ₹5,000 payment
        alreadyAllocatedMinor: 200000, // ₹2,000 already allocated (available ₹3,000)
        allocationInputs: {
          [sub1]: '2500', // ₹2,500
          [sub2]: '1000', // ₹1,000 (total = ₹3,500 > ₹3,000)
        },
        subCustomerOutstandings: outstandings,
      });

      assert.equal(res.valid, false);
      assert.ok(res.errors.form);
      assert.ok(res.errors.form.includes('exceeds available credit'));
    });

    it('accepts valid allocations within individual debts and total available payment', () => {
      const res = validateAllocationInputs({
        paymentAmountMinor: 1000000, // ₹10,000 payment
        alreadyAllocatedMinor: 0,
        allocationInputs: {
          [sub1]: '3000', // ₹3,000
          [sub2]: '2000.50', // ₹2,000.50
        },
        subCustomerOutstandings: outstandings,
      });

      assert.equal(res.valid, true);
      assert.equal(res.totalAllocatingMinor, 500050);
      assert.equal(res.remainingUnallocatedMinor, 499950);
      assert.equal(res.allocationsToSave.length, 2);
    });
  });

  // =========================================================================
  // 4. Local Queries: getCustomerAllocations & getLocalParentConsolidatedView
  // =========================================================================
  describe('4. Local SQLite Queries: getCustomerAllocations & getLocalParentConsolidatedView', () => {
    it('persists parent payment allocations and queries them via getCustomerAllocations and getLocalParentConsolidatedView', async () => {
      const db = await getLocalDb();

      const parentId = 'parent-0001-aaaa-bbbb-cccccccccccc';
      const child1Id = 'child-0001-aaaa-bbbb-cccccccccccc';
      const child2Id = 'child-0002-aaaa-bbbb-cccccccccccc';

      const parentCust: Customer = {
        id: parentId,
        businessId,
        name: 'Apex Supermart Head Office',
        phone: '+919876543210',
        address: 'MG Road, Bengaluru',
        email: 'apex@example.com',
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      };
      await saveLocalCustomer(db, parentCust);

      const child1Cust: Customer = {
        id: child1Id,
        businessId,
        name: 'Apex Indiranagar Branch',
        phone: '+919876543211',
        address: '100ft Road, Indiranagar',
        email: null,
        notes: null,
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-01T08:30:00.000Z',
        updatedAt: '2026-11-01T08:30:00.000Z',
      };
      await saveLocalCustomer(db, child1Cust);

      const child2Cust: Customer = {
        id: child2Id,
        businessId,
        name: 'Apex Koramangala Branch',
        phone: '+919876543212',
        address: 'Sony World Junction',
        email: null,
        notes: null,
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-01T08:45:00.000Z',
        updatedAt: '2026-11-01T08:45:00.000Z',
      };
      await saveLocalCustomer(db, child2Cust);

      // Create branch debts
      await saveLocalLedgerEntry(db, {
        id: 'entry-child1-001',
        businessId,
        customerId: child1Id,
        entryType: 'YOU_GAVE',
        amountMinor: 500000, // ₹5,000 debt
        currency: 'INR',
        occurredAt: '2026-11-02T10:00:00.000Z',
        isReversed: false,
        createdAt: '2026-11-02T10:00:00.000Z',
        updatedAt: '2026-11-02T10:00:00.000Z',
      });

      await saveLocalLedgerEntry(db, {
        id: 'entry-child2-001',
        businessId,
        customerId: child2Id,
        entryType: 'YOU_GAVE',
        amountMinor: 300000, // ₹3,000 debt
        currency: 'INR',
        occurredAt: '2026-11-02T11:00:00.000Z',
        isReversed: false,
        createdAt: '2026-11-02T11:00:00.000Z',
        updatedAt: '2026-11-02T11:00:00.000Z',
      });

      // Record a parent payment of ₹6,000 allocated ₹3,000 to child 1 and ₹2,000 to child 2
      const paymentId = 'pay-parent-001';
      const payment: Payment = {
        id: paymentId,
        businessId,
        customerId: parentId,
        amountMinor: 600000, // ₹6,000
        paymentDate: '2026-11-03T12:00:00.000Z',
        paymentMethod: 'UPI',
        reference: 'UPI-REF-12345',
        notes: 'Central advance payment',
        unallocatedAmountMinor: 100000, // ₹1,000 unallocated
        createdAt: '2026-11-03T12:00:00.000Z',
        updatedAt: '2026-11-03T12:00:00.000Z',
      };

      const allocations = [
        { subCustomerId: child1Id, amountMinor: 300000 },
        { subCustomerId: child2Id, amountMinor: 200000 },
      ];

      await saveLocalPayment(payment, allocations);

      // Verify getCustomerAllocations for parent
      const parentAllocations = await getCustomerAllocations(parentId);
      assert.equal(parentAllocations.length, 2);
      assert.ok(
        parentAllocations.some((a) => a.subCustomerId === child1Id && a.amountMinor === 300000)
      );
      assert.ok(
        parentAllocations.some((a) => a.subCustomerId === child2Id && a.amountMinor === 200000)
      );
      assert.equal(parentAllocations[0].paymentMethod, 'UPI');

      // Verify getCustomerAllocations for child1
      const child1Allocations = await getCustomerAllocations(child1Id);
      assert.equal(child1Allocations.length, 1);
      assert.equal(child1Allocations[0].amountMinor, 300000);
      assert.equal(child1Allocations[0].paymentReference, 'UPI-REF-12345');

      // Verify getLocalParentConsolidatedView returns enriched nested allocations
      const consolidatedView = await getLocalParentConsolidatedView(parentId, businessId);
      assert.ok(consolidatedView);
      assert.equal(consolidatedView.payments.length, 1);
      const parentPaymentWithAlloc = consolidatedView.payments[0];
      assert.equal(parentPaymentWithAlloc.id, paymentId);
      assert.equal(parentPaymentWithAlloc.allocations.length, 2);

      const alloc1 = parentPaymentWithAlloc.allocations.find((a) => a.subCustomerId === child1Id);
      assert.ok(alloc1);
      assert.equal(alloc1.subCustomerName, 'Apex Indiranagar Branch');
      assert.equal(alloc1.amountMinor, 300000);

      // Check consolidated summary figures:
      // child 1 net balance: 5,000 - 3,000 = ₹2,000 (200000)
      // child 2 net balance: 3,000 - 2,000 = ₹1,000 (100000)
      // gross = 300000
      // unallocated credits = 100000
      // net = 200000 (DEBIT)
      assert.equal(consolidatedView.summary.grossConsolidatedOutstandingMinor, 300000);
      assert.equal(consolidatedView.summary.unallocatedCreditsMinor, 100000);
      assert.equal(consolidatedView.summary.netConsolidatedDueMinor, 200000);
      assert.equal(consolidatedView.summary.balanceType, 'RECEIVABLE');
    });
  });

  // =========================================================================
  // 5. Offline Bookkeeping SQLite Integration (Cashbook, Expenses, Reports)
  // =========================================================================
  describe('5. Offline Bookkeeping Persistence & Report Aggregations', () => {
    it('manages cashbook transactions and calculates accurate running balance summaries', async () => {
      // 1. Save cash in
      await saveLocalCashTransaction({
        id: 'cash-001',
        businessId,
        type: 'CASH_IN',
        amountMinor: 1000000, // ₹10,000
        occurredAt: '2026-11-01T09:00:00.000Z',
        category: 'CUSTOMER_PAYMENT',
        contactName: 'Cash customer',
        notes: 'Counter sales',
      });

      // 2. Save cash out
      await saveLocalCashTransaction({
        id: 'cash-002',
        businessId,
        type: 'CASH_OUT',
        amountMinor: 350000, // ₹3,500
        occurredAt: '2026-11-02T14:00:00.000Z',
        category: 'OFFICE_SUPPLIES',
        contactName: 'Stationery shop',
        notes: 'Printer ink',
      });

      const txs = await getLocalCashTransactions(businessId);
      assert.equal(txs.length, 2);

      const summary = await getLocalCashbookSummary(businessId);
      assert.equal(summary.totalInMinor, 1000000);
      assert.equal(summary.totalOutMinor, 350000);
      assert.equal(summary.netCashBalanceMinor, 650000); // ₹6,500 net cash
    });

    it('persists business expenses and generates category breakdowns', async () => {
      await saveLocalExpense({
        id: 'exp-001',
        businessId,
        category: 'RENT',
        amountMinor: 2500000, // ₹25,000
        expenseDate: '2026-11-01',
        description: 'Warehouse rent',
      });

      await saveLocalExpense({
        id: 'exp-002',
        businessId,
        category: 'SALARY',
        amountMinor: 1500000, // ₹15,000
        expenseDate: '2026-11-02',
        description: 'Helper salary',
      });

      await saveLocalExpense({
        id: 'exp-003',
        businessId,
        category: 'RENT',
        amountMinor: 500000, // ₹5,000
        expenseDate: '2026-11-03',
        description: 'Parking spot rent',
      });

      const expenses = await getLocalExpenses(businessId);
      assert.equal(expenses.length, 3);

      const summary = await getLocalExpenseSummary(businessId);
      assert.equal(summary.totalExpenseMinor, 4500000); // ₹45,000
      assert.equal(summary.categoryTotals['RENT'], 3000000);
      assert.equal(summary.categoryTotals['SALARY'], 1500000);
    });

    it('generates complete offline financial reports from SQLite', async () => {
      const reports = await getLocalFinancialReports(businessId);
      assert.ok(reports);
      assert.equal(typeof reports.totalKhataReceivablesMinor, 'number');
      assert.equal(typeof reports.totalCashBalanceMinor, 'number');
      assert.equal(typeof reports.totalExpensesMinor, 'number');
      assert.equal(typeof reports.netFinancialPositionMinor, 'number');

      // Verify net financial position formula:
      // netFinancialPositionMinor = totalKhataReceivablesMinor + totalCashBalanceMinor - totalExpensesMinor
      const expectedNetPosition =
        reports.totalKhataReceivablesMinor +
        reports.totalCashBalanceMinor -
        reports.totalExpensesMinor;

      assert.equal(reports.netFinancialPositionMinor, expectedNetPosition);
    });
  });
});
