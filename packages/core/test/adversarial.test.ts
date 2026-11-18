import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCustomerBalance,
  calculateRunningBalances,
  calculateParentConsolidatedSummary,
  validateHierarchyAssignment,
  allocatePaymentOldestFirst,
  validateManualAllocations,
} from '../src/index';
import type { LedgerEntry } from '@tally-lake/contracts';
import type { CustomerHierarchyNode } from '../src/hierarchy';

function makeEntry(overrides: Partial<LedgerEntry>): LedgerEntry {
  return {
    id: 'entry-' + Math.random().toString(36).substring(2, 9),
    businessId: 'b-test',
    customerId: 'c-test',
    entryType: 'YOU_GAVE',
    amountMinor: 1000,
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

describe('Adversarial Stress-Testing: Ledger Balances', () => {
  it('handles empty entries array', () => {
    const summary = calculateCustomerBalance([]);
    assert.equal(summary.openingBalanceMinor, 0);
    assert.equal(summary.openingReceivableMinor, 0);
    assert.equal(summary.openingAdvanceMinor, 0);
    assert.equal(summary.totalGaveMinor, 0);
    assert.equal(summary.totalGotMinor, 0);
    assert.equal(summary.netBalanceMinor, 0);
    assert.equal(summary.balanceType, 'SETTLED');

    const running = calculateRunningBalances([]);
    assert.deepEqual(running, []);
  });

  it('tests single opening advance (YOU_GOT)', () => {
    const entries = [
      makeEntry({
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GOT',
        amountMinor: 500000,
      }),
    ];

    const summary = calculateCustomerBalance(entries);
    assert.equal(summary.openingBalanceMinor, -500000);
    assert.equal(summary.openingReceivableMinor, 0);
    assert.equal(summary.openingAdvanceMinor, 500000);
    assert.equal(summary.totalGaveMinor, 0);
    assert.equal(summary.totalGotMinor, 0);
    assert.equal(summary.netBalanceMinor, -500000);
    assert.equal(summary.balanceType, 'ADVANCE');

    const running = calculateRunningBalances(entries);
    assert.equal(running.length, 1);
    assert.equal(running[0]?.runningBalanceMinor, -500000);
  });

  it('tests single opening debt (YOU_GAVE and default/null)', () => {
    const entryGave = makeEntry({
      entryType: 'OPENING_BALANCE',
      openingBalanceType: 'YOU_GAVE',
      amountMinor: 250000,
    });
    const summary1 = calculateCustomerBalance([entryGave]);
    assert.equal(summary1.openingBalanceMinor, 250000);
    assert.equal(summary1.openingReceivableMinor, 250000);
    assert.equal(summary1.openingAdvanceMinor, 0);
    assert.equal(summary1.netBalanceMinor, 250000);
    assert.equal(summary1.balanceType, 'RECEIVABLE');

    // Default when openingBalanceType is null/undefined
    const entryDefault = makeEntry({
      entryType: 'OPENING_BALANCE',
      openingBalanceType: null,
      amountMinor: 250000,
    });
    const summary2 = calculateCustomerBalance([entryDefault]);
    assert.equal(summary2.openingBalanceMinor, 250000);
    assert.equal(summary2.openingReceivableMinor, 250000);
    assert.equal(summary2.openingAdvanceMinor, 0);
    assert.equal(summary2.netBalanceMinor, 250000);
    assert.equal(summary2.balanceType, 'RECEIVABLE');
  });

  it('tests mixed opening balances (both debt and advance)', () => {
    const entries = [
      makeEntry({
        id: '1',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GOT',
        amountMinor: 300000, // advance 3000
        occurredAt: '2026-11-01T00:00:00Z',
      }),
      makeEntry({
        id: '2',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GAVE',
        amountMinor: 500000, // debt 5000
        occurredAt: '2026-11-01T00:00:01Z',
      }),
    ];

    const summary = calculateCustomerBalance(entries);
    assert.equal(summary.openingAdvanceMinor, 300000);
    assert.equal(summary.openingReceivableMinor, 500000);
    assert.equal(summary.openingBalanceMinor, 200000);
    assert.equal(summary.netBalanceMinor, 200000);
    assert.equal(summary.balanceType, 'RECEIVABLE');

    const running = calculateRunningBalances(entries);
    assert.equal(running[0]?.runningBalanceMinor, -300000);
    assert.equal(running[1]?.runningBalanceMinor, 200000);
  });

  it('tests mixed opening with subsequent gave/got sequence and sign transitions', () => {
    // 1. Opening advance: 100,000 (net -100,000 -> ADVANCE)
    // 2. You gave: 40,000 (net -60,000 -> ADVANCE)
    // 3. You gave: 60,000 (net 0 -> SETTLED)
    // 4. You gave: 50,000 (net +50,000 -> RECEIVABLE)
    // 5. You got: 80,000 (net -30,000 -> ADVANCE)
    // 6. You gave: 30,000 (net 0 -> SETTLED)
    const entries = [
      makeEntry({
        id: 'e1',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GOT',
        amountMinor: 100000,
        occurredAt: '2026-11-01T01:00:00Z',
      }),
      makeEntry({
        id: 'e2',
        entryType: 'YOU_GAVE',
        amountMinor: 40000,
        occurredAt: '2026-11-01T02:00:00Z',
      }),
      makeEntry({
        id: 'e3',
        entryType: 'YOU_GAVE',
        amountMinor: 60000,
        occurredAt: '2026-11-01T03:00:00Z',
      }),
      makeEntry({
        id: 'e4',
        entryType: 'YOU_GAVE',
        amountMinor: 50000,
        occurredAt: '2026-11-01T04:00:00Z',
      }),
      makeEntry({
        id: 'e5',
        entryType: 'YOU_GOT',
        amountMinor: 80000,
        occurredAt: '2026-11-01T05:00:00Z',
      }),
      makeEntry({
        id: 'e6',
        entryType: 'YOU_GAVE',
        amountMinor: 30000,
        occurredAt: '2026-11-01T06:00:00Z',
      }),
    ];

    const running = calculateRunningBalances(entries);
    assert.equal(running[0]?.runningBalanceMinor, -100000);
    assert.equal(running[1]?.runningBalanceMinor, -60000);
    assert.equal(running[2]?.runningBalanceMinor, 0); // Settled state reached
    assert.equal(running[3]?.runningBalanceMinor, 50000); // Transitioned to receivable
    assert.equal(running[4]?.runningBalanceMinor, -30000); // Transitioned back to advance
    assert.equal(running[5]?.runningBalanceMinor, 0); // Settled again

    const summary = calculateCustomerBalance(entries);
    assert.equal(summary.netBalanceMinor, 0);
    assert.equal(summary.balanceType, 'SETTLED');
  });

  it('tests multiple reversals across all entry types', () => {
    const entries = [
      makeEntry({
        id: 'rev-op',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GOT',
        amountMinor: 100000,
        status: 'REVERSED',
        occurredAt: '2026-11-01T00:00:00Z',
      }),
      makeEntry({
        id: 'valid-gave',
        entryType: 'YOU_GAVE',
        amountMinor: 50000,
        status: 'POSTED',
        occurredAt: '2026-11-01T01:00:00Z',
      }),
      makeEntry({
        id: 'rev-gave',
        entryType: 'YOU_GAVE',
        amountMinor: 999999,
        status: 'REVERSED',
        occurredAt: '2026-11-01T02:00:00Z',
      }),
      makeEntry({
        id: 'rev-got',
        entryType: 'YOU_GOT',
        amountMinor: 888888,
        status: 'REVERSED',
        occurredAt: '2026-11-01T03:00:00Z',
      }),
      makeEntry({
        id: 'valid-got',
        entryType: 'YOU_GOT',
        amountMinor: 20000,
        status: 'POSTED',
        occurredAt: '2026-11-01T04:00:00Z',
      }),
    ];

    const summary = calculateCustomerBalance(entries);
    assert.equal(summary.openingBalanceMinor, 0);
    assert.equal(summary.totalGaveMinor, 50000);
    assert.equal(summary.totalGotMinor, 20000);
    assert.equal(summary.netBalanceMinor, 30000);
    assert.equal(summary.balanceType, 'RECEIVABLE');

    const running = calculateRunningBalances(entries);
    assert.equal(running[0]?.runningBalanceMinor, 0); // Reversed opening
    assert.equal(running[1]?.runningBalanceMinor, 50000); // Valid gave
    assert.equal(running[2]?.runningBalanceMinor, 50000); // Reversed gave preserves balance
    assert.equal(running[3]?.runningBalanceMinor, 50000); // Reversed got preserves balance
    assert.equal(running[4]?.runningBalanceMinor, 30000); // Valid got applied
  });

  it('fuzzes 2,000 randomized ledger transitions maintaining exact conservation and invariants', () => {
    let expectedBalance = 0;
    const entries: LedgerEntry[] = [];
    const seed = 987654321;
    let s = seed;
    const pseudoRandom = () => {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };

    // First entry: opening balance
    const isOpeningGot = pseudoRandom() > 0.5;
    const openingAmt = Math.floor(pseudoRandom() * 100000);
    entries.push(
      makeEntry({
        id: 'entry-0',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: isOpeningGot ? 'YOU_GOT' : 'YOU_GAVE',
        amountMinor: openingAmt,
        occurredAt: new Date(1700000000000).toISOString(),
      })
    );
    expectedBalance = isOpeningGot ? -openingAmt : openingAmt;

    for (let i = 1; i <= 2000; i++) {
      const type = pseudoRandom() > 0.5 ? 'YOU_GAVE' : 'YOU_GOT';
      const isReversed = pseudoRandom() < 0.2; // 20% reversal rate
      const amt = Math.floor(pseudoRandom() * 50000);

      entries.push(
        makeEntry({
          id: `entry-${i}`,
          entryType: type,
          amountMinor: amt,
          status: isReversed ? 'REVERSED' : 'POSTED',
          occurredAt: new Date(1700000000000 + i * 1000).toISOString(),
        })
      );

      if (!isReversed) {
        if (type === 'YOU_GAVE') {
          expectedBalance += amt;
        } else {
          expectedBalance -= amt;
        }
      }
    }

    const summary = calculateCustomerBalance(entries);
    assert.equal(summary.netBalanceMinor, expectedBalance);
    if (expectedBalance > 0) {
      assert.equal(summary.balanceType, 'RECEIVABLE');
    } else if (expectedBalance < 0) {
      assert.equal(summary.balanceType, 'ADVANCE');
    } else {
      assert.equal(summary.balanceType, 'SETTLED');
    }

    const running = calculateRunningBalances(entries);
    const lastRunning = running[running.length - 1]?.runningBalanceMinor;
    assert.equal(lastRunning, expectedBalance);

    // Verify step-by-step invariant on running balance
    let stepBalance = 0;
    for (let i = 0; i < running.length; i++) {
      const e = running[i];
      if (e.status !== 'REVERSED') {
        const isCredit =
          e.entryType === 'YOU_GOT' ||
          (e.entryType === 'OPENING_BALANCE' && e.openingBalanceType === 'YOU_GOT');
        stepBalance += isCredit ? -e.amountMinor : e.amountMinor;
      }
      assert.equal(e.runningBalanceMinor, stepBalance);
    }
  });

  it('verifies tie-breaker determinism with identical timestamps', () => {
    const entries = [
      makeEntry({
        id: 'z-id',
        entryType: 'YOU_GAVE',
        amountMinor: 10000,
        occurredAt: '2026-11-01T00:00:00Z',
      }),
      makeEntry({
        id: 'a-id',
        entryType: 'YOU_GAVE',
        amountMinor: 20000,
        occurredAt: '2026-11-01T00:00:00Z',
      }),
      makeEntry({
        id: 'm-id',
        entryType: 'YOU_GAVE',
        amountMinor: 30000,
        occurredAt: '2026-11-01T00:00:00Z',
      }),
    ];

    const running = calculateRunningBalances(entries);
    assert.equal(running[0]?.id, 'a-id');
    assert.equal(running[0]?.runningBalanceMinor, 20000);
    assert.equal(running[1]?.id, 'm-id');
    assert.equal(running[1]?.runningBalanceMinor, 50000);
    assert.equal(running[2]?.id, 'z-id');
    assert.equal(running[2]?.runningBalanceMinor, 60000);
  });

  it('safely handles non-standard and invalid timestamps in calculateRunningBalances', () => {
    const entries = [
      makeEntry({
        id: 'valid-time',
        entryType: 'YOU_GAVE',
        amountMinor: 10000,
        occurredAt: '2026-11-05T00:00:00Z',
      }),
      makeEntry({
        id: 'invalid-time',
        entryType: 'YOU_GAVE',
        amountMinor: 20000,
        occurredAt: 'not-a-valid-date',
      }),
    ];

    const running = calculateRunningBalances(entries);
    // Invalid date falls back to safeTime = 0, placed before 2026 date
    assert.equal(running[0]?.id, 'invalid-time');
    assert.equal(running[0]?.runningBalanceMinor, 20000);
    assert.equal(running[1]?.id, 'valid-time');
    assert.equal(running[1]?.runningBalanceMinor, 30000);
  });
});

describe('Adversarial Stress-Testing: Consolidated Hierarchy Math', () => {
  it('tests massive unallocated credits exceeding gross debts', () => {
    // Gross debt: 5,000 minor (₹50)
    // Unallocated credits: 1,000,000,000 minor (₹10,000,000)
    const summary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: 2000,
      subCustomers: [{ customerId: 'sc1', name: 'Store 1', outstandingBalanceMinor: 3000 }],
      unallocatedCreditsMinor: 1000000000,
    });

    assert.equal(summary.grossConsolidatedOutstandingMinor, 5000);
    assert.equal(summary.unallocatedCreditsMinor, 1000000000);
    assert.equal(summary.netConsolidatedDueMinor, -999995000); // Unclamped signed negative
    assert.equal(summary.netConsolidatedAdvanceMinor, 999995000); // Exact positive advance
    assert.equal(summary.balanceType, 'ADVANCE');
  });

  it('tests exact settled states with equal credits and gross debt', () => {
    const summary = calculateParentConsolidatedSummary({
      parentBalanceMinor: 450000,
      subCustomerBalancesMinor: [150000, 400000],
      unallocatedCreditsMinor: 1000000, // Exactly equals 450000 + 150000 + 400000
    });

    assert.equal(summary.grossConsolidatedOutstandingMinor, 1000000);
    assert.equal(summary.netConsolidatedDueMinor, 0);
    assert.equal(summary.netConsolidatedAdvanceMinor, 0);
    assert.equal(summary.balanceType, 'SETTLED');
  });

  it('tests parent with advance balance and sub-customers with debt', () => {
    // Parent own balance is negative (advance: -300,000)
    // Sub-customers have debt (+500,000)
    // Unallocated parent credits: 100,000
    const summary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: -300000,
      subCustomerBalancesMinor: [500000],
      unallocatedCreditsMinor: 100000,
    });

    // Gross: -300000 + 500000 = 200000
    assert.equal(summary.grossConsolidatedOutstandingMinor, 200000);
    // Net: 200000 - 100000 = 100000
    assert.equal(summary.netConsolidatedDueMinor, 100000);
    assert.equal(summary.netConsolidatedAdvanceMinor, 0);
    assert.equal(summary.balanceType, 'RECEIVABLE');
  });

  it('handles negative sub-customer balances (sub-customers in advance)', () => {
    const summary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: 100000,
      subCustomers: [
        { customerId: 'sc1', name: 'Branch 1', outstandingBalanceMinor: 200000 },
        { customerId: 'sc2', name: 'Branch 2 (overpaid)', outstandingBalanceMinor: -50000 },
      ],
      unallocatedCreditsMinor: 100000,
    });

    assert.equal(summary.subCustomersGrossOutstandingMinor, 150000);
    assert.equal(summary.grossConsolidatedOutstandingMinor, 250000);
    assert.equal(summary.netConsolidatedDueMinor, 150000);
    assert.equal(summary.balanceType, 'RECEIVABLE');
  });

  it('handles completely empty parameters safely', () => {
    const summary = calculateParentConsolidatedSummary({});
    assert.equal(summary.parentOwnBalanceMinor, 0);
    assert.equal(summary.subCustomersGrossOutstandingMinor, 0);
    assert.equal(summary.grossConsolidatedOutstandingMinor, 0);
    assert.equal(summary.unallocatedCreditsMinor, 0);
    assert.equal(summary.netConsolidatedDueMinor, 0);
    assert.equal(summary.netConsolidatedAdvanceMinor, 0);
    assert.equal(summary.balanceType, 'SETTLED');
  });
});

