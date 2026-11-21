import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSupplierBalance,
  calculateSupplierRunningBalances,
  calculateSuppliersAggregateSummary,
  calculateCustomerBalance,
  calculateRunningBalances,
} from '../src/index';
import type { SupplierLedgerEntry, LedgerEntry } from '@tally-lake/contracts';

// Seeded PRNG (Mulberry32) for deterministic, reproducible randomized stress testing
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSupplierEntry(overrides: Partial<SupplierLedgerEntry> = {}): SupplierLedgerEntry {
  return {
    id: 's-entry-' + Math.random().toString(36).substring(2, 9),
    businessId: 'biz-test-1',
    supplierId: 'sup-test-1',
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

function makeCustomerEntry(overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id: 'c-entry-' + Math.random().toString(36).substring(2, 9),
    businessId: 'biz-test-1',
    customerId: 'cust-test-1',
    entryType: 'YOU_GAVE',
    openingBalanceType: null,
    amountMinor: 10000,
    currency: 'INR',
    occurredAt: '2026-11-01T00:00:00Z',
    dueDate: null,
    description: 'Test customer entry',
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

describe('M7 Adversarial Challenge: Supplier Ledger Math & Invariants', () => {
  describe('1. Zero-Entry & Ghost-Entry (Reversed-Only) Invariants', () => {
    it('evaluates completely empty entry array to exact zeros and SETTLED', () => {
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

    it('evaluates ledger with only REVERSED entries to exact zeros and preserves running length', () => {
      const reversedEntries: SupplierLedgerEntry[] = [
        makeSupplierEntry({
          id: 'rev-1',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GOT',
          amountMinor: 500000,
          status: 'REVERSED',
          occurredAt: '2026-11-01T00:00:00Z',
        }),
        makeSupplierEntry({
          id: 'rev-2',
          entryType: 'YOU_GOT',
          amountMinor: 250000,
          status: 'REVERSED',
          occurredAt: '2026-11-02T00:00:00Z',
        }),
        makeSupplierEntry({
          id: 'rev-3',
          entryType: 'YOU_GAVE',
          amountMinor: 100000,
          status: 'REVERSED',
          occurredAt: '2026-11-03T00:00:00Z',
        }),
      ];

      const summary = calculateSupplierBalance(reversedEntries);
      assert.equal(summary.openingBalanceMinor, 0);
      assert.equal(summary.openingPayableMinor, 0);
      assert.equal(summary.openingAdvanceMinor, 0);
      assert.equal(summary.totalGotMinor, 0);
      assert.equal(summary.totalGaveMinor, 0);
      assert.equal(summary.netBalanceMinor, 0);
      assert.equal(summary.balanceType, 'SETTLED');

      const running = calculateSupplierRunningBalances(reversedEntries);
      assert.equal(running.length, 3);
      for (const row of running) {
        assert.equal(row.runningBalanceMinor, 0);
      }
      assert.equal(running[running.length - 1]!.runningBalanceMinor, summary.netBalanceMinor);
    });
  });

  describe('2. Single-Entry Ledgers & Extreme Boundary Amounts', () => {
    it('evaluates single YOU_GOT of 1 paisa (minimal positive credit)', () => {
      const entries = [
        makeSupplierEntry({
          id: '1',
          entryType: 'YOU_GOT',
          amountMinor: 1,
          occurredAt: '2026-11-01T00:00:00Z',
        }),
      ];
      const bal = calculateSupplierBalance(entries);
      assert.equal(bal.totalGotMinor, 1);
      assert.equal(bal.totalGaveMinor, 0);
      assert.equal(bal.netBalanceMinor, 1);
      assert.equal(bal.balanceType, 'PAYABLE');

      const running = calculateSupplierRunningBalances(entries);
      assert.equal(running.length, 1);
      assert.equal(running[0]!.runningBalanceMinor, 1);
      assert.equal(running[0]!.runningBalanceMinor, bal.netBalanceMinor);
    });

    it('evaluates single YOU_GAVE of 1 paisa (minimal positive payment/advance)', () => {
      const entries = [
        makeSupplierEntry({
          id: '1',
          entryType: 'YOU_GAVE',
          amountMinor: 1,
          occurredAt: '2026-11-01T00:00:00Z',
        }),
      ];
      const bal = calculateSupplierBalance(entries);
      assert.equal(bal.totalGotMinor, 0);
      assert.equal(bal.totalGaveMinor, 1);
      assert.equal(bal.netBalanceMinor, -1);
      assert.equal(bal.balanceType, 'ADVANCE');

      const running = calculateSupplierRunningBalances(entries);
      assert.equal(running.length, 1);
      assert.equal(running[0]!.runningBalanceMinor, -1);
      assert.equal(running[0]!.runningBalanceMinor, bal.netBalanceMinor);
    });

    it('evaluates single OPENING_BALANCE variations without any transactions', () => {
      // 1. OB with YOU_GOT -> Payable
      const obGot = [
        makeSupplierEntry({
          id: 'ob-1',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GOT',
          amountMinor: 450000,
        }),
      ];
      const balGot = calculateSupplierBalance(obGot);
      assert.equal(balGot.openingBalanceMinor, 450000);
      assert.equal(balGot.openingPayableMinor, 450000);
      assert.equal(balGot.openingAdvanceMinor, 0);
      assert.equal(balGot.netBalanceMinor, 450000);
      assert.equal(balGot.balanceType, 'PAYABLE');
      const runGot = calculateSupplierRunningBalances(obGot);
      assert.equal(runGot[0]!.runningBalanceMinor, 450000);

      // 2. OB with YOU_GAVE -> Advance
      const obGave = [
        makeSupplierEntry({
          id: 'ob-2',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GAVE',
          amountMinor: 320000,
        }),
      ];
      const balGave = calculateSupplierBalance(obGave);
      assert.equal(balGave.openingBalanceMinor, -320000);
      assert.equal(balGave.openingPayableMinor, 0);
      assert.equal(balGave.openingAdvanceMinor, 320000);
      assert.equal(balGave.netBalanceMinor, -320000);
      assert.equal(balGave.balanceType, 'ADVANCE');
      const runGave = calculateSupplierRunningBalances(obGave);
      assert.equal(runGave[0]!.runningBalanceMinor, -320000);

      // 3. OB with null openingBalanceType -> Defaults to YOU_GOT (Payable)
      const obNull = [
        makeSupplierEntry({
          id: 'ob-3',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: null,
          amountMinor: 150000,
        }),
      ];
      const balNull = calculateSupplierBalance(obNull);
      assert.equal(balNull.openingBalanceMinor, 150000);
      assert.equal(balNull.openingPayableMinor, 150000);
      assert.equal(balNull.netBalanceMinor, 150000);
      assert.equal(balNull.balanceType, 'PAYABLE');
      const runNull = calculateSupplierRunningBalances(obNull);
      assert.equal(runNull[0]!.runningBalanceMinor, 150000);

      // 4. OB with undefined openingBalanceType -> Defaults to YOU_GOT (Payable)
      const obUndef = [
        makeSupplierEntry({
          id: 'ob-4',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: undefined,
          amountMinor: 280000,
        }),
      ];
      const balUndef = calculateSupplierBalance(obUndef);
      assert.equal(balUndef.openingBalanceMinor, 280000);
      assert.equal(balUndef.openingPayableMinor, 280000);
      assert.equal(balUndef.netBalanceMinor, 280000);
      assert.equal(balUndef.balanceType, 'PAYABLE');
      const runUndef = calculateSupplierRunningBalances(obUndef);
      assert.equal(runUndef[0]!.runningBalanceMinor, 280000);
    });

    it('handles 0-amount entries safely yielding SETTLED', () => {
      const zeroEntries = [
        makeSupplierEntry({
          id: 'zero-1',
          entryType: 'YOU_GOT',
          amountMinor: 0,
        }),
        makeSupplierEntry({
          id: 'zero-2',
          entryType: 'YOU_GAVE',
          amountMinor: 0,
        }),
      ];
      const bal = calculateSupplierBalance(zeroEntries);
      assert.equal(bal.netBalanceMinor, 0);
      assert.equal(bal.balanceType, 'SETTLED');
      const run = calculateSupplierRunningBalances(zeroEntries);
      assert.equal(run[0]!.runningBalanceMinor, 0);
      assert.equal(run[1]!.runningBalanceMinor, 0);
    });
  });

  describe('3. Opening Balance Variations with Additional Transactions', () => {
    it('tracks transitions from OB advance across exact settlement to payable', () => {
      // Opening Advance: ₹5,000 (500000 paise)
      // Purchase 1: ₹3,000 (300000 paise) -> net -₹2,000 (ADVANCE)
      // Purchase 2: ₹2,000 (200000 paise) -> net ₹0 (SETTLED)
      // Purchase 3: ₹4,000 (400000 paise) -> net +₹4,000 (PAYABLE)
      const entries: SupplierLedgerEntry[] = [
        makeSupplierEntry({
          id: '1-ob',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GAVE',
          amountMinor: 500000,
          occurredAt: '2026-11-01T00:00:00Z',
        }),
        makeSupplierEntry({
          id: '2-buy1',
          entryType: 'YOU_GOT',
          amountMinor: 300000,
          occurredAt: '2026-11-02T00:00:00Z',
        }),
        makeSupplierEntry({
          id: '3-buy2',
          entryType: 'YOU_GOT',
          amountMinor: 200000,
          occurredAt: '2026-11-03T00:00:00Z',
        }),
        makeSupplierEntry({
          id: '4-buy3',
          entryType: 'YOU_GOT',
          amountMinor: 400000,
          occurredAt: '2026-11-04T00:00:00Z',
        }),
      ];

      const running = calculateSupplierRunningBalances(entries);
      assert.equal(running[0]!.runningBalanceMinor, -500000);
      assert.equal(running[1]!.runningBalanceMinor, -200000);
      assert.equal(running[2]!.runningBalanceMinor, 0);
      assert.equal(running[3]!.runningBalanceMinor, 400000);

      // Verify prefix summaries match running balances exactly at each stage
      for (let i = 0; i < entries.length; i++) {
        const prefixSummary = calculateSupplierBalance(entries.slice(0, i + 1));
        assert.equal(prefixSummary.netBalanceMinor, running[i]!.runningBalanceMinor);
      }
    });

    it('tracks transitions from OB debt across exact settlement to advance', () => {
      // Opening Debt: ₹5,000 (500000 paise)
      // Payment 1: ₹2,000 (200000 paise) -> net +₹3,000 (PAYABLE)
      // Payment 2: ₹3,000 (300000 paise) -> net ₹0 (SETTLED)
      // Payment 3: ₹1,500 (150000 paise) -> net -₹1,500 (ADVANCE)
      const entries: SupplierLedgerEntry[] = [
        makeSupplierEntry({
          id: '1-ob',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GOT',
          amountMinor: 500000,
          occurredAt: '2026-11-01T00:00:00Z',
        }),
        makeSupplierEntry({
          id: '2-pay1',
          entryType: 'YOU_GAVE',
          amountMinor: 200000,
          occurredAt: '2026-11-02T00:00:00Z',
        }),
        makeSupplierEntry({
          id: '3-pay2',
          entryType: 'YOU_GAVE',
          amountMinor: 300000,
          occurredAt: '2026-11-03T00:00:00Z',
        }),
        makeSupplierEntry({
          id: '4-pay3',
          entryType: 'YOU_GAVE',
          amountMinor: 150000,
          occurredAt: '2026-11-04T00:00:00Z',
        }),
      ];

      const running = calculateSupplierRunningBalances(entries);
      assert.equal(running[0]!.runningBalanceMinor, 500000);
      assert.equal(running[1]!.runningBalanceMinor, 300000);
      assert.equal(running[2]!.runningBalanceMinor, 0);
      assert.equal(running[3]!.runningBalanceMinor, -150000);

      const finalBal = calculateSupplierBalance(entries);
      assert.equal(finalBal.netBalanceMinor, -150000);
      assert.equal(finalBal.balanceType, 'ADVANCE');
      assert.equal(running[running.length - 1]!.runningBalanceMinor, finalBal.netBalanceMinor);
    });

    it('correctly aggregates multiple opening balance entries in a single ledger', () => {
      // Rare scenario: multiple OB rows (e.g. from data migration or split opening balances)
      // OB 1: YOU_GOT 100,000
      // OB 2: YOU_GAVE 30,000
      // Net Opening: +70,000
      const entries: SupplierLedgerEntry[] = [
        makeSupplierEntry({
          id: 'ob-1',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GOT',
          amountMinor: 100000,
          occurredAt: '2026-11-01T00:00:00Z',
        }),
        makeSupplierEntry({
          id: 'ob-2',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GAVE',
          amountMinor: 30000,
          occurredAt: '2026-11-01T00:00:01Z',
        }),
      ];

      const bal = calculateSupplierBalance(entries);
      assert.equal(bal.openingPayableMinor, 100000);
      assert.equal(bal.openingAdvanceMinor, 30000);
      assert.equal(bal.openingBalanceMinor, 70000);
      assert.equal(bal.netBalanceMinor, 70000);
      assert.equal(bal.balanceType, 'PAYABLE');

      const running = calculateSupplierRunningBalances(entries);
      assert.equal(running[0]!.runningBalanceMinor, 100000);
      assert.equal(running[1]!.runningBalanceMinor, 70000);
      assert.equal(running[1]!.runningBalanceMinor, bal.netBalanceMinor);
    });
  });

  describe('4. Alternating Gave/Got Oscillations & Zero Crossings', () => {
    it('maintains strict cumulative invariants over 2,000 alternating equal entries', () => {
      // 1,000 pairs of (YOU_GOT ₹100, YOU_GAVE ₹100)
      const entries: SupplierLedgerEntry[] = [];
      const count = 2000;
      const amount = 10000; // ₹100 in paise

      for (let i = 0; i < count; i++) {
        const isGot = i % 2 === 0;
        entries.push(
          makeSupplierEntry({
            id: `entry-${String(i).padStart(4, '0')}`,
            entryType: isGot ? 'YOU_GOT' : 'YOU_GAVE',
            amountMinor: amount,
            occurredAt: new Date(Date.UTC(2026, 0, 1, 0, i, 0)).toISOString(),
          })
        );
      }

      const bal = calculateSupplierBalance(entries);
      assert.equal(bal.totalGotMinor, 1000 * amount);
      assert.equal(bal.totalGaveMinor, 1000 * amount);
      assert.equal(bal.netBalanceMinor, 0);
      assert.equal(bal.balanceType, 'SETTLED');

      const running = calculateSupplierRunningBalances(entries);
      assert.equal(running.length, count);

      for (let i = 0; i < count; i++) {
        const expectedBalance = i % 2 === 0 ? amount : 0;
        assert.equal(
          running[i]!.runningBalanceMinor,
          expectedBalance,
          `Failed oscillation at index ${i}`
        );
      }
      assert.equal(running[count - 1]!.runningBalanceMinor, bal.netBalanceMinor);
    });

    it('oscillates between payable and advance over asymmetrical alternating entries', () => {
      // YOU_GOT 15000, YOU_GAVE 20000 repeatedly
      // Step 0: +15000 (PAYABLE)
      // Step 1: -5000 (ADVANCE)
      // Step 2: +10000 (PAYABLE)
      // Step 3: -10000 (ADVANCE)
      // Step 4: +5000 (PAYABLE)
      // Step 5: -15000 (ADVANCE)
      // Step 6: 0 (SETTLED)
      const entries: SupplierLedgerEntry[] = [
        makeSupplierEntry({
          id: '1',
          entryType: 'YOU_GOT',
          amountMinor: 15000,
          occurredAt: '2026-11-01T01:00:00Z',
        }),
        makeSupplierEntry({
          id: '2',
          entryType: 'YOU_GAVE',
          amountMinor: 20000,
          occurredAt: '2026-11-01T02:00:00Z',
        }),
        makeSupplierEntry({
          id: '3',
          entryType: 'YOU_GOT',
          amountMinor: 15000,
          occurredAt: '2026-11-01T03:00:00Z',
        }),
        makeSupplierEntry({
          id: '4',
          entryType: 'YOU_GAVE',
          amountMinor: 20000,
          occurredAt: '2026-11-01T04:00:00Z',
        }),
        makeSupplierEntry({
          id: '5',
          entryType: 'YOU_GOT',
          amountMinor: 15000,
          occurredAt: '2026-11-01T05:00:00Z',
        }),
        makeSupplierEntry({
          id: '6',
          entryType: 'YOU_GAVE',
          amountMinor: 20000,
          occurredAt: '2026-11-01T06:00:00Z',
        }),
        makeSupplierEntry({
          id: '7',
          entryType: 'YOU_GOT',
          amountMinor: 15000,
          occurredAt: '2026-11-01T07:00:00Z',
        }),
      ];

      const running = calculateSupplierRunningBalances(entries);
      assert.equal(running[0]!.runningBalanceMinor, 15000);
      assert.equal(running[1]!.runningBalanceMinor, -5000);
      assert.equal(running[2]!.runningBalanceMinor, 10000);
      assert.equal(running[3]!.runningBalanceMinor, -10000);
      assert.equal(running[4]!.runningBalanceMinor, 5000);
      assert.equal(running[5]!.runningBalanceMinor, -15000);
      assert.equal(running[6]!.runningBalanceMinor, 0);

      const bal = calculateSupplierBalance(entries);
      assert.equal(bal.netBalanceMinor, 0);
      assert.equal(bal.balanceType, 'SETTLED');
      assert.equal(running[6]!.runningBalanceMinor, bal.netBalanceMinor);
    });
  });

  describe('5. Large Amounts & Paise Overflow Boundaries', () => {
    it('survives values far exceeding 32-bit signed integer (2^31 - 1 = 2,147,483,647 paise) without precision loss', () => {
      // 32-bit int limit in paise is ~ ₹2.14 crore
      // Merchant transactions for wholesale grain/textiles often reach ₹10 - ₹100 crore
      // ₹10 crore = 1,000,000,000 paise (fits in 32-bit signed int)
      // ₹50 crore = 5,000,000,000 paise (exceeds 32-bit signed int!)
      const FIFTY_CRORE_PAISE = 5_000_000_000;
      const entries: SupplierLedgerEntry[] = [
        makeSupplierEntry({
          id: 'large-1',
          entryType: 'YOU_GOT',
          amountMinor: FIFTY_CRORE_PAISE,
          occurredAt: '2026-11-01T00:00:00Z',
        }),
        makeSupplierEntry({
          id: 'large-2',
          entryType: 'YOU_GOT',
          amountMinor: FIFTY_CRORE_PAISE,
          occurredAt: '2026-11-02T00:00:00Z',
        }),
        makeSupplierEntry({
          id: 'large-3',
          entryType: 'YOU_GAVE',
          amountMinor: 3_000_000_000,
          occurredAt: '2026-11-03T00:00:00Z',
        }),
      ];

      const bal = calculateSupplierBalance(entries);
      assert.equal(bal.totalGotMinor, 10_000_000_000);
      assert.equal(bal.totalGaveMinor, 3_000_000_000);
      assert.equal(bal.netBalanceMinor, 7_000_000_000);
      assert.equal(bal.balanceType, 'PAYABLE');

      const running = calculateSupplierRunningBalances(entries);
      assert.equal(running[0]!.runningBalanceMinor, 5_000_000_000);
      assert.equal(running[1]!.runningBalanceMinor, 10_000_000_000);
      assert.equal(running[2]!.runningBalanceMinor, 7_000_000_000);
      assert.equal(running[2]!.runningBalanceMinor, bal.netBalanceMinor);
    });

    it('reaches 1 trillion rupees (10^14 paise) without floating-point degradation', () => {
      // JS Number.MAX_SAFE_INTEGER is 9,007,199,254,740,991 (~9 * 10^15)
      // 10^14 paise is ~₹1,000,000,000,000 (1 lakh crore), well within safe integer range
      const TRILLION_PAISE = 100_000_000_000_000;
      const entries: SupplierLedgerEntry[] = [
        makeSupplierEntry({
          id: 'huge-1',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GOT',
          amountMinor: TRILLION_PAISE,
          occurredAt: '2026-11-01T00:00:00Z',
        }),
        makeSupplierEntry({
          id: 'huge-2',
          entryType: 'YOU_GAVE',
          amountMinor: TRILLION_PAISE - 1, // Leaves exactly 1 paisa
          occurredAt: '2026-11-02T00:00:00Z',
        }),
      ];

      const bal = calculateSupplierBalance(entries);
      assert.equal(bal.openingPayableMinor, TRILLION_PAISE);
      assert.equal(bal.totalGaveMinor, TRILLION_PAISE - 1);
      assert.equal(bal.netBalanceMinor, 1);
      assert.equal(bal.balanceType, 'PAYABLE');

      const running = calculateSupplierRunningBalances(entries);
      assert.equal(running[0]!.runningBalanceMinor, TRILLION_PAISE);
      assert.equal(running[1]!.runningBalanceMinor, 1);
      assert.equal(running[1]!.runningBalanceMinor, bal.netBalanceMinor);
    });

    it('exact cancellation of large positive and large negative amounts', () => {
      const LARGE = 8_000_000_000_000; // 80,000 crore paise
      const entries: SupplierLedgerEntry[] = [
        makeSupplierEntry({
          id: 'c-1',
          entryType: 'YOU_GOT',
          amountMinor: LARGE,
          occurredAt: '2026-11-01T00:00:00Z',
        }),
        makeSupplierEntry({
          id: 'c-2',
          entryType: 'YOU_GAVE',
          amountMinor: LARGE,
          occurredAt: '2026-11-02T00:00:00Z',
        }),
      ];

      const bal = calculateSupplierBalance(entries);
      assert.equal(bal.netBalanceMinor, 0);
      assert.equal(bal.balanceType, 'SETTLED');

      const running = calculateSupplierRunningBalances(entries);
      assert.equal(running[0]!.runningBalanceMinor, LARGE);
      assert.equal(running[1]!.runningBalanceMinor, 0);
      assert.equal(running[1]!.runningBalanceMinor, bal.netBalanceMinor);
    });
  });

  describe('6. 1,000-Iteration Fuzz: Chronological Cumulative Invariant & Terminal Equality', () => {
    it('verifies every single row running balance matches prefix cumulative math for 1,000 randomized cases', () => {
      const rng = mulberry32(987654);
      const testCases = 1000;

      for (let testIdx = 0; testIdx < testCases; testIdx++) {
        const numEntries = Math.floor(rng() * 15) + 1; // 1 to 15 entries
        const entries: SupplierLedgerEntry[] = [];

        for (let j = 0; j < numEntries; j++) {
          const entryTypeRoll = rng();
          let entryType: SupplierLedgerEntry['entryType'];
          let openingBalanceType: SupplierLedgerEntry['openingBalanceType'] = null;

          if (entryTypeRoll < 0.15) {
            entryType = 'OPENING_BALANCE';
            openingBalanceType = rng() < 0.5 ? 'YOU_GOT' : 'YOU_GAVE';
          } else if (entryTypeRoll < 0.55) {
            entryType = 'YOU_GOT';
          } else {
            entryType = 'YOU_GAVE';
          }

          const isReversed = rng() < 0.15;
          const amountMinor = Math.floor(rng() * 1000000) + 1; // 1 to ₹10,000

          // Generate random dates, sometimes overlapping to test tie-breaking
          const day = Math.floor(rng() * 10) + 1;
          const hour = Math.floor(rng() * 24);
          const minute = Math.floor(rng() * 60);
          const occurredAt = new Date(Date.UTC(2026, 10, day, hour, minute, 0)).toISOString();

          entries.push(
            makeSupplierEntry({
              id: `fuzz-${testIdx}-${j}-${Math.random().toString(36).substring(2, 6)}`,
              entryType,
              openingBalanceType,
              amountMinor,
              status: isReversed ? 'REVERSED' : 'POSTED',
              occurredAt,
            })
          );
        }

        // Calculate both
        const summary = calculateSupplierBalance(entries);
        const running = calculateSupplierRunningBalances(entries);

        // INVARIANT 1: Output length must match input length
        assert.equal(running.length, entries.length);

        // INVARIANT 2: Terminal row running balance must equal netBalanceMinor
        const terminalRow = running[running.length - 1]!;
        assert.equal(
          terminalRow.runningBalanceMinor,
          summary.netBalanceMinor,
          `Terminal row mismatch at fuzz test ${testIdx}`
        );

        // INVARIANT 3: Deterministic chronological sorting
        for (let k = 0; k < running.length - 1; k++) {
          const timeA = new Date(running[k]!.occurredAt).getTime();
          const timeB = new Date(running[k + 1]!.occurredAt).getTime();
          assert.ok(
            timeA <= timeB ||
              (timeA === timeB && running[k]!.id.localeCompare(running[k + 1]!.id) <= 0),
            `Running balance sorting violated at fuzz test ${testIdx}, index ${k}`
          );
        }

        // INVARIANT 4: Every row matches cumulative balance of the sorted prefix
        for (let k = 0; k < running.length; k++) {
          const prefixEntries = running.slice(0, k + 1);
          const prefixSummary = calculateSupplierBalance(prefixEntries);
          assert.equal(
            running[k]!.runningBalanceMinor,
            prefixSummary.netBalanceMinor,
            `Prefix cumulative math failed at fuzz test ${testIdx}, row ${k}`
          );
        }
      }
    });
  });

  describe('7. Duality Property (Customer Ledger vs Supplier Ledger)', () => {
    it('proves Supplier Net Balance === -1 * Customer Net Balance for 500 arbitrary transaction streams', () => {
      const rng = mulberry32(424242);
      const testCases = 500;

      for (let t = 0; t < testCases; t++) {
        const numEntries = Math.floor(rng() * 12) + 1;
        const suppEntries: SupplierLedgerEntry[] = [];
        const custEntries: LedgerEntry[] = [];

        for (let j = 0; j < numEntries; j++) {
          const roll = rng();
          let entryType: SupplierLedgerEntry['entryType'];
          let openingBalanceType: SupplierLedgerEntry['openingBalanceType'] = null;

          if (roll < 0.2) {
            entryType = 'OPENING_BALANCE';
            openingBalanceType = rng() < 0.5 ? 'YOU_GOT' : 'YOU_GAVE';
          } else if (roll < 0.6) {
            entryType = 'YOU_GOT';
          } else {
            entryType = 'YOU_GAVE';
          }

          const amountMinor = Math.floor(rng() * 500000) + 1;
          const isReversed = rng() < 0.1;
          const occurredAt = new Date(Date.UTC(2026, 10, j + 1, 10, 0, 0)).toISOString();
          const id = `dual-${t}-${j}`;

          suppEntries.push(
            makeSupplierEntry({
              id,
              entryType,
              openingBalanceType,
              amountMinor,
              status: isReversed ? 'REVERSED' : 'POSTED',
              occurredAt,
            })
          );

          custEntries.push(
            makeCustomerEntry({
              id,
              entryType,
              openingBalanceType,
              amountMinor,
              status: isReversed ? 'REVERSED' : 'POSTED',
              occurredAt,
            })
          );
        }

        const suppBal = calculateSupplierBalance(suppEntries);
        const custBal = calculateCustomerBalance(custEntries);

        // INVARIANT 1: Net Balance Duality
        const expectedSuppNet = custBal.netBalanceMinor === 0 ? 0 : -custBal.netBalanceMinor;
        assert.equal(
          suppBal.netBalanceMinor,
          expectedSuppNet,
          `Duality failed at test ${t}: supp ${suppBal.netBalanceMinor} vs cust ${custBal.netBalanceMinor}`
        );

        // INVARIANT 2: Balance Type Opposition
        if (suppBal.netBalanceMinor > 0) {
          assert.equal(suppBal.balanceType, 'PAYABLE');
          assert.equal(custBal.balanceType, 'ADVANCE');
        } else if (suppBal.netBalanceMinor < 0) {
          assert.equal(suppBal.balanceType, 'ADVANCE');
          assert.equal(custBal.balanceType, 'RECEIVABLE');
        } else {
          assert.equal(suppBal.balanceType, 'SETTLED');
          assert.equal(custBal.balanceType, 'SETTLED');
        }

        // INVARIANT 3: Running Balance Row-by-Row Duality
        const suppRunning = calculateSupplierRunningBalances(suppEntries);
        const custRunning = calculateRunningBalances(custEntries);

        assert.equal(suppRunning.length, custRunning.length);
        for (let k = 0; k < suppRunning.length; k++) {
          const expectedRowRunning =
            custRunning[k]!.runningBalanceMinor === 0 ? 0 : -custRunning[k]!.runningBalanceMinor;
          assert.equal(
            suppRunning[k]!.runningBalanceMinor,
            expectedRowRunning,
            `Running balance duality failed at test ${t}, row ${k}`
          );
        }
      }
    });
  });

  describe('8. Timestamp Sorting & Tie-Breaking Stability', () => {
    it('produces identical running balance progression regardless of input permutation with identical timestamps', () => {
      const base: SupplierLedgerEntry[] = [
        makeSupplierEntry({
          id: 'id-1',
          entryType: 'YOU_GOT',
          amountMinor: 10000,
          occurredAt: '2026-11-01T12:00:00Z',
        }),
        makeSupplierEntry({
          id: 'id-2',
          entryType: 'YOU_GAVE',
          amountMinor: 3000,
          occurredAt: '2026-11-01T12:00:00Z',
        }),
        makeSupplierEntry({
          id: 'id-3',
          entryType: 'YOU_GOT',
          amountMinor: 5000,
          occurredAt: '2026-11-01T12:00:00Z',
        }),
        makeSupplierEntry({
          id: 'id-4',
          entryType: 'YOU_GAVE',
          amountMinor: 2000,
          occurredAt: '2026-11-01T12:00:00Z',
        }),
      ];

      const perms = [
        [...base],
        [...base].reverse(),
        [base[2]!, base[0]!, base[3]!, base[1]!],
        [base[3]!, base[2]!, base[1]!, base[0]!],
      ];

      const baseline = calculateSupplierRunningBalances(base);
      for (const p of perms) {
        const result = calculateSupplierRunningBalances(p);
        assert.deepEqual(
          result.map((r) => ({ id: r.id, running: r.runningBalanceMinor })),
          baseline.map((r) => ({ id: r.id, running: r.runningBalanceMinor }))
        );
      }
    });

    it('handles NaN and unparseable date strings gracefully via epoch 0 fallback', () => {
      const entries: SupplierLedgerEntry[] = [
        makeSupplierEntry({
          id: 'b',
          entryType: 'YOU_GOT',
          amountMinor: 20000,
          occurredAt: 'not-a-valid-date',
        }),
        makeSupplierEntry({
          id: 'a',
          entryType: 'YOU_GOT',
          amountMinor: 10000,
          occurredAt: 'invalid-date',
        }),
        makeSupplierEntry({
          id: 'c',
          entryType: 'YOU_GAVE',
          amountMinor: 5000,
          occurredAt: '2026-11-02T00:00:00Z',
        }),
      ];

      // 'not-a-valid-date' and 'invalid-date' parse to NaN, defaulting to 0
      // Tied at 0, tie-breaker: 'a' < 'b'
      // Then 'c' (2026 timestamp)
      const running = calculateSupplierRunningBalances(entries);
      assert.equal(running[0]!.id, 'a');
      assert.equal(running[0]!.runningBalanceMinor, 10000);
      assert.equal(running[1]!.id, 'b');
      assert.equal(running[1]!.runningBalanceMinor, 30000);
      assert.equal(running[2]!.id, 'c');
      assert.equal(running[2]!.runningBalanceMinor, 25000);

      const bal = calculateSupplierBalance(entries);
      assert.equal(bal.netBalanceMinor, 25000);
      assert.equal(running[2]!.runningBalanceMinor, bal.netBalanceMinor);
    });
  });

  describe('9. Aggregate Summary Invariants across Suppliers', () => {
    it('proves netPayableMinor === sum of all net balances across 1,000 supplier distributions', () => {
      const rng = mulberry32(112233);

      for (let t = 0; t < 1000; t++) {
        const numSuppliers = Math.floor(rng() * 20); // 0 to 19 suppliers
        const balances: Array<{ netBalanceMinor: number }> = [];
        let expectedNetSum = 0;

        for (let s = 0; s < numSuppliers; s++) {
          const roll = rng();
          let netMinor: number;
          if (roll < 0.4) {
            // Payable (> 0)
            netMinor = Math.floor(rng() * 1000000) + 1;
          } else if (roll < 0.8) {
            // Advance (< 0)
            netMinor = -(Math.floor(rng() * 1000000) + 1);
          } else {
            // Settled (0)
            netMinor = 0;
          }
          balances.push({ netBalanceMinor: netMinor });
          expectedNetSum += netMinor;
        }

        const agg = calculateSuppliersAggregateSummary(balances);

        // INVARIANT 1: Non-negativity of component totals
        assert.ok(agg.totalYouWillGiveMinor >= 0);
        assert.ok(agg.totalYouWillGetMinor >= 0);

        // INVARIANT 2: netPayableMinor === totalYouWillGiveMinor - totalYouWillGetMinor
        assert.equal(
          agg.netPayableMinor,
          agg.totalYouWillGiveMinor - agg.totalYouWillGetMinor,
          `Component subtraction invariant failed at test ${t}`
        );

        // INVARIANT 3: netPayableMinor === sum of netBalanceMinor
        assert.equal(
          agg.netPayableMinor,
          expectedNetSum,
          `Direct sum invariant failed at test ${t}`
        );
      }
    });
  });
});
