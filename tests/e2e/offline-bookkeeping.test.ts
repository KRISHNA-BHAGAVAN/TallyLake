import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatINR, rupeesToPaise, paiseToRupees } from '../../packages/core/src/currency';
import { calculateCustomerBalance } from '../../packages/core/src/ledger';
import type { LedgerEntry } from '../../packages/contracts/src/ledger';

// Cashbook domain contracts
export interface CashTransaction {
  id: string;
  businessId: string;
  type: 'CASH_IN' | 'CASH_OUT';
  amountMinor: number;
  occurredAt: string;
  category?: string;
  contactName?: string;
  notes?: string;
}

export interface RunningCashTransaction extends CashTransaction {
  runningCashMinor: number;
}

export function calculateCashbookSummary(transactions: CashTransaction[]): {
  totalInMinor: number;
  totalOutMinor: number;
  netCashBalanceMinor: number;
  runningTransactions: RunningCashTransaction[];
} {
  const sorted = [...transactions].sort(
    (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
  );

  let totalInMinor = 0;
  let totalOutMinor = 0;
  let running = 0;

  const runningTransactions: RunningCashTransaction[] = sorted.map((tx) => {
    if (tx.type === 'CASH_IN') {
      totalInMinor += tx.amountMinor;
      running += tx.amountMinor;
    } else {
      totalOutMinor += tx.amountMinor;
      running -= tx.amountMinor;
    }
    return {
      ...tx,
      runningCashMinor: running,
    };
  });

  return {
    totalInMinor,
    totalOutMinor,
    netCashBalanceMinor: totalInMinor - totalOutMinor,
    runningTransactions,
  };
}

// Expense domain contracts
export interface BusinessExpense {
  id: string;
  businessId: string;
  category: 'RENT' | 'TRANSPORT' | 'UTILITIES' | 'TEA_SNACKS' | 'WAGES' | 'OTHER';
  amountMinor: number;
  expenseDate: string;
  paymentMethod: 'CASH' | 'UPI' | 'BANK';
  notes?: string;
}

export function aggregateExpensesByCategory(expenses: BusinessExpense[]): {
  categoryTotals: Record<string, number>;
  totalExpenseMinor: number;
} {
  const categoryTotals: Record<string, number> = {};
  let totalExpenseMinor = 0;

  for (const exp of expenses) {
    totalExpenseMinor += exp.amountMinor;
    categoryTotals[exp.category] = (categoryTotals[exp.category] || 0) + exp.amountMinor;
  }

  return { categoryTotals, totalExpenseMinor };
}

describe('Tier 1: F16 — Offline Cashbook Storage & Running Balance Calculations', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';

  it('calculates total cash in, cash out, and net cash balance in paise', () => {
    const transactions: CashTransaction[] = [
      {
        id: '1',
        businessId,
        type: 'CASH_IN',
        amountMinor: 2500000,
        occurredAt: '2026-11-01T09:00:00Z',
        notes: 'Counter sales',
      }, // ₹25,000
      {
        id: '2',
        businessId,
        type: 'CASH_OUT',
        amountMinor: 500000,
        occurredAt: '2026-11-01T11:00:00Z',
        notes: 'Supplier delivery',
      }, // ₹5,000
      {
        id: '3',
        businessId,
        type: 'CASH_IN',
        amountMinor: 1000000,
        occurredAt: '2026-11-01T15:00:00Z',
        notes: 'Customer payment',
      }, // ₹10,000
      {
        id: '4',
        businessId,
        type: 'CASH_OUT',
        amountMinor: 20000,
        occurredAt: '2026-11-01T17:00:00Z',
        notes: 'Tea and coffee',
      }, // ₹200
    ];

    const summary = calculateCashbookSummary(transactions);

    assert.equal(summary.totalInMinor, 3500000); // ₹35,000
    assert.equal(summary.totalOutMinor, 520000); // ₹5,200
    assert.equal(summary.netCashBalanceMinor, 2980000); // ₹29,800
  });

  it('computes chronological running cash balance regardless of out-of-order records', () => {
    const transactions: CashTransaction[] = [
      {
        id: '3',
        businessId,
        type: 'CASH_IN',
        amountMinor: 100000,
        occurredAt: '2026-11-03T10:00:00Z',
      }, // +1,000 -> 2,500
      {
        id: '1',
        businessId,
        type: 'CASH_IN',
        amountMinor: 200000,
        occurredAt: '2026-11-01T10:00:00Z',
      }, // +2,000 -> 2,000
      {
        id: '2',
        businessId,
        type: 'CASH_OUT',
        amountMinor: 50000,
        occurredAt: '2026-11-02T10:00:00Z',
      }, // -500 -> 1,500
    ];

    const summary = calculateCashbookSummary(transactions);

    assert.equal(summary.runningTransactions[0].runningCashMinor, 200000); // Nov 1
    assert.equal(summary.runningTransactions[1].runningCashMinor, 150000); // Nov 2
    assert.equal(summary.runningTransactions[2].runningCashMinor, 250000); // Nov 3
  });
});

