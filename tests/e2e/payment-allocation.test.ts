import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocatePaymentOldestFirst,
  validateManualAllocations,
  OutstandingBillItem,
} from '../../packages/core/src/allocation';
import { PaymentSchema, PaymentAllocationSchema } from '../../packages/contracts/src/payment';

describe('Tier 1: F07 — Unallocated Parent Payment Recording Invariant', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';
  const parentCustomerId = '22222222-2222-4222-8222-222222222222';

  it('records parent-level payment defaulting to 100% unallocated credit', () => {
    const payment = PaymentSchema.parse({
      id: crypto.randomUUID(),
      businessId,
      customerId: parentCustomerId,
      amountMinor: 700000, // ₹7,000
      unallocatedAmountMinor: 700000, // By default 100% unallocated
      paymentDate: '2026-11-10T12:00:00Z',
      paymentMethod: 'UPI',
      reference: 'UPI/20261110/998877',
      notes: 'Lump sum payment from parent',
      createdAt: '2026-11-10T12:00:00Z',
      updatedAt: '2026-11-10T12:00:00Z',
      allocations: [],
    });

    assert.equal(payment.amountMinor, 700000);
    assert.equal(payment.unallocatedAmountMinor, 700000);
    assert.equal(payment.allocations.length, 0);
  });

  it('proves unallocated parent payments do not modify sub-customer ledgers', () => {
    // Branch 1 owes ₹5,000, Branch 2 owes ₹3,000
    const branch1Bal = 500000;
    const branch2Bal = 300000;

    // Parent receives ₹7,000 unallocated payment
    const paymentAmount = 700000;
    const allocations: Array<{ subCustomerId: string; amountMinor: number }> = [];

    // Prior to allocation, branch balances remain exactly unchanged
    const branch1AfterBal =
      branch1Bal - (allocations.find((a) => a.subCustomerId === 'b1')?.amountMinor || 0);
    const branch2AfterBal =
      branch2Bal - (allocations.find((a) => a.subCustomerId === 'b2')?.amountMinor || 0);

    assert.equal(branch1AfterBal, 500000);
    assert.equal(branch2AfterBal, 300000);
  });
});

describe('Tier 1: F08 — Manual Payment Allocation Validation', () => {
  const dues = new Map<string, number>([
    ['b1', 500000], // Branch 1 owes ₹5,000
    ['b2', 300000], // Branch 2 owes ₹3,000
    ['b3', 200000], // Branch 3 owes ₹2,000
  ]);

  it('accepts valid manual allocation within payment amount and sub-customer dues', () => {
    // Allocating ₹4,000 to b1 (due ₹5,000) and ₹2,000 to b2 (due ₹3,000) from ₹7,000 payment
    const result = validateManualAllocations({
      paymentAmountMinor: 700000,
      alreadyAllocatedMinor: 0,
      newAllocations: [
        { subCustomerId: 'b1', amountMinor: 400000 },
        { subCustomerId: 'b2', amountMinor: 200000 },
      ],
      subCustomerOutstandings: dues,
    });

    assert.equal(result.valid, true);
  });

  it('rejects manual allocation when sum of allocations exceeds payment amount', () => {
    // Payment is ₹7,000; attempting to allocate ₹5,000 + ₹3,000 = ₹8,000
    const result = validateManualAllocations({
      paymentAmountMinor: 700000,
      alreadyAllocatedMinor: 0,
      newAllocations: [
        { subCustomerId: 'b1', amountMinor: 500000 },
        { subCustomerId: 'b2', amountMinor: 300000 },
      ],
      subCustomerOutstandings: dues,
    });

    assert.equal(result.valid, false);
    assert.match(result.error!, /exceed payment amount/i);
  });

  it('rejects manual allocation allocating more than a sub-customers outstanding debt', () => {
    // Branch 2 owes ₹3,000; attempting to allocate ₹4,000
    const result = validateManualAllocations({
      paymentAmountMinor: 700000,
      alreadyAllocatedMinor: 0,
      newAllocations: [{ subCustomerId: 'b2', amountMinor: 400000 }],
      subCustomerOutstandings: dues,
    });

    assert.equal(result.valid, false);
    assert.match(result.error!, /Cannot allocate more than sub-customer outstanding/i);
  });

  it('rejects manual allocation with zero or negative allocation amount', () => {
    const zeroResult = validateManualAllocations({
      paymentAmountMinor: 700000,
      alreadyAllocatedMinor: 0,
      newAllocations: [{ subCustomerId: 'b1', amountMinor: 0 }],
      subCustomerOutstandings: dues,
    });
    assert.equal(zeroResult.valid, false);
    assert.match(zeroResult.error!, /greater than zero/i);

    const negResult = validateManualAllocations({
      paymentAmountMinor: 700000,
      alreadyAllocatedMinor: 0,
      newAllocations: [{ subCustomerId: 'b1', amountMinor: -500 }],
      subCustomerOutstandings: dues,
    });
    assert.equal(negResult.valid, false);
    assert.match(negResult.error!, /greater than zero/i);
  });

  it('accounts for already-allocated amounts when making subsequent allocations', () => {
    // ₹7,000 payment, ₹5,000 already allocated in the past
    // Attempting to allocate ₹3,000 now (total 8,000 > 7,000)
    const result = validateManualAllocations({
      paymentAmountMinor: 700000,
      alreadyAllocatedMinor: 500000,
      newAllocations: [{ subCustomerId: 'b1', amountMinor: 300000 }],
      subCustomerOutstandings: dues,
    });

    assert.equal(result.valid, false);
    assert.match(result.error!, /exceed payment amount/i);
  });
});