describe('Adversarial Stress-Testing: Hierarchy Assignment Validation Fuzzing', () => {
  const baseCustomer: CustomerHierarchyNode = {
    id: 'cust-1',
    businessId: 'biz-1',
    parentCustomerId: null,
  };

  const baseParent: CustomerHierarchyNode = {
    id: 'parent-1',
    businessId: 'biz-1',
    parentCustomerId: null,
  };

  it('allows unlinking / setting parent to null or undefined', () => {
    assert.equal(
      validateHierarchyAssignment({
        customer: baseCustomer,
        targetParent: null,
      }).valid,
      true
    );

    assert.equal(
      validateHierarchyAssignment({
        customer: baseCustomer,
        targetParent: null,
        existingSubCustomersOfCustomer: [],
      }).valid,
      true
    );
  });

  it('rejects self-parenting', () => {
    const res = validateHierarchyAssignment({
      customer: baseCustomer,
      targetParent: { ...baseCustomer },
    });
    assert.equal(res.valid, false);
    assert.match(res.error!, /cannot be its own parent/i);
  });

  it('rejects cross-tenant assignment (different businessId)', () => {
    const res = validateHierarchyAssignment({
      customer: baseCustomer,
      targetParent: { ...baseParent, businessId: 'biz-2' },
    });
    assert.equal(res.valid, false);
    assert.match(res.error!, /same business/i);
  });

  it('rejects empty or missing businessId', () => {
    const res1 = validateHierarchyAssignment({
      customer: { ...baseCustomer, businessId: '' },
      targetParent: baseParent,
    });
    assert.equal(res1.valid, false);

    const res2 = validateHierarchyAssignment({
      customer: baseCustomer,
      targetParent: { ...baseParent, businessId: '' },
    });
    assert.equal(res2.valid, false);

    const res3 = validateHierarchyAssignment({
      customer: { ...baseCustomer, businessId: '' },
      targetParent: { ...baseParent, businessId: '' },
    });
    assert.equal(res3.valid, false);
  });

  it('rejects target parent that is already a sub-customer (enforces 1-level hierarchy)', () => {
    const res = validateHierarchyAssignment({
      customer: baseCustomer,
      targetParent: { ...baseParent, parentCustomerId: 'grandparent-1' },
    });
    assert.equal(res.valid, false);
    assert.match(res.error!, /already a sub-customer/i);
  });

  it('rejects archived target parent', () => {
    const res = validateHierarchyAssignment({
      customer: baseCustomer,
      targetParent: { ...baseParent, isArchived: true },
    });
    assert.equal(res.valid, false);
    assert.match(res.error!, /archived/i);
  });

  it('rejects customer with existing sub-customers from becoming a sub-customer', () => {
    const res = validateHierarchyAssignment({
      customer: baseCustomer,
      targetParent: baseParent,
      existingSubCustomersOfCustomer: [
        { id: 'sub-child-1', businessId: 'biz-1', parentCustomerId: 'cust-1' },
      ],
    });
    assert.equal(res.valid, false);
    assert.match(res.error!, /already has sub-customers/i);
  });

  it('accepts valid top-level parent with matching businessId and empty existingSubCustomers', () => {
    const res = validateHierarchyAssignment({
      customer: baseCustomer,
      targetParent: baseParent,
      existingSubCustomersOfCustomer: [],
    });
    assert.equal(res.valid, true);
  });
});
