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
    assert.equal(result.totalGaveMinor, 50000);
    assert.equal(result.totalGotMinor, 70000);
    assert.equal(result.netBalanceMinor, 80000);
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
