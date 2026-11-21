import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  toDateString,
  getDateRangeForPreset,
  filterReportEntries,
  calculateReportSummary,
} from '../src/report';
import type { LedgerEntry, SupplierLedgerEntry } from '@tally-lake/contracts';

describe('Feature F43: Report Date Presets & Date Formatting', () => {
  it('formats Date instances to YYYY-MM-DD correctly', () => {
    const d = new Date(2026, 10, 9); // 9 Nov 2026
    assert.equal(toDateString(d), '2026-11-09');

    const d2 = new Date(2026, 0, 1); // 1 Jan 2026
    assert.equal(toDateString(d2), '2026-01-01');
  });

  it('computes correct date range for ALL preset', () => {
    const range = getDateRangeForPreset('ALL');
    assert.equal(range.startDate, null);
    assert.equal(range.endDate, null);
  });

  it('computes correct date range for TODAY and SINGLE_DATE', () => {
    const refDate = new Date(2026, 10, 9); // Monday 9 Nov 2026
    const todayRange = getDateRangeForPreset('TODAY', refDate);
    assert.equal(todayRange.startDate, '2026-11-09');
    assert.equal(todayRange.endDate, '2026-11-09');

    const singleRange = getDateRangeForPreset('SINGLE_DATE', refDate);
    assert.equal(singleRange.startDate, '2026-11-09');
    assert.equal(singleRange.endDate, '2026-11-09');
  });

  it('computes correct date range for THIS_WEEK (Monday to Sunday)', () => {
    // 9 Nov 2026 is Monday
    const mondayRef = new Date(2026, 10, 9);
    const rangeMonday = getDateRangeForPreset('THIS_WEEK', mondayRef);
    assert.equal(rangeMonday.startDate, '2026-11-09');
    assert.equal(rangeMonday.endDate, '2026-11-15');

    // 12 Nov 2026 is Thursday
    const thursdayRef = new Date(2026, 10, 12);
    const rangeThurs = getDateRangeForPreset('THIS_WEEK', thursdayRef);
    assert.equal(rangeThurs.startDate, '2026-11-09');
    assert.equal(rangeThurs.endDate, '2026-11-15');

    // 15 Nov 2026 is Sunday
    const sundayRef = new Date(2026, 10, 15);
    const rangeSun = getDateRangeForPreset('THIS_WEEK', sundayRef);
    assert.equal(rangeSun.startDate, '2026-11-09');
    assert.equal(rangeSun.endDate, '2026-11-15');
  });

  it('computes correct date range for THIS_MONTH', () => {
    const midNov = new Date(2026, 10, 15);
    const range = getDateRangeForPreset('THIS_MONTH', midNov);
    assert.equal(range.startDate, '2026-11-01');
    assert.equal(range.endDate, '2026-11-30');

    const febLeapYear = new Date(2028, 1, 10);
    const rangeFeb = getDateRangeForPreset('THIS_MONTH', febLeapYear);
    assert.equal(rangeFeb.startDate, '2028-02-01');
    assert.equal(rangeFeb.endDate, '2028-02-29');
  });

  it('returns nulls for CUSTOM preset', () => {
    const range = getDateRangeForPreset('CUSTOM');
    assert.equal(range.startDate, null);
    assert.equal(range.endDate, null);
  });
});

describe('Feature F43: filterReportEntries', () => {
  const sampleCustomerEntries: LedgerEntry[] = [
    {
      id: 'e1',
      businessId: 'b1',
      customerId: 'c1',
      entryType: 'YOU_GAVE',
      amountMinor: 100000, // 1000 INR
      currency: 'INR',
      occurredAt: '2026-11-09T10:00:00Z',
      dueDate: null,
      description: 'Order #401 Groceries',
      paymentMethod: null,
      reference: 'INV-401',
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-09T10:00:00Z',
      updatedAt: '2026-11-09T10:00:00Z',
    },
    {
      id: 'e2',
      businessId: 'b1',
      customerId: 'c1',
      entryType: 'YOU_GOT',
      amountMinor: 12000, // 120 INR
      currency: 'INR',
      occurredAt: '2026-11-09T14:00:00Z',
      dueDate: null,
      description: 'UPI Received',
      paymentMethod: 'UPI',
      reference: 'UPI-992',
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-09T14:00:00Z',
      updatedAt: '2026-11-09T14:00:00Z',
    },
    {
      id: 'e3',
      businessId: 'b1',
      customerId: 'c1',
      entryType: 'YOU_GAVE',
      amountMinor: 50000, // 500 INR
      currency: 'INR',
      occurredAt: '2026-11-01T08:00:00Z',
      dueDate: null,
      description: 'Past item',
      paymentMethod: null,
      reference: null,
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-01T08:00:00Z',
      updatedAt: '2026-11-01T08:00:00Z',
    },
    {
      id: 'e4',
      businessId: 'b1',
      customerId: 'c1',
      entryType: 'YOU_GAVE',
      amountMinor: 25000,
      currency: 'INR',
      occurredAt: '2026-11-09T11:00:00Z',
      dueDate: null,
      description: 'Cancelled entry',
      paymentMethod: null,
      reference: null,
      attachmentUri: null,
      status: 'REVERSED',
      reversalOfId: null,
      reversalReason: 'Mistake',
      createdByUserId: null,
      createdAt: '2026-11-09T11:00:00Z',
      updatedAt: '2026-11-09T11:00:00Z',
    },
  ];

  it('filters out REVERSED entries automatically', () => {
    const filtered = filterReportEntries(
      sampleCustomerEntries,
      { datePreset: 'ALL', entryType: 'ALL' },
      'CUSTOMER'
    );
    assert.equal(filtered.length, 3);
    assert.ok(filtered.every((e) => e.status !== 'REVERSED'));
  });

  it('filters entries strictly by date boundaries', () => {
    const filtered = filterReportEntries(
      sampleCustomerEntries,
      {
        datePreset: 'SINGLE_DATE',
        startDate: '2026-11-09',
        endDate: '2026-11-09',
        entryType: 'ALL',
      },
      'CUSTOMER'
    );
    assert.equal(filtered.length, 2);
    assert.deepEqual(
      filtered.map((e) => e.id),
      ['e1', 'e2']
    );
  });

  it('filters entries strictly by entry type: YOU_GAVE', () => {
    const filtered = filterReportEntries(
      sampleCustomerEntries,
      { datePreset: 'ALL', entryType: 'YOU_GAVE' },
      'CUSTOMER'
    );
    assert.equal(filtered.length, 2);
    assert.ok(filtered.every((e) => e.entryType === 'YOU_GAVE'));
  });

  it('filters entries strictly by entry type: YOU_GOT', () => {
    const filtered = filterReportEntries(
      sampleCustomerEntries,
      { datePreset: 'ALL', entryType: 'YOU_GOT' },
      'CUSTOMER'
    );
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0]?.id, 'e2');
  });

  it('filters entries live by search query matching description, reference, or rupee amount', () => {
    // Search description
    const searchDesc = filterReportEntries(
      sampleCustomerEntries,
      { datePreset: 'ALL', entryType: 'ALL', searchQuery: 'groceries' },
      'CUSTOMER'
    );
    assert.equal(searchDesc.length, 1);
    assert.equal(searchDesc[0]?.id, 'e1');

    // Search reference
    const searchRef = filterReportEntries(
      sampleCustomerEntries,
      { datePreset: 'ALL', entryType: 'ALL', searchQuery: 'UPI-992' },
      'CUSTOMER'
    );
    assert.equal(searchRef.length, 1);
    assert.equal(searchRef[0]?.id, 'e2');

    // Search amount (1000)
    const searchAmt = filterReportEntries(
      sampleCustomerEntries,
      { datePreset: 'ALL', entryType: 'ALL', searchQuery: '1000' },
      'CUSTOMER'
    );
    assert.equal(searchAmt.length, 1);
    assert.equal(searchAmt[0]?.id, 'e1');
  });
});

