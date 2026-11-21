import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSupplierBalance,
  calculateSupplierRunningBalances,
  calculateSuppliersAggregateSummary,
  calculateCustomersAggregateSummary,
  formatRelativeRecency,
  calculateCustomerBalance,
} from '../src/index';
import type { SupplierLedgerEntry, LedgerEntry } from '@tally-lake/contracts';

function makeSupplierEntry(overrides: Partial<SupplierLedgerEntry>): SupplierLedgerEntry {
  return {
    id: 's-entry-' + Math.random().toString(36).substring(2, 9),
    businessId: 'biz-test',
    supplierId: 'sup-test',
    entryType: 'YOU_GOT',
    openingBalanceType: null,
    amountMinor: 10000,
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
    ...overrides,
  };
}

describe('Supplier Ledger & Balance Calculations (Milestone M7)', () => {
  it('handles empty entries array', () => {
    const summary = calculateSupplierBalance([]);
    assert.equal(summary.openingBalanceMinor, 0);
    assert.equal(summary.openingPayableMinor, 0);
    assert.equal(summary.openingAdvanceMinor, 0);
    assert.equal(summary.totalGotMinor, 0);
    assert.equal(summary.totalGaveMinor, 0);
    assert.equal(summary.netBalanceMinor, 0);
    assert.equal(summary.balanceType, 'SETTLED');

    const running = calculateSupplierRunningBalances([]);
    assert.deepEqual(running, []);
  });

  it('calculates normal supplier flow: credit purchase followed by payment', () => {
    // 1. Bought ₹1,000 on credit (YOU_GOT 100000 paise) -> Merchant owes ₹1,000
    // 2. Paid ₹400 to supplier (YOU_GAVE 40000 paise) -> Merchant owes ₹600
    const entries: SupplierLedgerEntry[] = [
      makeSupplierEntry({
        id: '1',
        entryType: 'YOU_GOT',
        amountMinor: 100000,
        occurredAt: '2026-11-01T10:00:00Z',
      }),
      makeSupplierEntry({
        id: '2',
        entryType: 'YOU_GAVE',
        amountMinor: 40000,
        occurredAt: '2026-11-02T10:00:00Z',
      }),
    ];

    const result = calculateSupplierBalance(entries);
    assert.equal(result.totalGotMinor, 100000);
    assert.equal(result.totalGaveMinor, 40000);
    assert.equal(result.netBalanceMinor, 60000);
    assert.equal(result.balanceType, 'PAYABLE'); // "You will give"
  });

  it('calculates full settlement: purchase followed by full payment', () => {
    const entries: SupplierLedgerEntry[] = [
      makeSupplierEntry({
        id: '1',
        entryType: 'YOU_GOT',
        amountMinor: 100000,
        occurredAt: '2026-11-01T10:00:00Z',
      }),
      makeSupplierEntry({
        id: '2',
        entryType: 'YOU_GAVE',
        amountMinor: 100000,
        occurredAt: '2026-11-02T10:00:00Z',
      }),
    ];

    const result = calculateSupplierBalance(entries);
    assert.equal(result.netBalanceMinor, 0);
    assert.equal(result.balanceType, 'SETTLED');
  });

  it('reproduces Screenshot Inside_Supplier.jpeg: Advance payment then partial bill consumption', () => {
    // Bottom entry: YOU GAVE ₹ 1,000 (advance payment to Akhilesh)
    // Top entry: YOU GOT ₹ 120 (items received from Akhilesh)
    // Net: "You will get ₹ 880"
    const entries: SupplierLedgerEntry[] = [
      makeSupplierEntry({
        id: 'entry-1',
        entryType: 'YOU_GAVE',
        amountMinor: 100000, // ₹ 1,000
        occurredAt: '2026-11-09T22:33:00Z',
      }),
      makeSupplierEntry({
        id: 'entry-2',
        entryType: 'YOU_GOT',
        amountMinor: 12000, // ₹ 120
        occurredAt: '2026-11-09T22:33:01Z',
      }),
    ];

    const summary = calculateSupplierBalance(entries);
    assert.equal(summary.totalGaveMinor, 100000);
    assert.equal(summary.totalGotMinor, 12000);
    assert.equal(summary.netBalanceMinor, -88000); // Negative = advance / supplier owes merchant
    assert.equal(summary.balanceType, 'ADVANCE'); // "You will get"

    const running = calculateSupplierRunningBalances(entries);
    assert.equal(running[0].runningBalanceMinor, -100000); // Bal -₹ 1,000
    assert.equal(running[1].runningBalanceMinor, -88000); // Bal -₹ 880
  });

  it('handles transition from advance to payable as credit purchases exceed advance', () => {
    const entries: SupplierLedgerEntry[] = [
      makeSupplierEntry({
        id: '1',
        entryType: 'YOU_GAVE',
        amountMinor: 50000, // ₹500 advance
        occurredAt: '2026-11-01T10:00:00Z',
      }),
      makeSupplierEntry({
        id: '2',
        entryType: 'YOU_GOT',
        amountMinor: 150000, // ₹1,500 bill
        occurredAt: '2026-11-02T10:00:00Z',
      }),
    ];

    const summary = calculateSupplierBalance(entries);
    assert.equal(summary.totalGaveMinor, 50000);
    assert.equal(summary.totalGotMinor, 150000);
    assert.equal(summary.netBalanceMinor, 100000); // We owe ₹1,000
    assert.equal(summary.balanceType, 'PAYABLE');
  });

  it('calculates balance with Opening Balance YOU_GOT (payable debt)', () => {
    const entries: SupplierLedgerEntry[] = [
      makeSupplierEntry({
        id: '1',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GOT',
        amountMinor: 500000, // ₹5,000 opening debt
        occurredAt: '2026-11-01T00:00:00Z',
      }),
      makeSupplierEntry({
        id: '2',
        entryType: 'YOU_GAVE',
        amountMinor: 200000, // ₹2,000 payment
        occurredAt: '2026-11-02T10:00:00Z',
      }),
    ];

    const summary = calculateSupplierBalance(entries);
    assert.equal(summary.openingBalanceMinor, 500000);
    assert.equal(summary.openingPayableMinor, 500000);
    assert.equal(summary.openingAdvanceMinor, 0);
    assert.equal(summary.totalGaveMinor, 200000);
    assert.equal(summary.netBalanceMinor, 300000); // ₹3,000 payable
    assert.equal(summary.balanceType, 'PAYABLE');
  });

  it('calculates balance with Opening Balance YOU_GAVE (advance deposit)', () => {
    const entries: SupplierLedgerEntry[] = [
      makeSupplierEntry({
        id: '1',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GAVE',
        amountMinor: 250000, // ₹2,500 advance deposit
        occurredAt: '2026-11-01T00:00:00Z',
      }),
      makeSupplierEntry({
        id: '2',
        entryType: 'YOU_GOT',
        amountMinor: 100000, // ₹1,000 purchase
        occurredAt: '2026-11-02T10:00:00Z',
      }),
    ];

    const summary = calculateSupplierBalance(entries);
    assert.equal(summary.openingBalanceMinor, -250000);
    assert.equal(summary.openingPayableMinor, 0);
    assert.equal(summary.openingAdvanceMinor, 250000);
    assert.equal(summary.totalGotMinor, 100000);
    assert.equal(summary.netBalanceMinor, -150000); // ₹1,500 advance remaining
    assert.equal(summary.balanceType, 'ADVANCE');
  });

  it('defaults undefined/null openingBalanceType to YOU_GOT (payable debt)', () => {
    const entries: SupplierLedgerEntry[] = [
      makeSupplierEntry({
        id: '1',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: null,
        amountMinor: 300000,
      }),
    ];

    const summary = calculateSupplierBalance(entries);
    assert.equal(summary.openingPayableMinor, 300000);
    assert.equal(summary.openingAdvanceMinor, 0);
    assert.equal(summary.netBalanceMinor, 300000);
    assert.equal(summary.balanceType, 'PAYABLE');
  });

  it('excludes reversed entries from supplier balance and running balance progression', () => {
    const entries: SupplierLedgerEntry[] = [
      makeSupplierEntry({
        id: '1',
        entryType: 'YOU_GOT',
        amountMinor: 50000,
        occurredAt: '2026-11-01T10:00:00Z',
      }),
      makeSupplierEntry({
        id: '2',
        entryType: 'YOU_GOT',
        amountMinor: 80000,
        status: 'REVERSED',
        occurredAt: '2026-11-02T10:00:00Z',
      }),
      makeSupplierEntry({
        id: '3',
        entryType: 'YOU_GAVE',
        amountMinor: 20000,
        occurredAt: '2026-11-03T10:00:00Z',
      }),
    ];

    const summary = calculateSupplierBalance(entries);
    assert.equal(summary.totalGotMinor, 50000); // 80000 is ignored
    assert.equal(summary.totalGaveMinor, 20000);
    assert.equal(summary.netBalanceMinor, 30000);

    const running = calculateSupplierRunningBalances(entries);
    assert.equal(running[0].runningBalanceMinor, 50000);
    assert.equal(running[1].runningBalanceMinor, 50000); // Unchanged across reversed entry
    assert.equal(running[2].runningBalanceMinor, 30000);
  });

  it('preserves chronological ordering and deterministic tie-breaking', () => {
    const entries: SupplierLedgerEntry[] = [
      makeSupplierEntry({
        id: 'entry-c',
        entryType: 'YOU_GOT',
        amountMinor: 10000,
        occurredAt: '2026-11-05T12:00:00Z',
      }),
      makeSupplierEntry({
        id: 'entry-a',
        entryType: 'YOU_GOT',
        amountMinor: 20000,
        occurredAt: '2026-11-01T12:00:00Z',
      }),
      makeSupplierEntry({
        id: 'entry-b2',
        entryType: 'YOU_GAVE',
        amountMinor: 5000,
        occurredAt: '2026-11-03T12:00:00Z',
      }),
      makeSupplierEntry({
        id: 'entry-b1',
        entryType: 'YOU_GOT',
        amountMinor: 15000,
        occurredAt: '2026-11-03T12:00:00Z',
      }),
    ];

    const running = calculateSupplierRunningBalances(entries);
    assert.equal(running[0].id, 'entry-a');
    assert.equal(running[0].runningBalanceMinor, 20000);
    assert.equal(running[1].id, 'entry-b1');
    assert.equal(running[1].runningBalanceMinor, 35000);
    assert.equal(running[2].id, 'entry-b2');
    assert.equal(running[2].runningBalanceMinor, 30000);
    assert.equal(running[3].id, 'entry-c');
    assert.equal(running[3].runningBalanceMinor, 40000);

    const summary = calculateSupplierBalance(entries);
    assert.equal(summary.netBalanceMinor, 40000);
    // Terminal equality invariant
    assert.equal(running[running.length - 1].runningBalanceMinor, summary.netBalanceMinor);
  });

  it('maintains mathematical duality with customer ledger', () => {
    // If merchant gave 500 and got 200:
    // Customer khata: Net = +500 - 200 = +300 (customer owes us)
    // Supplier khata: Net = +200 - 500 = -300 (supplier owes us / advance)
    const custEntries: LedgerEntry[] = [
      {
        id: '1',
        businessId: 'b',
        customerId: 'c',
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00Z',
        dueDate: null,
        description: '',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
      {
        id: '2',
        businessId: 'b',
        customerId: 'c',
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 20000,
        currency: 'INR',
        occurredAt: '2026-11-02T00:00:00Z',
        dueDate: null,
        description: '',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-02T00:00:00Z',
        updatedAt: '2026-11-02T00:00:00Z',
      },
    ];

    const suppEntries: SupplierLedgerEntry[] = [
      makeSupplierEntry({ id: '1', entryType: 'YOU_GAVE', amountMinor: 50000 }),
      makeSupplierEntry({ id: '2', entryType: 'YOU_GOT', amountMinor: 20000 }),
    ];

    const custBal = calculateCustomerBalance(custEntries);
    const suppBal = calculateSupplierBalance(suppEntries);

    assert.equal(custBal.netBalanceMinor, 30000);
    assert.equal(suppBal.netBalanceMinor, -30000);
    assert.equal(custBal.netBalanceMinor, -suppBal.netBalanceMinor);
  });

  it('calculates aggregate summary for supplier list card (reproducing suppliers_view.jpeg)', () => {
    // Akhilesh: -88000 (-880 advance)
    // Testing Partner: -999000 (-9990 advance)
    // Baji bhaya: -850000 (-8500 advance)
    // ABDUL AZEEM: -12300 (-123 advance)
    // Sum of advances: 1949300 (₹ 19,493)
    const balances = [
      { netBalanceMinor: -88000 },
      { netBalanceMinor: -999000 },
      { netBalanceMinor: -850000 },
      { netBalanceMinor: -12300 },
    ];

    const agg = calculateSuppliersAggregateSummary(balances);
    assert.equal(agg.totalYouWillGiveMinor, 0); // ₹ 0
    assert.equal(agg.totalYouWillGetMinor, 1949300); // ₹ 19,493
    assert.equal(agg.netPayableMinor, -1949300);
  });

  it('calculates aggregate summary with mixed payables and advances', () => {
    const balances = [
      { netBalanceMinor: 50000 }, // +500
      { netBalanceMinor: -20000 }, // -200
      { netBalanceMinor: 30000 }, // +300
      { netBalanceMinor: 0 }, // 0
    ];

    const agg = calculateSuppliersAggregateSummary(balances);
    assert.equal(agg.totalYouWillGiveMinor, 80000);
    assert.equal(agg.totalYouWillGetMinor, 20000);
    assert.equal(agg.netPayableMinor, 60000);
  });

  it('calculates aggregate summary for customer list card (reproducing customers-view.jpeg)', () => {
    // customers-view.jpeg:
    // Someone: -50000 (-500 advance)
    // Achu Akka: -10000 (-100 advance)
    // Amma: -463000 (-4630 advance)
    // Sum of advances: 523000 (₹ 5,230 "You will give")
    // Sum of receivables: ₹ 0 ("You will get")
    const balances = [
      { netBalanceMinor: -50000 },
      { netBalanceMinor: -10000 },
      { netBalanceMinor: -463000 },
    ];

    const agg = calculateCustomersAggregateSummary(balances);
    assert.equal(agg.totalYouWillGiveMinor, 523000); // ₹ 5,230 (advances we owe customers)
    assert.equal(agg.totalYouWillGetMinor, 0); // ₹ 0
    assert.equal(agg.netReceivableMinor, -523000);
  });

  it('calculates customer aggregate summary with mixed debts and advances', () => {
    const balances = [
      { netBalanceMinor: 150000 }, // +1500 receivable
      { netBalanceMinor: -40000 }, // -400 advance
      { netBalanceMinor: 25000 }, // +250 receivable
      { netBalanceMinor: 0 },
    ];

    const agg = calculateCustomersAggregateSummary(balances);
    assert.equal(agg.totalYouWillGiveMinor, 40000); // ₹ 400
    assert.equal(agg.totalYouWillGetMinor, 175000); // ₹ 1,750
    assert.equal(agg.netReceivableMinor, 135000);
  });

  it('formats relative recency correctly across time horizons', () => {
    const now = new Date('2026-11-19T12:00:00Z');

    assert.equal(formatRelativeRecency('2026-11-19T08:00:00Z', now), 'Today');
    assert.equal(formatRelativeRecency('2026-11-18T15:00:00Z', now), 'Yesterday');
    assert.equal(formatRelativeRecency('2026-11-17T12:00:00Z', now), '2 days ago');
    assert.equal(formatRelativeRecency('2026-11-10T12:00:00Z', now), '9 days ago');
    assert.equal(formatRelativeRecency('2026-11-07T12:00:00Z', now), '12 days ago');
    assert.equal(formatRelativeRecency('2026-11-05T12:00:00Z', now), '2 weeks ago');
    assert.equal(formatRelativeRecency('2026-10-29T12:00:00Z', now), '3 weeks ago');
    assert.equal(formatRelativeRecency('2026-10-10T12:00:00Z', now), '1 month ago');
    assert.equal(formatRelativeRecency('2025-11-10T12:00:00Z', now), '1 year ago');
    assert.equal(formatRelativeRecency(null, now), '');
    assert.equal(formatRelativeRecency('', now), '');
    assert.equal(formatRelativeRecency('invalid-date', now), '');
  });
});