describe('Tier 1: F17 — Offline Expense Management Calculations', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';

  it('aggregates expenses category-wise with exact minor unit accuracy', () => {
    const expenses: BusinessExpense[] = [
      {
        id: '1',
        businessId,
        category: 'RENT',
        amountMinor: 1500000,
        expenseDate: '2026-11-01',
        paymentMethod: 'BANK',
      }, // ₹15,000
      {
        id: '2',
        businessId,
        category: 'TRANSPORT',
        amountMinor: 80000,
        expenseDate: '2026-11-02',
        paymentMethod: 'CASH',
      }, // ₹800
      {
        id: '3',
        businessId,
        category: 'TEA_SNACKS',
        amountMinor: 15000,
        expenseDate: '2026-11-02',
        paymentMethod: 'CASH',
      }, // ₹150
      {
        id: '4',
        businessId,
        category: 'TRANSPORT',
        amountMinor: 120000,
        expenseDate: '2026-11-03',
        paymentMethod: 'UPI',
      }, // ₹1,200
      {
        id: '5',
        businessId,
        category: 'WAGES',
        amountMinor: 500000,
        expenseDate: '2026-11-04',
        paymentMethod: 'CASH',
      }, // ₹5,000
    ];

    const aggregated = aggregateExpensesByCategory(expenses);

    assert.equal(aggregated.totalExpenseMinor, 2215000); // ₹22,150
    assert.equal(aggregated.categoryTotals['RENT'], 1500000);
    assert.equal(aggregated.categoryTotals['TRANSPORT'], 200000); // 800 + 1,200 = ₹2,000
    assert.equal(aggregated.categoryTotals['TEA_SNACKS'], 15000);
    assert.equal(aggregated.categoryTotals['WAGES'], 500000);
  });
});

describe('Tier 1: F18 — Offline Financial Reports Generation', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';
  const customerId = '44444444-4444-4444-8444-444444444444';

  it('generates a complete customer statement report locally from ledger entries', () => {
    const entries: LedgerEntry[] = [
      {
        id: '1',
        businessId,
        customerId,
        entryType: 'OPENING_BALANCE',
        amountMinor: 200000, // ₹2,000 opening debit
        currency: 'INR',
        occurredAt: '2026-10-01T00:00:00Z',
        dueDate: null,
        description: 'Opening Due',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-10-01T00:00:00Z',
        updatedAt: '2026-10-01T00:00:00Z',
      },
      {
        id: '2',
        businessId,
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: 500000, // ₹5,000 sale
        currency: 'INR',
        occurredAt: '2026-10-10T00:00:00Z',
        dueDate: null,
        description: 'Electrical cables and switches',
        paymentMethod: null,
        reference: 'BILL-104',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-10-10T00:00:00Z',
        updatedAt: '2026-10-10T00:00:00Z',
      },
      {
        id: '3',
        businessId,
        customerId,
        entryType: 'YOU_GOT',
        amountMinor: 400000, // ₹4,000 payment
        currency: 'INR',
        occurredAt: '2026-10-15T00:00:00Z',
        dueDate: null,
        description: 'GooglePay payment',
        paymentMethod: 'UPI',
        reference: 'UPI-992211',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-10-15T00:00:00Z',
        updatedAt: '2026-10-15T00:00:00Z',
      },
    ];

    const statement = calculateCustomerBalance(entries);

    assert.equal(statement.openingBalanceMinor, 200000);
    assert.equal(statement.totalGaveMinor, 500000);
    assert.equal(statement.totalGotMinor, 400000);
    assert.equal(statement.netBalanceMinor, 300000); // 2000 + 5000 - 4000 = ₹3,000
    assert.equal(statement.balanceType, 'RECEIVABLE');
    assert.equal(formatINR(statement.netBalanceMinor), '₹3,000.00');
  });

  it('generates daily cashbook report with formatted currency outputs', () => {
    const transactions: CashTransaction[] = [
      {
        id: '1',
        businessId,
        type: 'CASH_IN',
        amountMinor: 1500000,
        occurredAt: '2026-11-01T10:00:00Z',
      },
      {
        id: '2',
        businessId,
        type: 'CASH_OUT',
        amountMinor: 350000,
        occurredAt: '2026-11-01T12:00:00Z',
      },
    ];

    const summary = calculateCashbookSummary(transactions);

    const report = {
      totalCashInFormatted: formatINR(summary.totalInMinor),
      totalCashOutFormatted: formatINR(summary.totalOutMinor),
      netCashBalanceFormatted: formatINR(summary.netCashBalanceMinor),
    };

    assert.equal(report.totalCashInFormatted, '₹15,000.00');
    assert.equal(report.totalCashOutFormatted, '₹3,500.00');
    assert.equal(report.netCashBalanceFormatted, '₹11,500.00');
  });
});