describe('Feature F43: calculateReportSummary', () => {
  it('calculates customer report summary accurately matching supplier_report_option_view.jpeg', () => {
    // You Gave ₹1,000 (100000), You Got ₹120 (12000)
    const entries: LedgerEntry[] = [
      {
        id: '1',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 100000,
        currency: 'INR',
        occurredAt: '2026-11-09T10:00:00Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-09T10:00:00Z',
        updatedAt: '2026-11-09T10:00:00Z',
      },
      {
        id: '2',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GOT',
        amountMinor: 12000,
        currency: 'INR',
        occurredAt: '2026-11-09T12:00:00Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-09T12:00:00Z',
        updatedAt: '2026-11-09T12:00:00Z',
      },
    ];

    const summary = calculateReportSummary(entries, 'CUSTOMER');
    assert.equal(summary.totalDebitMinor, 100000);
    assert.equal(summary.totalCreditMinor, 12000);
    assert.equal(summary.netBalanceMinor, 88000);
    assert.equal(summary.entryCount, 2);
    assert.equal(summary.balanceLabel, 'You will get');
    assert.equal(summary.balanceColorType, 'DEBIT');
  });

  it('calculates supplier report summary accurately: You Gave (advance) vs You Got (payable)', () => {
    const supplierEntries: SupplierLedgerEntry[] = [
      {
        id: 's1',
        businessId: 'b1',
        supplierId: 'sup1',
        entryType: 'YOU_GAVE',
        amountMinor: 100000, // We paid 1000 INR
        currency: 'INR',
        occurredAt: '2026-11-09T10:00:00Z',
        dueDate: null,
        description: 'Advance payment',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-09T10:00:00Z',
        updatedAt: '2026-11-09T10:00:00Z',
      },
      {
        id: 's2',
        businessId: 'b1',
        supplierId: 'sup1',
        entryType: 'YOU_GOT',
        amountMinor: 12000, // Goods received 120 INR
        currency: 'INR',
        occurredAt: '2026-11-09T12:00:00Z',
        dueDate: null,
        description: 'Supplies received',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-09T12:00:00Z',
        updatedAt: '2026-11-09T12:00:00Z',
      },
    ];

    const summary = calculateReportSummary(supplierEntries, 'SUPPLIER');
    assert.equal(summary.totalDebitMinor, 100000);
    assert.equal(summary.totalCreditMinor, 12000);
    assert.equal(summary.netBalanceMinor, 88000);
    assert.equal(summary.entryCount, 2);
    assert.equal(summary.balanceLabel, 'You will get'); // Advance paid
    assert.equal(summary.balanceColorType, 'DEBIT');
  });

  it('handles settled up state (net balance 0)', () => {
    const settledEntries: LedgerEntry[] = [
      {
        id: '1',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-11-09T10:00:00Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-09T10:00:00Z',
        updatedAt: '2026-11-09T10:00:00Z',
      },
      {
        id: '2',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GOT',
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-11-09T12:00:00Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-09T12:00:00Z',
        updatedAt: '2026-11-09T12:00:00Z',
      },
    ];

    const summary = calculateReportSummary(settledEntries, 'CUSTOMER');
    assert.equal(summary.netBalanceMinor, 0);
    assert.equal(summary.balanceLabel, 'Settled up');
    assert.equal(summary.balanceColorType, 'NEUTRAL');
  });
});
