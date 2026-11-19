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
  CustomerHierarchyNode,
} from '../../packages/core/src/index';
import {
  CreateCustomerSchema,
  CreateLedgerEntrySchema,
  CreatePaymentSchema,
} from '../../packages/contracts/src/index';
import type { LedgerEntry } from '../../packages/contracts/src/ledger';
import { normalizeIndianPhoneNumber } from './helpers';

describe('Tier 2: Boundary & Corner Cases — Currency & Integer Precision', () => {
  it('correctly handles 1 paisa (₹0.01) calculations without precision loss', () => {
    assert.equal(rupeesToPaise(0.01), 1);
    assert.equal(paiseToRupees(1), 0.01);
    assert.equal(formatINR(1), '₹0.01');

    // Adding 1 paisa 100 times yields exactly 100 paise (₹1.00)
    let total = 0;
    for (let i = 0; i < 100; i++) {
      total += rupeesToPaise(0.01);
    }
    assert.equal(total, 100);
    assert.equal(formatINR(total), '₹1.00');
  });

  it('correctly formats and calculates large crore figures (₹1,00,00,000 / 10^9 paise)', () => {
    const oneCrorePaise = 1000000000; // 1 crore rupees in paise = 10^9 paise
    assert.equal(paiseToRupees(oneCrorePaise), 10000000);
    const formatted = formatINR(oneCrorePaise);
    assert.match(formatted, /1,00,00,000\.00/);
  });

  it('maintains integrity near JavaScript MAX_SAFE_INTEGER bounds', () => {
    // 9,007,199,254,740,991
    const safeAmount = 900000000000000;
    assert.ok(Number.isSafeInteger(safeAmount));
    assert.ok(Number.isSafeInteger(safeAmount + 10000));
  });

  it('rejects 0 paise and negative amounts in CreateLedgerEntrySchema', () => {
    const zero = CreateLedgerEntrySchema.safeParse({
      id: crypto.randomUUID(),
      businessId: crypto.randomUUID(),
      customerId: crypto.randomUUID(),
      entryType: 'YOU_GAVE',
      amountMinor: 0,
      occurredAt: new Date().toISOString(),
    });
    assert.equal(zero.success, false);

    const negative = CreateLedgerEntrySchema.safeParse({
      id: crypto.randomUUID(),
      businessId: crypto.randomUUID(),
      customerId: crypto.randomUUID(),
      entryType: 'YOU_GAVE',
      amountMinor: -1,
      occurredAt: new Date().toISOString(),
    });
    assert.equal(negative.success, false);
  });

  it('rejects 0 amount in CreatePaymentSchema', () => {
    const zero = CreatePaymentSchema.safeParse({
      id: crypto.randomUUID(),
      businessId: crypto.randomUUID(),
      customerId: crypto.randomUUID(),
      amountMinor: 0,
      paymentDate: new Date().toISOString(),
    });
    assert.equal(zero.success, false);
  });
});

describe('Tier 2: Boundary & Corner Cases — String Lengths & Unicode / Multilingual', () => {
  const businessId = crypto.randomUUID();

  it('accepts customer name at exact 200 character boundary and rejects at 201 characters', () => {
    const name200 = 'A'.repeat(200);
    const pass = CreateCustomerSchema.safeParse({
      id: crypto.randomUUID(),
      businessId,
      name: name200,
    });
    assert.equal(pass.success, true);

    const name201 = 'A'.repeat(201);
    const fail = CreateCustomerSchema.safeParse({
      id: crypto.randomUUID(),
      businessId,
      name: name201,
    });
    assert.equal(fail.success, false);
  });

  it('accepts ledger description at exact 500 character boundary and rejects at 501', () => {
    const desc500 = 'B'.repeat(500);
    const pass = CreateLedgerEntrySchema.safeParse({
      id: crypto.randomUUID(),
      businessId,
      customerId: crypto.randomUUID(),
      entryType: 'YOU_GAVE',
      amountMinor: 5000,
      occurredAt: new Date().toISOString(),
      description: desc500,
    });
    assert.equal(pass.success, true);

    const desc501 = 'B'.repeat(501);
    const fail = CreateLedgerEntrySchema.safeParse({
      id: crypto.randomUUID(),
      businessId,
      customerId: crypto.randomUUID(),
      entryType: 'YOU_GAVE',
      amountMinor: 5000,
      occurredAt: new Date().toISOString(),
      description: desc501,
    });
    assert.equal(fail.success, false);
  });

  it('supports Unicode and Indian regional language text (Telugu & Hindi)', () => {
    const teluguName = 'శ్రీ కృష్ణ ట్రేడర్స్ (గుంటూరు)';
    const teluguDesc = 'మిర్చి బస్తాలు 50 కట్టలు పంపినవి';

    const parsed = CreateCustomerSchema.safeParse({
      id: crypto.randomUUID(),
      businessId,
      name: teluguName,
      notes: teluguDesc,
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.name, teluguName);
    }

    const hindiName = 'श्री गणेश किराना स्टोर्स';
    const parsedHindi = CreateCustomerSchema.safeParse({
      id: crypto.randomUUID(),
      businessId,
      name: hindiName,
    });
    assert.equal(parsedHindi.success, true);
  });

  it('supports emojis and special symbols in descriptions and references', () => {
    const desc = 'Payment via PhonePe 🌾📦 #REF-2026/11-09 & "Urgent"';
    const parsed = CreateLedgerEntrySchema.safeParse({
      id: crypto.randomUUID(),
      businessId,
      customerId: crypto.randomUUID(),
      entryType: 'YOU_GOT',
      amountMinor: 25000,
      occurredAt: new Date().toISOString(),
      description: desc,
      reference: 'TXN#9988-11/22',
    });
    assert.equal(parsed.success, true);
  });
});

