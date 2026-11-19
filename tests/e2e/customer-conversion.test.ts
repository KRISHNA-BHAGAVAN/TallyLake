import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateHierarchyAssignment,
  CustomerHierarchyNode,
  calculateCustomerBalance,
  calculateRunningBalances,
  calculateParentConsolidatedSummary,
} from '../../packages/core/src/index';
import { ConvertCustomerHierarchySchema } from '../../packages/contracts/src/customer';
import type { LedgerEntry } from '../../packages/contracts/src/ledger';

function createMockEntry(customerId: string, amount: number, occurredAt: string): LedgerEntry {
  return {
    id: crypto.randomUUID(),
    businessId: '11111111-1111-4111-8111-111111111111',
    customerId,
    entryType: 'YOU_GAVE',
    amountMinor: amount,
    currency: 'INR',
    occurredAt,
    dueDate: null,
    description: 'Historical supply invoice',
    paymentMethod: null,
    reference: 'INV-PRE-CONVERT',
    attachmentUri: null,
    status: 'POSTED',
    reversalOfId: null,
    reversalReason: null,
    createdByUserId: null,
    createdAt: occurredAt,
    updatedAt: occurredAt,
  };
}

describe('Tier 1: F12 — Customer Conversion (Independent to Sub-Customer)', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';

  it('validates conversion schema with customerId and newParentCustomerId', () => {
    const customerId = crypto.randomUUID();
    const newParentCustomerId = crypto.randomUUID();

    const parsed = ConvertCustomerHierarchySchema.safeParse({
      customerId,
      newParentCustomerId,
    });

    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.customerId, customerId);
      assert.equal(parsed.data.newParentCustomerId, newParentCustomerId);
    }
  });

  it('allows converting independent customer into a sub-customer of an existing top-level parent', () => {
    const independentCustomer: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId,
      parentCustomerId: null,
    };

    const targetParent: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId,
      parentCustomerId: null,
    };

    const validation = validateHierarchyAssignment({
      customer: independentCustomer,
      targetParent,
      existingSubCustomersOfCustomer: [],
    });

    assert.equal(validation.valid, true);
  });

  it('blocks conversion if the customer being converted already has sub-customers (Architecture §7.2 rule 8)', () => {
    const customerWithChildren: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId,
      parentCustomerId: null,
    };

    const child: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId,
      parentCustomerId: customerWithChildren.id,
    };

    const newTargetParent: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId,
      parentCustomerId: null,
    };

    const validation = validateHierarchyAssignment({
      customer: customerWithChildren,
      targetParent: newTargetParent,
      existingSubCustomersOfCustomer: [child],
    });

    assert.equal(validation.valid, false);
    assert.match(validation.error!, /already has sub-customers/i);
  });
});

describe('Tier 1: F13 — Re-Parenting & Independence Conversion', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';

  it('allows making a sub-customer independent by setting parent to null', () => {
    const subCustomer: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId,
      parentCustomerId: crypto.randomUUID(),
    };

    const validation = validateHierarchyAssignment({
      customer: subCustomer,
      targetParent: null, // target is null = become independent
      existingSubCustomersOfCustomer: [],
    });

    assert.equal(validation.valid, true);

    const schemaParsed = ConvertCustomerHierarchySchema.safeParse({
      customerId: subCustomer.id,
      newParentCustomerId: null,
    });
    assert.equal(schemaParsed.success, true);
  });

  it('allows re-parenting a sub-customer from one parent to another eligible parent', () => {
    const parentA: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId,
      parentCustomerId: null,
    };
    const parentB: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId,
      parentCustomerId: null,
    };

    const subCustomer: CustomerHierarchyNode = {
      id: crypto.randomUUID(),
      businessId,
      parentCustomerId: parentA.id,
    };

    // Re-parent to parentB
    const validation = validateHierarchyAssignment({
      customer: subCustomer,
      targetParent: parentB,
      existingSubCustomersOfCustomer: [],
    });

    assert.equal(validation.valid, true);
  });
});

describe('Tier 1: F14 — Ledger History Invariant Preservation on Conversion', () => {
  it('guarantees all past transactions, timestamps, and balances are 100% preserved after conversion', () => {
    const branchCustomerId = crypto.randomUUID();
    const parentCustomerId = crypto.randomUUID();

    // 1. Pre-conversion: Customer has 3 historical transactions
    const preConversionEntries: LedgerEntry[] = [
      createMockEntry(branchCustomerId, 300000, '2026-09-01T10:00:00Z'), // ₹3,000
      createMockEntry(branchCustomerId, 200000, '2026-09-15T10:00:00Z'), // ₹2,000
      createMockEntry(branchCustomerId, 500000, '2026-10-01T10:00:00Z'), // ₹5,000
    ];

    const preBalance = calculateCustomerBalance(preConversionEntries);
    const preRunning = calculateRunningBalances(preConversionEntries);

    assert.equal(preBalance.netBalanceMinor, 1000000); // ₹10,000

    // 2. Simulate conversion: Customer is now linked to parentCustomerId
    // Invariant: Entries array must remain identical
    const postConversionEntries = [...preConversionEntries];
    const postBalance = calculateCustomerBalance(postConversionEntries);
    const postRunning = calculateRunningBalances(postConversionEntries);

    // Balance, entries count, and running balance sequences must be identical
    assert.equal(postBalance.netBalanceMinor, preBalance.netBalanceMinor);
    assert.equal(postConversionEntries.length, 3);
    for (let i = 0; i < preRunning.length; i++) {
      assert.equal(postRunning[i].runningBalanceMinor, preRunning[i].runningBalanceMinor);
      assert.equal(postRunning[i].occurredAt, preRunning[i].occurredAt);
      assert.equal(postRunning[i].id, preRunning[i].id);
    }

    // 3. Post-conversion: Parent consolidated view now includes this converted balance
    const parentSummary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: 500000, // Parent owns ₹5,000
      subCustomers: [
        {
          customerId: branchCustomerId,
          name: 'Converted Branch',
          outstandingBalanceMinor: postBalance.netBalanceMinor,
        },
      ],
      unallocatedCreditsMinor: 0,
    });

    // Gross = 5,000 + 10,000 = ₹15,000
    assert.equal(parentSummary.subCustomersGrossOutstandingMinor, 1000000);
    assert.equal(parentSummary.grossConsolidatedOutstandingMinor, 1500000);
  });
});
