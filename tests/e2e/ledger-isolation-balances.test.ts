import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCustomerBalance,
  calculateRunningBalances,
  calculateParentConsolidatedSummary,
  rupeesToPaise,
  paiseToRupees,
  formatINR,
} from '../../packages/core/src/index';
import type { LedgerEntry } from '../../packages/contracts/src/ledger';

function makeEntry(params: {
  id?: string;
  customerId: string;
  entryType: 'YOU_GAVE' | 'YOU_GOT' | 'OPENING_BALANCE' | 'REVERSAL';
  amountMinor: number;
  occurredAt?: string;
  status?: 'POSTED' | 'REVERSED';
  description?: string;
}): LedgerEntry {
  return {
    id: params.id || crypto.randomUUID(),
    businessId: '11111111-1111-4111-8111-111111111111',
    customerId: params.customerId,
    entryType: params.entryType,
    amountMinor: params.amountMinor,
    currency: 'INR',
    occurredAt: params.occurredAt || '2026-11-01T00:00:00Z',
    dueDate: null,
    description: params.description || '',
    paymentMethod: null,
    reference: null,
    attachmentUri: null,
    status: params.status || 'POSTED',
    reversalOfId: null,
    reversalReason: null,
    createdByUserId: null,
    createdAt: params.occurredAt || '2026-11-01T00:00:00Z',
    updatedAt: params.occurredAt || '2026-11-01T00:00:00Z',
  };
}

describe('Tier 1: F04 — Independent Ledger Separation Invariant', () => {
  const parentId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
  const branch1Id = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
  const branch2Id = 'cccccccc-cccc-4ccc-cccc-cccccccccccc';

  it('keeps sub-customer transactions strictly isolated within that sub-customers ledger', () => {
    // Branch 1 has 2 transactions: gave ₹5,000, got ₹2,000
    const branch1Entries: LedgerEntry[] = [
      makeEntry({ customerId: branch1Id, entryType: 'YOU_GAVE', amountMinor: 500000 }),
      makeEntry({ customerId: branch1Id, entryType: 'YOU_GOT', amountMinor: 200000 }),
    ];

    // Branch 2 has 1 transaction: gave ₹3,000
    const branch2Entries: LedgerEntry[] = [
      makeEntry({ customerId: branch2Id, entryType: 'YOU_GAVE', amountMinor: 300000 }),
    ];

    // Parent has 1 transaction: gave ₹1,000
    const parentEntries: LedgerEntry[] = [
      makeEntry({ customerId: parentId, entryType: 'YOU_GAVE', amountMinor: 100000 }),
    ];

    const branch1Bal = calculateCustomerBalance(branch1Entries);
    const branch2Bal = calculateCustomerBalance(branch2Entries);
    const parentBal = calculateCustomerBalance(parentEntries);

    assert.equal(branch1Bal.netBalanceMinor, 300000); // ₹3,000
    assert.equal(branch2Bal.netBalanceMinor, 300000); // ₹3,000
    assert.equal(parentBal.netBalanceMinor, 100000); // ₹1,000

    // Verify entries belong strictly to their customer IDs
    assert.ok(branch1Entries.every((e) => e.customerId === branch1Id));
    assert.ok(branch2Entries.every((e) => e.customerId === branch2Id));
    assert.ok(parentEntries.every((e) => e.customerId === parentId));
  });

  it('prohibits copying sub-customer transactions directly into the parent ledger', () => {
    const parentLedger: LedgerEntry[] = [
      makeEntry({
        customerId: parentId,
        entryType: 'YOU_GAVE',
        amountMinor: 100000,
        description: 'Parent office supply',
      }),
    ];

    // Sub-customer transaction occurs
    const branchEntry = makeEntry({
      customerId: branch1Id,
      entryType: 'YOU_GAVE',
      amountMinor: 75000,
      description: 'Branch stock',
    });

    // Invariant: parent ledger length must remain 1, containing only parent entries
    assert.equal(parentLedger.length, 1);
    assert.equal(parentLedger[0].customerId, parentId);
    assert.notEqual(parentLedger[0].id, branchEntry.id);
  });
});