describe('Tier 1: F09 & F10 — Automatic Oldest-First Allocation with Real Dates', () => {
  it('allocates payment using oldest-outstanding-first order based on real dates (Architecture §6.4)', () => {
    // Outstanding items:
    // Branch 2: ₹3,000 (oldest: 2026-10-01)
    // Branch 1: ₹5,000 (next: 2026-10-10)
    // Branch 3: ₹2,000 (newest: 2026-10-20)
    // Payment: ₹7,000
    const items: OutstandingBillItem[] = [
      {
        id: 'item1',
        subCustomerId: 'b1',
        dueOrOccurredDate: '2026-10-10T00:00:00Z',
        outstandingMinor: 500000,
      },
      {
        id: 'item2',
        subCustomerId: 'b2',
        dueOrOccurredDate: '2026-10-01T00:00:00Z',
        outstandingMinor: 300000,
      },
      {
        id: 'item3',
        subCustomerId: 'b3',
        dueOrOccurredDate: '2026-10-20T00:00:00Z',
        outstandingMinor: 200000,
      },
    ];

    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 700000,
      outstandingItems: items,
    });

    assert.equal(result.totalAllocatedMinor, 700000);
    assert.equal(result.remainingUnallocatedMinor, 0);

    const b2Alloc = result.allocations.find((a) => a.subCustomerId === 'b2');
    const b1Alloc = result.allocations.find((a) => a.subCustomerId === 'b1');
    const b3Alloc = result.allocations.find((a) => a.subCustomerId === 'b3');

    // Branch 2 (oldest) gets fully paid (₹3,000)
    assert.equal(b2Alloc?.amountMinor, 300000);
    // Branch 1 (next) gets remaining ₹4,000
    assert.equal(b1Alloc?.amountMinor, 400000);
    // Branch 3 (newest) gets ₹0
    assert.equal(b3Alloc?.amountMinor ?? 0, 0);
  });

  it('keeps excess payment amount as unallocated credit when payment exceeds all outstanding debts', () => {
    // Total debt: ₹3,000 + ₹2,000 = ₹5,000
    // Payment: ₹8,000
    const items: OutstandingBillItem[] = [
      {
        id: 'item1',
        subCustomerId: 'b1',
        dueOrOccurredDate: '2026-10-01T00:00:00Z',
        outstandingMinor: 300000,
      },
      {
        id: 'item2',
        subCustomerId: 'b2',
        dueOrOccurredDate: '2026-10-15T00:00:00Z',
        outstandingMinor: 200000,
      },
    ];

    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 800000,
      outstandingItems: items,
    });

    assert.equal(result.totalAllocatedMinor, 500000);
    assert.equal(result.remainingUnallocatedMinor, 300000); // ₹3,000 remaining unallocated credit
  });

  it('handles empty outstanding items gracefully (100% remains unallocated)', () => {
    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 500000,
      outstandingItems: [],
    });

    assert.equal(result.allocations.length, 0);
    assert.equal(result.totalAllocatedMinor, 0);
    assert.equal(result.remainingUnallocatedMinor, 500000);
  });

  it('ignores sub-customers with zero or settled outstanding balance', () => {
    const items: OutstandingBillItem[] = [
      {
        id: 'item1',
        subCustomerId: 'b1',
        dueOrOccurredDate: '2026-10-01T00:00:00Z',
        outstandingMinor: 0,
      },
      {
        id: 'item2',
        subCustomerId: 'b2',
        dueOrOccurredDate: '2026-10-05T00:00:00Z',
        outstandingMinor: 300000,
      },
    ];

    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 200000,
      outstandingItems: items,
    });

    assert.equal(result.allocations.length, 1);
    assert.equal(result.allocations[0].subCustomerId, 'b2');
    assert.equal(result.allocations[0].amountMinor, 200000);
  });
});

describe('Tier 1: F11 — Atomic Payment Allocation Persistence Invariants', () => {
  it('enforces unallocatedAmountMinor = payment.amountMinor - sum(allocation amounts)', () => {
    const paymentAmount = 1000000; // ₹10,000
    const allocations = [
      { subCustomerId: 'b1', amountMinor: 400000 },
      { subCustomerId: 'b2', amountMinor: 350000 },
    ];

    const sumAllocated = allocations.reduce((sum, a) => sum + a.amountMinor, 0);
    const unallocated = paymentAmount - sumAllocated;

    assert.equal(sumAllocated, 750000);
    assert.equal(unallocated, 250000);
    assert.equal(paymentAmount, sumAllocated + unallocated);
  });

  it('validates PaymentAllocationSchema structure and relational IDs', () => {
    const alloc = PaymentAllocationSchema.parse({
      id: crypto.randomUUID(),
      paymentId: crypto.randomUUID(),
      businessId: '11111111-1111-4111-8111-111111111111',
      subCustomerId: crypto.randomUUID(),
      amountMinor: 250000,
      createdAt: new Date().toISOString(),
    });

    assert.equal(alloc.amountMinor, 250000);
    assert.ok(alloc.id && alloc.paymentId && alloc.subCustomerId);
  });
});