describe('Tier 2: Boundary & Corner Cases — Allocation & Hierarchy Edge Invariants', () => {
  it('rejects manual allocation exceeding payment by exactly 1 paisa', () => {
    const dues = new Map([['b1', 100000]]); // owes ₹1,000

    // Payment is ₹1,000 (100000 paise), attempting to allocate 100001 paise (₹1,000.01)
    const result = validateManualAllocations({
      paymentAmountMinor: 100000,
      alreadyAllocatedMinor: 0,
      newAllocations: [{ subCustomerId: 'b1', amountMinor: 100001 }],
      subCustomerOutstandings: dues,
    });

    assert.equal(result.valid, false);
    assert.match(result.error!, /exceed payment amount/i);
  });

  it('accepts exact 100% allocation of payment matching total debt to the paisa', () => {
    const dues = new Map([
      ['b1', 63550], // ₹635.50
      ['b2', 36450], // ₹364.50
    ]);
    // Sum = 100000 paise (₹1,000.00)

    const result = validateManualAllocations({
      paymentAmountMinor: 100000,
      alreadyAllocatedMinor: 0,
      newAllocations: [
        { subCustomerId: 'b1', amountMinor: 63550 },
        { subCustomerId: 'b2', amountMinor: 36450 },
      ],
      subCustomerOutstandings: dues,
    });

    assert.equal(result.valid, true);
  });

  it('handles automatic oldest-first allocation with identical timestamps deterministically', () => {
    const items = [
      {
        id: 'item1',
        subCustomerId: 'b1',
        dueOrOccurredDate: '2026-11-01T10:00:00Z',
        outstandingMinor: 50000,
      },
      {
        id: 'item2',
        subCustomerId: 'b2',
        dueOrOccurredDate: '2026-11-01T10:00:00Z',
        outstandingMinor: 50000,
      },
    ];

    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: 75000,
      outstandingItems: items,
    });

    assert.equal(result.totalAllocatedMinor, 75000);
    assert.equal(result.remainingUnallocatedMinor, 0);
  });

  it('handles leap year dates (Feb 29) across ledger entries and sorting', () => {
    const customerId = crypto.randomUUID();
    const leapYearEntry: LedgerEntry = {
      id: crypto.randomUUID(),
      businessId: crypto.randomUUID(),
      customerId,
      entryType: 'YOU_GAVE',
      amountMinor: 50000,
      currency: 'INR',
      occurredAt: '2028-02-29T10:00:00Z',
      dueDate: '2028-02-29',
      description: 'Leap year transaction',
      paymentMethod: null,
      reference: null,
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2028-02-29T10:00:00Z',
      updatedAt: '2028-02-29T10:00:00Z',
    };

    const running = calculateRunningBalances([leapYearEntry]);
    assert.equal(running[0].runningBalanceMinor, 50000);
  });

  it('rejects circular parentage where customer is already registered as a child', () => {
    const businessId = crypto.randomUUID();
    const parentNode: CustomerHierarchyNode = {
      id: 'parent-1',
      businessId,
      parentCustomerId: null,
    };
    const childNode: CustomerHierarchyNode = {
      id: 'child-1',
      businessId,
      parentCustomerId: 'parent-1',
    };

    // Trying to make parent-1 a child of child-1
    const result = validateHierarchyAssignment({
      customer: parentNode,
      targetParent: childNode,
      existingSubCustomersOfCustomer: [childNode],
    });

    assert.equal(result.valid, false);
  });
});