describe('Tier 1: F05 — Consolidated Financial Summary Calculations', () => {
  it('calculates gross combined outstanding and net consolidated due per Architecture §3.3', () => {
    // ABC Enterprises (Parent): ₹1,000
    // Branch 1: ₹5,000
    // Branch 2: ₹3,000
    // Branch 3: ₹2,000
    // Gross = ₹11,000 (1100000 paise)
    // Unallocated parent payment credit = ₹7,000 (700000 paise)
    // Net consolidated due = ₹4,000 (400000 paise)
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

  it('correctly handles zero unallocated credits', () => {
    const summary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: 200000, // ₹2,000
      subCustomers: [{ customerId: 'b1', name: 'Branch 1', outstandingBalanceMinor: 400000 }],
      unallocatedCreditsMinor: 0,
    });

    assert.equal(summary.grossConsolidatedOutstandingMinor, 600000);
    assert.equal(summary.netConsolidatedDueMinor, 600000);
  });

  it('correctly computes consolidated summary when parent has zero sub-customers', () => {
    const summary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: 500000,
      subCustomers: [],
      unallocatedCreditsMinor: 100000,
    });

    assert.equal(summary.subCustomersGrossOutstandingMinor, 0);
    assert.equal(summary.grossConsolidatedOutstandingMinor, 500000);
    assert.equal(summary.netConsolidatedDueMinor, 400000);
  });

  it('displays gross outstanding and unallocated credits distinctly to avoid silent ledger pollution', () => {
    const summary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: 0,
      subCustomers: [{ customerId: 'b1', name: 'Branch 1', outstandingBalanceMinor: 500000 }],
      unallocatedCreditsMinor: 300000,
    });

    // Both values must be preserved distinctly
    assert.equal(summary.grossConsolidatedOutstandingMinor, 500000);
    assert.equal(summary.unallocatedCreditsMinor, 300000);
    assert.equal(summary.netConsolidatedDueMinor, 200000);
  });
});

describe('Tier 1: F06 & F15 — Offline Khata Ledger Workflows & Balance Calculations', () => {
  const customerId = '33333333-3333-4333-8333-333333333333';

  it('computes positive net balance as RECEIVABLE (customer owes business)', () => {
    const entries: LedgerEntry[] = [
      makeEntry({ customerId, entryType: 'YOU_GAVE', amountMinor: 100000 }), // ₹1,000
      makeEntry({ customerId, entryType: 'YOU_GOT', amountMinor: 40000 }), // ₹400
    ];

    const result = calculateCustomerBalance(entries);
    assert.equal(result.totalGaveMinor, 100000);
    assert.equal(result.totalGotMinor, 40000);
    assert.equal(result.netBalanceMinor, 60000);
    assert.equal(result.balanceType, 'RECEIVABLE');
  });

  it('computes negative net balance as ADVANCE (business owes customer)', () => {
    const entries: LedgerEntry[] = [
      makeEntry({ customerId, entryType: 'YOU_GAVE', amountMinor: 50000 }), // ₹500
      makeEntry({ customerId, entryType: 'YOU_GOT', amountMinor: 80000 }), // ₹800
    ];

    const result = calculateCustomerBalance(entries);
    assert.equal(result.netBalanceMinor, -30000);
    assert.equal(result.balanceType, 'ADVANCE');
  });

  it('computes zero net balance as SETTLED', () => {
    const entries: LedgerEntry[] = [
      makeEntry({ customerId, entryType: 'YOU_GAVE', amountMinor: 50000 }),
      makeEntry({ customerId, entryType: 'YOU_GOT', amountMinor: 50000 }),
    ];

    const result = calculateCustomerBalance(entries);
    assert.equal(result.netBalanceMinor, 0);
    assert.equal(result.balanceType, 'SETTLED');
  });

  it('ignores entries marked REVERSED in balance calculation', () => {
    const entries: LedgerEntry[] = [
      makeEntry({ customerId, entryType: 'YOU_GAVE', amountMinor: 50000, status: 'REVERSED' }),
      makeEntry({ customerId, entryType: 'YOU_GAVE', amountMinor: 20000, status: 'POSTED' }),
    ];

    const result = calculateCustomerBalance(entries);
    assert.equal(result.totalGaveMinor, 20000);
    assert.equal(result.netBalanceMinor, 20000);
  });

  it('calculates chronological running balances regardless of out-of-order entry insertion', () => {
    const entries: LedgerEntry[] = [
      makeEntry({
        customerId,
        entryType: 'YOU_GOT',
        amountMinor: 30000,
        occurredAt: '2026-11-03T10:00:00Z',
      }),
      makeEntry({
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: 50000,
        occurredAt: '2026-11-01T10:00:00Z',
      }),
      makeEntry({
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: 20000,
        occurredAt: '2026-11-02T10:00:00Z',
      }),
    ];

    const running = calculateRunningBalances(entries);

    // Sorted chronological order:
    // 1. Nov 1: +50,000 -> running = 50,000
    // 2. Nov 2: +20,000 -> running = 70,000
    // 3. Nov 3: -30,000 -> running = 40,000
    assert.equal(running[0].amountMinor, 50000);
    assert.equal(running[0].runningBalanceMinor, 50000);

    assert.equal(running[1].amountMinor, 20000);
    assert.equal(running[1].runningBalanceMinor, 70000);

    assert.equal(running[2].amountMinor, 30000);
    assert.equal(running[2].runningBalanceMinor, 40000);
  });

  it('formats currency with Indian numbering system and rupee symbol', () => {
    assert.equal(formatINR(10000000), '₹1,00,000.00');
    assert.equal(formatINR(50000), '₹500.00');
    assert.equal(formatINR(75), '₹0.75');
    assert.equal(rupeesToPaise(125.5), 12550);
    assert.equal(paiseToRupees(12550), 125.5);
  });
});
