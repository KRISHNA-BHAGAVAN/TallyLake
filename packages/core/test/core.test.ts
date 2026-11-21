import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  rupeesToPaise,
  paiseToRupees,
  formatINR,
  calculateCustomerBalance,
  calculateRunningBalances,
  calculateParentConsolidatedSummary,
  validateHierarchyAssignment,
  allocatePaymentOldestFirst,
  validateManualAllocations,
  computeInvoiceTotals,
  buildReminderMessage,
  buildWhatsAppUrl,
  buildSmsUrl,
} from '../src/index';
import type { LedgerEntry } from '@tally-lake/contracts';

describe('Currency & Paise Calculations', () => {
  it('converts between rupees and paise correctly', () => {
    assert.equal(rupeesToPaise(100), 10000);
    assert.equal(rupeesToPaise(12.5), 1250);
    assert.equal(paiseToRupees(1250), 12.5);
  });

  it('formats INR correctly with symbol', () => {
    const formatted = formatINR(10000000); // 1,00,000.00
    assert.match(formatted, /1,00,000\.00/);
  });
});

describe('Ledger & Balance Calculations', () => {
  it('calculates customer balance using receivable formula', () => {
    // Opening ₹1,000 (100000 paise) + Gave ₹500 (50000) - Got ₹700 (70000) = ₹800 (80000)
    const entries: LedgerEntry[] = [
      {
        id: '1',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'OPENING_BALANCE',
        amountMinor: 100000,
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00Z',
        dueDate: null,
        description: 'Opening',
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
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-11-02T00:00:00Z',
        dueDate: null,
        description: 'Credit sale',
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
      {
        id: '3',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GOT',
        amountMinor: 70000,
        currency: 'INR',
        occurredAt: '2026-11-03T00:00:00Z',
        dueDate: null,
        description: 'Payment',
        paymentMethod: 'CASH',
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-03T00:00:00Z',
        updatedAt: '2026-11-03T00:00:00Z',
      },
    ];

    const result = calculateCustomerBalance(entries);
    assert.equal(result.openingBalanceMinor, 100000);
    assert.equal(result.openingReceivableMinor, 100000);
    assert.equal(result.openingAdvanceMinor, 0);
    assert.equal(result.totalGaveMinor, 50000);
    assert.equal(result.totalGotMinor, 70000);
    assert.equal(result.netBalanceMinor, 80000);
    assert.equal(result.balanceType, 'RECEIVABLE');
  });

  it('calculates customer balance correctly when opening balance is an advance (YOU_GOT)', () => {
    // Opening Advance ₹1,000 (-100000) + Gave ₹400 (+40000) - Got ₹100 (-10000) = -₹700 (-70000 advance)
    const entries: LedgerEntry[] = [
      {
        id: '1',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GOT',
        amountMinor: 100000,
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00Z',
        dueDate: null,
        description: 'Opening advance',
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
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 40000,
        currency: 'INR',
        occurredAt: '2026-11-02T00:00:00Z',
        dueDate: null,
        description: 'Goods sold',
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
      {
        id: '3',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GOT',
        amountMinor: 10000,
        currency: 'INR',
        occurredAt: '2026-11-03T00:00:00Z',
        dueDate: null,
        description: 'Partial payment',
        paymentMethod: 'UPI',
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-03T00:00:00Z',
        updatedAt: '2026-11-03T00:00:00Z',
      },
    ];

    const result = calculateCustomerBalance(entries);
    assert.equal(result.openingBalanceMinor, -100000);
    assert.equal(result.openingReceivableMinor, 0);
    assert.equal(result.openingAdvanceMinor, 100000);
    assert.equal(result.totalGaveMinor, 40000);
    assert.equal(result.totalGotMinor, 10000);
    assert.equal(result.netBalanceMinor, -70000);
    assert.equal(result.balanceType, 'ADVANCE');
  });

  it('correctly transitions balance from advance to receivable as debits accumulate', () => {
    // Opening Advance ₹500 (-50000) + Gave ₹1,500 (+150000) = ₹1,000 (+100000 receivable)
    const entries: LedgerEntry[] = [
      {
        id: '1',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GOT',
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00Z',
        dueDate: null,
        description: 'Advance deposit',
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
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 150000,
        currency: 'INR',
        occurredAt: '2026-11-02T00:00:00Z',
        dueDate: null,
        description: 'Bulk delivery',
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

    const result = calculateCustomerBalance(entries);
    assert.equal(result.openingBalanceMinor, -50000);
    assert.equal(result.openingReceivableMinor, 0);
    assert.equal(result.openingAdvanceMinor, 50000);
    assert.equal(result.totalGaveMinor, 150000);
    assert.equal(result.netBalanceMinor, 100000);
    assert.equal(result.balanceType, 'RECEIVABLE');
  });

  it('excludes reversed entries from balance calculation', () => {
    const entries: LedgerEntry[] = [
      {
        id: '1',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00Z',
        dueDate: null,
        description: 'Mistaken entry',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'REVERSED',
        reversalOfId: null,
        reversalReason: 'Duplicate',
        createdByUserId: null,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
    ];

    const result = calculateCustomerBalance(entries);
    assert.equal(result.netBalanceMinor, 0);
    assert.equal(result.balanceType, 'SETTLED');
  });

  it('computes chronological running balances with opening advance and debt', () => {
    const entries: LedgerEntry[] = [
      {
        id: '1',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GOT',
        amountMinor: 100000,
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00Z',
        dueDate: null,
        description: 'Advance',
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
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 40000,
        currency: 'INR',
        occurredAt: '2026-11-02T00:00:00Z',
        dueDate: null,
        description: 'Sale 1',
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
      {
        id: '3',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 80000,
        currency: 'INR',
        occurredAt: '2026-11-03T00:00:00Z',
        dueDate: null,
        description: 'Sale 2',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-03T00:00:00Z',
        updatedAt: '2026-11-03T00:00:00Z',
      },
      {
        id: '4',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GOT',
        amountMinor: 20000,
        currency: 'INR',
        occurredAt: '2026-11-04T00:00:00Z',
        dueDate: null,
        description: 'Final payment',
        paymentMethod: 'CASH',
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-04T00:00:00Z',
        updatedAt: '2026-11-04T00:00:00Z',
      },
    ];

    const running = calculateRunningBalances(entries);
    assert.equal(running[0]?.runningBalanceMinor, -100000); // After advance: -1,000
    assert.equal(running[1]?.runningBalanceMinor, -60000); // After sale 1 (+400): -600
    assert.equal(running[2]?.runningBalanceMinor, 20000); // After sale 2 (+800): +200
    assert.equal(running[3]?.runningBalanceMinor, 0); // After payment (-200): 0 settled
  });

  it('ignores reversed opening balances in running balances', () => {
    const entries: LedgerEntry[] = [
      {
        id: '1',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GOT',
        amountMinor: 100000,
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00Z',
        dueDate: null,
        description: 'Cancelled advance',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'REVERSED',
        reversalOfId: null,
        reversalReason: 'Mistake',
        createdByUserId: null,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
      {
        id: '2',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 30000,
        currency: 'INR',
        occurredAt: '2026-11-02T00:00:00Z',
        dueDate: null,
        description: 'Sale',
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

    const running = calculateRunningBalances(entries);
    assert.equal(running[0]?.runningBalanceMinor, 0);
    assert.equal(running[1]?.runningBalanceMinor, 30000);
  });

  it('computes chronological running balances', () => {
    const entries: LedgerEntry[] = [
      {
        id: '2',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GOT',
        amountMinor: 30000,
        currency: 'INR',
        occurredAt: '2026-11-02T00:00:00Z',
        dueDate: null,
        description: 'Payment',
        paymentMethod: 'CASH',
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-02T00:00:00Z',
        updatedAt: '2026-11-02T00:00:00Z',
      },
      {
        id: '1',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00Z',
        dueDate: null,
        description: 'Credit',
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
    ];

    const running = calculateRunningBalances(entries);
    assert.equal(running[0]?.amountMinor, 50000);
    assert.equal(running[0]?.runningBalanceMinor, 50000);
    assert.equal(running[1]?.amountMinor, 30000);
    assert.equal(running[1]?.runningBalanceMinor, 20000);
  });
});

describe('Parent & Sub-Customer Architecture', () => {
  it('calculates gross combined outstanding and net consolidated due correctly', () => {
    // ABC Enterprises (Parent) owns ₹1,000 (100000 paise)
    // Branch 1: ₹5,000 (500000)
    // Branch 2: ₹3,000 (300000)
    // Branch 3: ₹2,000 (200000)
    // Gross = ₹11,000 (1100000)
    // Unallocated parent payment credit = ₹7,000 (700000)
    // Net consolidated due = ₹4,000 (400000)
    const summary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: 100000,
      subCustomers: [
        { customerId: 'b1', name: 'Branch 1', outstandingBalanceMinor: 500000 },
        { customerId: 'b2', name: 'Branch 2', outstandingBalanceMinor: 300000 },
        { customerId: 'b3', name: 'Branch 3', outstandingBalanceMinor: 200000 },
      ],
      unallocatedCreditsMinor: 700000,
    });

    assert.equal(summary.subCustomersGrossOutstandingMinor, 1000000);
    assert.equal(summary.grossConsolidatedOutstandingMinor, 1100000);
    assert.equal(summary.unallocatedCreditsMinor, 700000);
    assert.equal(summary.netConsolidatedDueMinor, 400000);
    assert.equal(summary.netConsolidatedAdvanceMinor, 0);
    assert.equal(summary.balanceType, 'RECEIVABLE');
  });

  it('preserves signed negative net consolidated due when unallocated credits exceed debt', () => {
    const summary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: 100000,
      subCustomers: [{ customerId: 'b1', name: 'Branch 1', outstandingBalanceMinor: 200000 }],
      unallocatedCreditsMinor: 500000,
    });

    assert.equal(summary.grossConsolidatedOutstandingMinor, 300000);
    assert.equal(summary.unallocatedCreditsMinor, 500000);
    assert.equal(summary.netConsolidatedDueMinor, -200000);
    assert.equal(summary.netConsolidatedAdvanceMinor, 200000);
    assert.equal(summary.balanceType, 'ADVANCE');
  });

  it('marks consolidated summary as SETTLED when gross outstanding exactly equals unallocated credits', () => {
    const summary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: 300000,
      subCustomers: [],
      unallocatedCreditsMinor: 300000,
    });

    assert.equal(summary.netConsolidatedDueMinor, 0);
    assert.equal(summary.netConsolidatedAdvanceMinor, 0);
    assert.equal(summary.balanceType, 'SETTLED');
  });

  it('supports direct subCustomerBalancesMinor array and parentBalanceMinor alias', () => {
    const summary = calculateParentConsolidatedSummary({
      parentBalanceMinor: 200000,
      subCustomerBalancesMinor: [100000, 300000],
      unallocatedCreditsMinor: 150000,
    });

    assert.equal(summary.grossConsolidatedOutstandingMinor, 600000);
    assert.equal(summary.netConsolidatedDueMinor, 450000);
    assert.equal(summary.netConsolidatedAdvanceMinor, 0);
    assert.equal(summary.balanceType, 'RECEIVABLE');
  });

  it('validates hierarchy rules strictly', () => {
    // 1. Self parenting rejected
    const selfTest = validateHierarchyAssignment({
      customer: { id: 'c1', businessId: 'b1' },
      targetParent: { id: 'c1', businessId: 'b1' },
      existingSubCustomersOfCustomer: [],
    });
    assert.equal(selfTest.valid, false);

    // 2. Cross tenant rejected
    const crossTenant = validateHierarchyAssignment({
      customer: { id: 'c1', businessId: 'b1' },
      targetParent: { id: 'p1', businessId: 'b2' },
      existingSubCustomersOfCustomer: [],
    });
    assert.equal(crossTenant.valid, false);

    // 3. Target parent cannot be a sub-customer (only 1-level hierarchy)
    const deepHierarchy = validateHierarchyAssignment({
      customer: { id: 'c1', businessId: 'b1' },
      targetParent: { id: 'p1', businessId: 'b1', parentCustomerId: 'grandparent' },
      existingSubCustomersOfCustomer: [],
    });
    assert.equal(deepHierarchy.valid, false);

    // 4. Customer having sub-customers cannot be converted
    const hasChildren = validateHierarchyAssignment({
      customer: { id: 'c1', businessId: 'b1' },
      targetParent: { id: 'p1', businessId: 'b1' },
      existingSubCustomersOfCustomer: [{ id: 'sub1', businessId: 'b1' }],
    });
    assert.equal(hasChildren.valid, false);

    // 5. Valid top-level parent accepted
    const valid = validateHierarchyAssignment({
      customer: { id: 'c1', businessId: 'b1' },
      targetParent: { id: 'p1', businessId: 'b1', parentCustomerId: null },
      existingSubCustomersOfCustomer: [],
    });
    assert.equal(valid.valid, true);
  });

  it('rejects archived target parent in validateHierarchyAssignment', () => {
    const res = validateHierarchyAssignment({
      customer: { id: 'c1', businessId: 'b1' },
      targetParent: { id: 'p1', businessId: 'b1', parentCustomerId: null, isArchived: true },
      existingSubCustomersOfCustomer: [],
    });
    assert.equal(res.valid, false);
    assert.match(res.error!, /archived/);
  });

  it('safely handles omitted existingSubCustomersOfCustomer', () => {
    const res = validateHierarchyAssignment({
      customer: { id: 'c1', businessId: 'b1' },
      targetParent: { id: 'p1', businessId: 'b1', parentCustomerId: null },
    });
    assert.equal(res.valid, true);
  });

  it('rejects empty or mismatched businessId in validateHierarchyAssignment', () => {
    const emptyBusiness = validateHierarchyAssignment({
      customer: { id: 'c1', businessId: '' },
      targetParent: { id: 'p1', businessId: '' },
    });
    assert.equal(emptyBusiness.valid, false);
  });
});

describe('Payment Allocation Algorithms', () => {
  it('allocates payment using oldest-outstanding-first order', () => {
    // Outstanding items:
    // Branch 2: ₹3,000 (oldest: 2026-10-01)
    // Branch 1: ₹5,000 (next: 2026-10-10)
    // Branch 3: ₹2,000 (newest: 2026-10-20)
    // Payment: ₹7,000
    // Expected allocation:
    // Branch 2: ₹3,000 (fully paid)
    // Branch 1: ₹4,000 (partially paid, remaining ₹1,000)
    // Branch 3: ₹0
    // Remaining unallocated: ₹0
    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 700000,
      outstandingItems: [
        { id: '1', subCustomerId: 'b1', dueOrOccurredDate: '2026-10-10', outstandingMinor: 500000 },
        { id: '2', subCustomerId: 'b2', dueOrOccurredDate: '2026-10-01', outstandingMinor: 300000 },
        { id: '3', subCustomerId: 'b3', dueOrOccurredDate: '2026-10-20', outstandingMinor: 200000 },
      ],
    });

    assert.equal(result.totalAllocatedMinor, 700000);
    assert.equal(result.remainingUnallocatedMinor, 0);

    const b2Alloc = result.allocations.find((a) => a.subCustomerId === 'b2');
    const b1Alloc = result.allocations.find((a) => a.subCustomerId === 'b1');
    assert.equal(b2Alloc?.amountMinor, 300000);
    assert.equal(b1Alloc?.amountMinor, 400000);
  });

  it('allocates payment exceeding total debts and tracks remaining credit', () => {
    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 100000,
      outstandingItems: [
        { id: '1', subCustomerId: 'b1', dueOrOccurredDate: '2026-10-01', outstandingMinor: 30000 },
      ],
    });

    assert.equal(result.totalAllocatedMinor, 30000);
    assert.equal(result.remainingUnallocatedMinor, 70000);
    assert.equal(result.allocations.length, 1);
    assert.equal(result.allocations[0]?.amountMinor, 30000);
    assert.equal(result.totalAllocatedMinor + result.remainingUnallocatedMinor, 100000);
  });

  it('partially allocates payment when payment is less than first debt', () => {
    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 20000,
      outstandingItems: [
        { id: '1', subCustomerId: 'b1', dueOrOccurredDate: '2026-10-01', outstandingMinor: 50000 },
        { id: '2', subCustomerId: 'b2', dueOrOccurredDate: '2026-10-05', outstandingMinor: 30000 },
      ],
    });

    assert.equal(result.totalAllocatedMinor, 20000);
    assert.equal(result.remainingUnallocatedMinor, 0);
    assert.equal(result.allocations.length, 1);
    assert.equal(result.allocations[0]?.subCustomerId, 'b1');
    assert.equal(result.allocations[0]?.amountMinor, 20000);
  });

  it('partially allocates payment spanning multiple debts', () => {
    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 50000,
      outstandingItems: [
        { id: '1', subCustomerId: 'b1', dueOrOccurredDate: '2026-10-01', outstandingMinor: 30000 },
        { id: '2', subCustomerId: 'b2', dueOrOccurredDate: '2026-10-05', outstandingMinor: 40000 },
        { id: '3', subCustomerId: 'b3', dueOrOccurredDate: '2026-10-10', outstandingMinor: 50000 },
      ],
    });

    assert.equal(result.totalAllocatedMinor, 50000);
    assert.equal(result.remainingUnallocatedMinor, 0);
    assert.equal(result.allocations.length, 2);
    const b1 = result.allocations.find((a) => a.subCustomerId === 'b1');
    const b2 = result.allocations.find((a) => a.subCustomerId === 'b2');
    const b3 = result.allocations.find((a) => a.subCustomerId === 'b3');
    assert.equal(b1?.amountMinor, 30000); // Fully paid
    assert.equal(b2?.amountMinor, 20000); // Partially paid
    assert.equal(b3, undefined); // Unpaid
  });

  it('uses deterministic tie-breaker on identical dates and handles NaN dates', () => {
    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 25000,
      outstandingItems: [
        {
          id: 'item-b',
          subCustomerId: 'b2',
          dueOrOccurredDate: '2026-10-01',
          outstandingMinor: 20000,
        },
        {
          id: 'item-a',
          subCustomerId: 'b1',
          dueOrOccurredDate: '2026-10-01',
          outstandingMinor: 20000,
        },
        {
          id: 'item-c',
          subCustomerId: 'b3',
          dueOrOccurredDate: 'not-a-date',
          outstandingMinor: 10000,
        },
      ],
    });

    // NaN dates fallback to epoch 0, so item-c is evaluated first
    // Then on 2026-10-01, item-a ('item-a' < 'item-b') gets remaining
    const b3 = result.allocations.find((a) => a.subCustomerId === 'b3');
    const b1 = result.allocations.find((a) => a.subCustomerId === 'b1');
    assert.equal(b3?.amountMinor, 10000);
    assert.equal(b1?.amountMinor, 15000);
    assert.equal(result.totalAllocatedMinor, 25000);
    assert.equal(result.remainingUnallocatedMinor, 0);
  });

  it('aggregates multiple debt items for the same subCustomerId', () => {
    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 35000,
      outstandingItems: [
        { id: '1', subCustomerId: 's1', dueOrOccurredDate: '2026-10-01', outstandingMinor: 20000 },
        { id: '2', subCustomerId: 's1', dueOrOccurredDate: '2026-10-15', outstandingMinor: 20000 },
      ],
    });

    assert.equal(result.allocations.length, 1);
    assert.equal(result.allocations[0]?.subCustomerId, 's1');
    assert.equal(result.allocations[0]?.amountMinor, 35000);
    assert.equal(result.totalAllocatedMinor, 35000);
    assert.equal(result.remainingUnallocatedMinor, 0);
  });

  it('handles empty debt items array', () => {
    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 50000,
      outstandingItems: [],
    });

    assert.equal(result.totalAllocatedMinor, 0);
    assert.equal(result.remainingUnallocatedMinor, 50000);
    assert.equal(result.allocations.length, 0);
  });

  it('handles zero payment amount', () => {
    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 0,
      outstandingItems: [
        { id: '1', subCustomerId: 'b1', dueOrOccurredDate: '2026-10-01', outstandingMinor: 50000 },
      ],
    });

    assert.equal(result.totalAllocatedMinor, 0);
    assert.equal(result.remainingUnallocatedMinor, 0);
    assert.equal(result.allocations.length, 0);
  });

  it('throws error on negative or non-integer payment amounts', () => {
    assert.throws(
      () =>
        allocatePaymentOldestFirst({
          paymentAmountMinor: -5000,
          outstandingItems: [],
        }),
      /non-negative integer/
    );

    assert.throws(
      () =>
        allocatePaymentOldestFirst({
          paymentAmountMinor: 100.5,
          outstandingItems: [],
        }),
      /non-negative integer/
    );

    assert.throws(
      () =>
        allocatePaymentOldestFirst({
          paymentAmountMinor: NaN,
          outstandingItems: [],
        }),
      /non-negative integer/
    );
  });

  it('ignores debt items with zero or negative outstanding balances', () => {
    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 50000,
      outstandingItems: [
        { id: '1', subCustomerId: 'b1', dueOrOccurredDate: '2026-10-01', outstandingMinor: 0 },
        { id: '2', subCustomerId: 'b2', dueOrOccurredDate: '2026-10-02', outstandingMinor: -10000 },
        { id: '3', subCustomerId: 'b3', dueOrOccurredDate: '2026-10-03', outstandingMinor: 20000 },
      ],
    });

    assert.equal(result.allocations.length, 1);
    assert.equal(result.allocations[0]?.subCustomerId, 'b3');
    assert.equal(result.allocations[0]?.amountMinor, 20000);
    assert.equal(result.totalAllocatedMinor, 20000);
    assert.equal(result.remainingUnallocatedMinor, 30000);
  });

  it('maintains conservation invariant across various payments and debts', () => {
    const testCases = [0, 1, 999, 10000, 500000, 10000000];
    const items = [
      { id: '1', subCustomerId: 'b1', dueOrOccurredDate: '2026-10-01', outstandingMinor: 30000 },
      { id: '2', subCustomerId: 'b2', dueOrOccurredDate: '2026-10-05', outstandingMinor: 70000 },
    ];

    for (const payment of testCases) {
      const res = allocatePaymentOldestFirst({
        paymentAmountMinor: payment,
        outstandingItems: items,
      });
      assert.equal(res.totalAllocatedMinor + res.remainingUnallocatedMinor, payment);
    }
  });

  it('validates manual allocations against payment amount', () => {
    const dues = new Map([
      ['b1', 500000],
      ['b2', 300000],
    ]);

    // Exceeding payment amount rejected
    const overAlloc = validateManualAllocations({
      paymentAmountMinor: 700000,
      alreadyAllocatedMinor: 0,
      newAllocations: [
        { subCustomerId: 'b1', amountMinor: 500000 },
        { subCustomerId: 'b2', amountMinor: 300000 }, // sum 800000 > 700000
      ],
      subCustomerOutstandings: dues,
    });
    assert.equal(overAlloc.valid, false);

    // Valid allocation accepted
    const validAlloc = validateManualAllocations({
      paymentAmountMinor: 700000,
      alreadyAllocatedMinor: 0,
      newAllocations: [
        { subCustomerId: 'b1', amountMinor: 400000 },
        { subCustomerId: 'b2', amountMinor: 200000 },
      ],
      subCustomerOutstandings: dues,
    });
    assert.equal(validAlloc.valid, true);
  });

  it('rejects duplicate subCustomerId allocations that exceed balance in aggregate', () => {
    const dues = new Map([['s1', 50000]]);

    // Two allocations of ₹400 each to 's1' (sum ₹800 > due ₹500)
    const res = validateManualAllocations({
      paymentAmountMinor: 100000,
      alreadyAllocatedMinor: 0,
      newAllocations: [
        { subCustomerId: 's1', amountMinor: 40000 },
        { subCustomerId: 's1', amountMinor: 40000 },
      ],
      subCustomerOutstandings: dues,
    });

    assert.equal(res.valid, false);
    assert.match(res.error!, /Cannot allocate more than sub-customer outstanding balance/);
  });

  it('rejects non-finite, non-integer, zero, and negative manual allocation amounts', () => {
    const dues = new Map([['s1', 50000]]);

    assert.equal(
      validateManualAllocations({
        paymentAmountMinor: 50000,
        alreadyAllocatedMinor: 0,
        newAllocations: [{ subCustomerId: 's1', amountMinor: NaN }],
        subCustomerOutstandings: dues,
      }).valid,
      false
    );

    assert.equal(
      validateManualAllocations({
        paymentAmountMinor: 50000,
        alreadyAllocatedMinor: 0,
        newAllocations: [{ subCustomerId: 's1', amountMinor: 0 }],
        subCustomerOutstandings: dues,
      }).valid,
      false
    );

    assert.equal(
      validateManualAllocations({
        paymentAmountMinor: 50000,
        alreadyAllocatedMinor: 0,
        newAllocations: [{ subCustomerId: 's1', amountMinor: -500 }],
        subCustomerOutstandings: dues,
      }).valid,
      false
    );

    assert.equal(
      validateManualAllocations({
        paymentAmountMinor: 50000,
        alreadyAllocatedMinor: 0,
        newAllocations: [{ subCustomerId: 's1', amountMinor: 100.5 }],
        subCustomerOutstandings: dues,
      }).valid,
      false
    );
  });

  it('rejects manual allocation for sub-customer not present in dues map', () => {
    const dues = new Map([['s1', 50000]]);

    const res = validateManualAllocations({
      paymentAmountMinor: 50000,
      alreadyAllocatedMinor: 0,
      newAllocations: [{ subCustomerId: 'unknown_sub', amountMinor: 10000 }],
      subCustomerOutstandings: dues,
    });

    assert.equal(res.valid, false);
  });

  it('validates partial manual allocation leaving unallocated amount', () => {
    const dues = new Map([
      ['s1', 50000],
      ['s2', 40000],
    ]);

    const res = validateManualAllocations({
      paymentAmountMinor: 100000,
      alreadyAllocatedMinor: 20000,
      newAllocations: [
        { subCustomerId: 's1', amountMinor: 30000 },
        { subCustomerId: 's2', amountMinor: 20000 },
      ], // total allocated = 20000 + 50000 = 70000 <= 100000
      subCustomerOutstandings: dues,
    });

    assert.equal(res.valid, true);
  });
});

describe('Invoice Math & Reminders', () => {
  it('computes invoice subtotal, taxes and grand total accurately', () => {
    const totals = computeInvoiceTotals([
      {
        quantity: 2,
        unitPriceMinor: 50000, // ₹500
        discountMinor: 10000, // ₹100 discount -> taxable ₹900 (90000)
        taxRatePercent: 18, // 18% of 900 = 162 (16200) -> line total 1062 (106200)
      },
    ]);

    assert.equal(totals.subtotalMinor, 100000);
    assert.equal(totals.discountTotalMinor, 10000);
    assert.equal(totals.taxTotalMinor, 16200);
    assert.equal(totals.grandTotalMinor, 106200);
  });

  it('generates WhatsApp and SMS deep links correctly', () => {
    const msg = buildReminderMessage({
      businessName: 'Sri Krishna Enterprises',
      customerName: 'Anil Kumar',
      amountMinor: 500000,
      dueDate: '2026-11-20',
      upiId: 'test@upi',
      locale: 'te',
    });

    assert.match(msg, /నమస్కారం Anil Kumar గారు/);
    assert.match(msg, /₹5,000\.00/);

    const waUrl = buildWhatsAppUrl('9876543210', msg);
    assert.match(waUrl, /https:\/\/wa\.me\/919876543210\?text=/);

    const smsUrl = buildSmsUrl('9876543210', msg);
    assert.match(smsUrl, /sms:9876543210\?body=/);
  });
});

import './allocation.adversarial.test';
import './supplier-ledger.test';
import './supplier-ledger.adversarial.test';
import './conversion.test';
import './address.test';
import './calculator.test';
import './report.test';
import './reminders.test';
