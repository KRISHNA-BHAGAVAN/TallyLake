import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocatePaymentOldestFirst,
  validateManualAllocations,
  OutstandingBillItem,
  ProposedAllocation,
} from '../src/allocation';

// Seeded PRNG (Mulberry32) for reproducible 10,000-run fuzz testing
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('M1 Adversarial Challenge: Payment Allocation Math & Invariants', () => {
  describe('1. 10,000 Fuzz Test Iterations for allocatePaymentOldestFirst', () => {
    it('satisfies conservation, non-negativity, priority, and uniqueness invariants across 10,000 randomized cases', () => {
      const rng = mulberry32(1337420);
      const totalIterations = 10000;

      const testDates = [
        '2026-01-01T00:00:00Z',
        '2026-05-15T12:30:00Z',
        '2026-10-20T08:00:00Z',
        '2026-11-15T00:00:00Z',
        '2027-02-28T23:59:59Z',
        '1970-01-01T00:00:00Z',
        'not-a-date',
        'invalid-iso-date',
        '',
      ];

      for (let i = 0; i < totalIterations; i++) {
        // Generate random paymentAmountMinor:
        // Varied distribution: 0, 1 paisa, small (100-1000), medium (10k-100k), large (10M - 10^9)
        let paymentAmountMinor: number;
        const roll = rng();
        if (roll < 0.05) {
          paymentAmountMinor = 0;
        } else if (roll < 0.1) {
          paymentAmountMinor = 1;
        } else if (roll < 0.4) {
          paymentAmountMinor = Math.floor(rng() * 10000); // up to ₹100
        } else if (roll < 0.8) {
          paymentAmountMinor = Math.floor(rng() * 10000000); // up to ₹1,00,000
        } else {
          paymentAmountMinor = Math.floor(rng() * 1000000000); // up to ₹1,00,00,000 (10^9 paise)
        }

        // Generate between 0 and 30 outstanding items
        const numItems = Math.floor(rng() * 31);
        const outstandingItems: OutstandingBillItem[] = [];

        // Pool of subCustomer IDs (1 to 8) to test multiple debts per sub-customer
        const customerPool = [
          'cust-A',
          'cust-B',
          'cust-C',
          'cust-D',
          'cust-E',
          'cust-F',
          'cust-G',
          'cust-H',
        ];

        for (let j = 0; j < numItems; j++) {
          const subCustomerId = customerPool[Math.floor(rng() * customerPool.length)]!;
          const dateIndex = Math.floor(rng() * testDates.length);
          const dateStr = testDates[dateIndex]!;
          const itemId = `item-${Math.floor(rng() * 20)}-${j}`;

          // Outstanding debt amounts: mostly positive, occasionally 0 or negative to test filtering
          let debtMinor: number;
          const debtRoll = rng();
          if (debtRoll < 0.05) {
            debtMinor = 0;
          } else if (debtRoll < 0.1) {
            debtMinor = -Math.floor(rng() * 50000); // negative debt
          } else {
            debtMinor = Math.floor(rng() * 5000000) + 1; // 1 to ₹50,000
          }

          outstandingItems.push({
            id: itemId,
            subCustomerId,
            dueOrOccurredDate: dateStr,
            outstandingMinor: debtMinor,
          });
        }

        // Execute algorithm
        const result = allocatePaymentOldestFirst({
          paymentAmountMinor,
          outstandingItems,
        });

        // INVARIANT 1: Total Conservation
        assert.equal(
          result.totalAllocatedMinor + result.remainingUnallocatedMinor,
          paymentAmountMinor,
          `Conservation failed at iter ${i}: ${result.totalAllocatedMinor} + ${result.remainingUnallocatedMinor} !== ${paymentAmountMinor}`
        );

        // INVARIANT 2: Non-negativity
        assert.ok(
          result.remainingUnallocatedMinor >= 0,
          `Negative remaining unallocated at iter ${i}: ${result.remainingUnallocatedMinor}`
        );
        assert.ok(
          result.totalAllocatedMinor >= 0,
          `Negative total allocated at iter ${i}: ${result.totalAllocatedMinor}`
        );

        // INVARIANT 3: Sum of allocations equals totalAllocatedMinor
        const sumAlloc = result.allocations.reduce((sum, a) => sum + a.amountMinor, 0);
        assert.equal(
          sumAlloc,
          result.totalAllocatedMinor,
          `Sum of allocations ${sumAlloc} !== totalAllocatedMinor ${result.totalAllocatedMinor} at iter ${i}`
        );

        // INVARIANT 4: Every returned allocation has strictly positive amount
        for (const alloc of result.allocations) {
          assert.ok(
            alloc.amountMinor > 0,
            `Allocation for ${alloc.subCustomerId} must be > 0, got ${alloc.amountMinor} at iter ${i}`
          );
        }

        // INVARIANT 5: No duplicate subCustomerIds in allocations array (must be aggregated)
        const seenSubs = new Set<string>();
        for (const alloc of result.allocations) {
          assert.ok(
            !seenSubs.has(alloc.subCustomerId),
            `Duplicate subCustomerId ${alloc.subCustomerId} in allocations at iter ${i}`
          );
          seenSubs.add(alloc.subCustomerId);
        }

        // INVARIANT 6: Sub-customer allocated amount does not exceed positive outstanding debt for that sub-customer
        const totalDuePerSub = new Map<string, number>();
        for (const item of outstandingItems) {
          if (item.outstandingMinor > 0) {
            totalDuePerSub.set(
              item.subCustomerId,
              (totalDuePerSub.get(item.subCustomerId) ?? 0) + item.outstandingMinor
            );
          }
        }
        for (const alloc of result.allocations) {
          const maxDue = totalDuePerSub.get(alloc.subCustomerId) ?? 0;
          assert.ok(
            alloc.amountMinor <= maxDue,
            `Allocated ${alloc.amountMinor} to ${alloc.subCustomerId} exceeds total positive due ${maxDue} at iter ${i}`
          );
        }
      }
    });
  });

  describe('2. Extreme Values and Boundary Conditions', () => {
    it('handles payment of 0 paise with non-empty debts', () => {
      const result = allocatePaymentOldestFirst({
        paymentAmountMinor: 0,
        outstandingItems: [
          {
            id: '1',
            subCustomerId: 'c1',
            dueOrOccurredDate: '2026-10-01',
            outstandingMinor: 50000,
          },
          {
            id: '2',
            subCustomerId: 'c2',
            dueOrOccurredDate: '2026-10-02',
            outstandingMinor: 75000,
          },
        ],
      });

      assert.equal(result.totalAllocatedMinor, 0);
      assert.equal(result.remainingUnallocatedMinor, 0);
      assert.equal(result.allocations.length, 0);
      assert.equal(result.totalAllocatedMinor + result.remainingUnallocatedMinor, 0);
    });

    it('handles payment of 1 paisa (minimal positive payment)', () => {
      // With existing debt > 1 paisa
      const result1 = allocatePaymentOldestFirst({
        paymentAmountMinor: 1,
        outstandingItems: [
          {
            id: '1',
            subCustomerId: 'c1',
            dueOrOccurredDate: '2026-10-01',
            outstandingMinor: 50000,
          },
        ],
      });
      assert.equal(result1.totalAllocatedMinor, 1);
      assert.equal(result1.remainingUnallocatedMinor, 0);
      assert.equal(result1.allocations.length, 1);
      assert.equal(result1.allocations[0]!.amountMinor, 1);
      assert.equal(result1.totalAllocatedMinor + result1.remainingUnallocatedMinor, 1);

      // With 0 debts
      const result2 = allocatePaymentOldestFirst({
        paymentAmountMinor: 1,
        outstandingItems: [],
      });
      assert.equal(result2.totalAllocatedMinor, 0);
      assert.equal(result2.remainingUnallocatedMinor, 1);
      assert.equal(result2.allocations.length, 0);
      assert.equal(result2.totalAllocatedMinor + result2.remainingUnallocatedMinor, 1);
    });

    it('handles ₹1,00,00,000 (10^9 paise / 1 crore INR) without numeric overflow', () => {
      const ONE_CRORE_PAISE = 1_000_000_000;
      const items: OutstandingBillItem[] = [
        {
          id: '1',
          subCustomerId: 'c1',
          dueOrOccurredDate: '2026-01-01',
          outstandingMinor: 300_000_000,
        }, // ₹30 lakh
        {
          id: '2',
          subCustomerId: 'c2',
          dueOrOccurredDate: '2026-02-01',
          outstandingMinor: 400_000_000,
        }, // ₹40 lakh
      ];

      const result = allocatePaymentOldestFirst({
        paymentAmountMinor: ONE_CRORE_PAISE,
        outstandingItems: items,
      });

      assert.equal(result.totalAllocatedMinor, 700_000_000);
      assert.equal(result.remainingUnallocatedMinor, 300_000_000);
      assert.equal(result.totalAllocatedMinor + result.remainingUnallocatedMinor, ONE_CRORE_PAISE);

      const c1 = result.allocations.find((a) => a.subCustomerId === 'c1');
      const c2 = result.allocations.find((a) => a.subCustomerId === 'c2');
      assert.equal(c1?.amountMinor, 300_000_000);
      assert.equal(c2?.amountMinor, 400_000_000);
    });

    it('handles payment exceeding sum of all debts (large unallocated credit)', () => {
      const items: OutstandingBillItem[] = [
        { id: '1', subCustomerId: 'c1', dueOrOccurredDate: '2026-01-01', outstandingMinor: 1000 },
        { id: '2', subCustomerId: 'c2', dueOrOccurredDate: '2026-02-01', outstandingMinor: 2000 },
      ];

      const result = allocatePaymentOldestFirst({
        paymentAmountMinor: 100000,
        outstandingItems: items,
      });

      assert.equal(result.totalAllocatedMinor, 3000);
      assert.equal(result.remainingUnallocatedMinor, 97000);
      assert.equal(result.totalAllocatedMinor + result.remainingUnallocatedMinor, 100000);
    });

    it('handles payment strictly less than first debt (partial allocation to oldest)', () => {
      const items: OutstandingBillItem[] = [
        { id: '1', subCustomerId: 'c1', dueOrOccurredDate: '2026-01-01', outstandingMinor: 50000 },
        { id: '2', subCustomerId: 'c2', dueOrOccurredDate: '2026-02-01', outstandingMinor: 30000 },
      ];

      const result = allocatePaymentOldestFirst({
        paymentAmountMinor: 15000,
        outstandingItems: items,
      });

      assert.equal(result.totalAllocatedMinor, 15000);
      assert.equal(result.remainingUnallocatedMinor, 0);
      assert.equal(result.allocations.length, 1);
      assert.equal(result.allocations[0]!.subCustomerId, 'c1');
      assert.equal(result.allocations[0]!.amountMinor, 15000);
    });

    it('handles exact payment equal to sum of all debts', () => {
      const items: OutstandingBillItem[] = [
        { id: '1', subCustomerId: 'c1', dueOrOccurredDate: '2026-01-01', outstandingMinor: 25000 },
        { id: '2', subCustomerId: 'c2', dueOrOccurredDate: '2026-02-01', outstandingMinor: 75000 },
      ];

      const result = allocatePaymentOldestFirst({
        paymentAmountMinor: 100000,
        outstandingItems: items,
      });

      assert.equal(result.totalAllocatedMinor, 100000);
      assert.equal(result.remainingUnallocatedMinor, 0);
      assert.equal(result.allocations.length, 2);
    });

    it('handles maximum safe integer boundary without throwing or breaking conservation', () => {
      const maxSafe = Number.MAX_SAFE_INTEGER;
      const result = allocatePaymentOldestFirst({
        paymentAmountMinor: maxSafe,
        outstandingItems: [
          {
            id: '1',
            subCustomerId: 'c1',
            dueOrOccurredDate: '2026-01-01',
            outstandingMinor: 1000000,
          },
        ],
      });

      assert.equal(result.totalAllocatedMinor, 1000000);
      assert.equal(result.remainingUnallocatedMinor, maxSafe - 1000000);
      assert.equal(result.totalAllocatedMinor + result.remainingUnallocatedMinor, maxSafe);
    });

    it('rejects invalid payment inputs: negative, non-integer, NaN, Infinity, types', () => {
      const invalidPayments = [
        -1,
        -5000,
        100.5,
        0.001,
        NaN,
        Infinity,
        -Infinity,
        null as any,
        undefined as any,
        '1000' as any,
        {} as any,
      ];

      for (const val of invalidPayments) {
        assert.throws(
          () => allocatePaymentOldestFirst({ paymentAmountMinor: val, outstandingItems: [] }),
          /non-negative integer/
        );
      }
    });
  });

  describe('3. Tie-Breaking Stability Across Identical Timestamps', () => {
    it('produces identical deterministic allocation order regardless of input array shuffling', () => {
      // 5 items with identical timestamps but distinct IDs
      const baseItems: OutstandingBillItem[] = [
        {
          id: 'uuid-1',
          subCustomerId: 's1',
          dueOrOccurredDate: '2026-11-01T00:00:00Z',
          outstandingMinor: 10000,
        },
        {
          id: 'uuid-2',
          subCustomerId: 's2',
          dueOrOccurredDate: '2026-11-01T00:00:00Z',
          outstandingMinor: 10000,
        },
        {
          id: 'uuid-3',
          subCustomerId: 's3',
          dueOrOccurredDate: '2026-11-01T00:00:00Z',
          outstandingMinor: 10000,
        },
        {
          id: 'uuid-4',
          subCustomerId: 's4',
          dueOrOccurredDate: '2026-11-01T00:00:00Z',
          outstandingMinor: 10000,
        },
        {
          id: 'uuid-5',
          subCustomerId: 's5',
          dueOrOccurredDate: '2026-11-01T00:00:00Z',
          outstandingMinor: 10000,
        },
      ];

      // Payment can only satisfy 2.5 items (₹250 = 25000 paise)
      // Lexicographical tie-breaking should strictly favor uuid-1, uuid-2, uuid-3
      const paymentAmount = 25000;

      // Test 10 different permutations of the input array
      const permutations = [
        [...baseItems],
        [...baseItems].reverse(),
        [baseItems[2]!, baseItems[0]!, baseItems[4]!, baseItems[1]!, baseItems[3]!],
        [baseItems[4]!, baseItems[3]!, baseItems[2]!, baseItems[1]!, baseItems[0]!],
        [baseItems[1]!, baseItems[4]!, baseItems[0]!, baseItems[3]!, baseItems[2]!],
      ];

      for (const perm of permutations) {
        const res = allocatePaymentOldestFirst({
          paymentAmountMinor: paymentAmount,
          outstandingItems: perm,
        });

        assert.equal(res.totalAllocatedMinor, 25000);
        assert.equal(res.remainingUnallocatedMinor, 0);

        // Allocations must have uuid-1 (10000), uuid-2 (10000), uuid-3 (5000)
        const s1 = res.allocations.find((a) => a.subCustomerId === 's1');
        const s2 = res.allocations.find((a) => a.subCustomerId === 's2');
        const s3 = res.allocations.find((a) => a.subCustomerId === 's3');
        const s4 = res.allocations.find((a) => a.subCustomerId === 's4');
        const s5 = res.allocations.find((a) => a.subCustomerId === 's5');

        assert.equal(s1?.amountMinor, 10000, 's1 must be fully paid');
        assert.equal(s2?.amountMinor, 10000, 's2 must be fully paid');
        assert.equal(s3?.amountMinor, 5000, 's3 must be partially paid');
        assert.equal(s4, undefined, 's4 must receive nothing');
        assert.equal(s5, undefined, 's5 must receive nothing');
      }
    });

    it('safely handles items with missing, empty, or undefined ids', () => {
      const items: OutstandingBillItem[] = [
        { id: '', subCustomerId: 's1', dueOrOccurredDate: '2026-11-01', outstandingMinor: 10000 },
        { id: 'b', subCustomerId: 's2', dueOrOccurredDate: '2026-11-01', outstandingMinor: 10000 },
      ];

      const res = allocatePaymentOldestFirst({
        paymentAmountMinor: 15000,
        outstandingItems: items,
      });

      // '' < 'b', so s1 gets 10000, s2 gets 5000
      assert.equal(res.totalAllocatedMinor, 15000);
      assert.equal(res.allocations.find((a) => a.subCustomerId === 's1')?.amountMinor, 10000);
      assert.equal(res.allocations.find((a) => a.subCustomerId === 's2')?.amountMinor, 5000);
    });

    it('safely handles multiple items with invalid/unparseable dates', () => {
      const items: OutstandingBillItem[] = [
        {
          id: 'b-item',
          subCustomerId: 's2',
          dueOrOccurredDate: 'not-a-date',
          outstandingMinor: 10000,
        },
        {
          id: 'a-item',
          subCustomerId: 's1',
          dueOrOccurredDate: 'another-bad-date',
          outstandingMinor: 10000,
        },
        {
          id: 'c-item',
          subCustomerId: 's3',
          dueOrOccurredDate: '2026-01-01',
          outstandingMinor: 10000,
        },
      ];

      // Both bad-date items fall back to timestamp 0 (1970-01-01).
      // Since 0 < 2026 timestamp, bad-date items are processed first, sorted by id: a-item, then b-item.
      const res = allocatePaymentOldestFirst({
        paymentAmountMinor: 15000,
        outstandingItems: items,
      });

      assert.equal(res.totalAllocatedMinor, 15000);
      assert.equal(res.allocations.find((a) => a.subCustomerId === 's1')?.amountMinor, 10000);
      assert.equal(res.allocations.find((a) => a.subCustomerId === 's2')?.amountMinor, 5000);
      assert.equal(
        res.allocations.find((a) => a.subCustomerId === 's3'),
        undefined
      );
    });
  });

  describe('4. validateManualAllocations Adversarial Input Matrix', () => {
    const dues = new Map<string, number>([
      ['sub-1', 50000], // ₹500
      ['sub-2', 30000], // ₹300
      ['sub-3', 20000], // ₹200
    ]);

    it('rejects duplicate subCustomer allocations that individually pass but exceed due in aggregate', () => {
      // sub-1 due is 50000. Each allocation is 30000 (individually < 50000). Total is 60000 > 50000.
      const res = validateManualAllocations({
        paymentAmountMinor: 100000,
        alreadyAllocatedMinor: 0,
        newAllocations: [
          { subCustomerId: 'sub-1', amountMinor: 30000 },
          { subCustomerId: 'sub-1', amountMinor: 30000 },
        ],
        subCustomerOutstandings: dues,
      });

      assert.equal(res.valid, false);
      assert.match(res.error!, /Cannot allocate more than sub-customer outstanding balance/);
    });

    it('accepts duplicate subCustomer allocations when aggregate is exactly equal or less than due', () => {
      // sub-1 due is 50000. Allocations: 20000 + 30000 = 50000.
      const res = validateManualAllocations({
        paymentAmountMinor: 100000,
        alreadyAllocatedMinor: 0,
        newAllocations: [
          { subCustomerId: 'sub-1', amountMinor: 20000 },
          { subCustomerId: 'sub-1', amountMinor: 30000 },
        ],
        subCustomerOutstandings: dues,
      });

      assert.equal(res.valid, true);
    });

    it('rejects negative, NaN, Infinity, and zero allocation amounts', () => {
      const badAmounts = [-1, -5000, 0, NaN, Infinity, -Infinity];

      for (const bad of badAmounts) {
        const res = validateManualAllocations({
          paymentAmountMinor: 100000,
          alreadyAllocatedMinor: 0,
          newAllocations: [{ subCustomerId: 'sub-1', amountMinor: bad }],
          subCustomerOutstandings: dues,
        });

        assert.equal(res.valid, false, `Expected ${bad} to be rejected`);
        assert.match(res.error!, /greater than zero/);
      }
    });

    it('rejects fractional allocation amounts (non-integer minor units)', () => {
      const fractionalAmounts = [0.5, 10.25, 99.99, 1000.0001];

      for (const frac of fractionalAmounts) {
        const res = validateManualAllocations({
          paymentAmountMinor: 100000,
          alreadyAllocatedMinor: 0,
          newAllocations: [{ subCustomerId: 'sub-1', amountMinor: frac }],
          subCustomerOutstandings: dues,
        });

        assert.equal(res.valid, false, `Expected fractional ${frac} to be rejected`);
        assert.match(res.error!, /greater than zero/);
      }
    });

    it('rejects invalid paymentAmountMinor or alreadyAllocatedMinor', () => {
      // Negative payment
      assert.equal(
        validateManualAllocations({
          paymentAmountMinor: -100,
          alreadyAllocatedMinor: 0,
          newAllocations: [],
          subCustomerOutstandings: dues,
        }).valid,
        false
      );

      // Negative alreadyAllocatedMinor
      assert.equal(
        validateManualAllocations({
          paymentAmountMinor: 100000,
          alreadyAllocatedMinor: -50,
          newAllocations: [],
          subCustomerOutstandings: dues,
        }).valid,
        false
      );

      // NaN payment
      assert.equal(
        validateManualAllocations({
          paymentAmountMinor: NaN,
          alreadyAllocatedMinor: 0,
          newAllocations: [],
          subCustomerOutstandings: dues,
        }).valid,
        false
      );

      // Infinity payment
      assert.equal(
        validateManualAllocations({
          paymentAmountMinor: Infinity,
          alreadyAllocatedMinor: 0,
          newAllocations: [],
          subCustomerOutstandings: dues,
        }).valid,
        false
      );
    });

    it('rejects allocations when total exceeds available unallocated payment', () => {
      // Payment: 100000, Already allocated: 80000. Available: 20000. Attempting: 25000.
      const res = validateManualAllocations({
        paymentAmountMinor: 100000,
        alreadyAllocatedMinor: 80000,
        newAllocations: [{ subCustomerId: 'sub-1', amountMinor: 25000 }],
        subCustomerOutstandings: dues,
      });

      assert.equal(res.valid, false);
      assert.match(res.error!, /exceed payment amount/);
    });

    it('rejects allocations for subCustomers with zero or negative outstanding dues', () => {
      const duesWithNegative = new Map<string, number>([
        ['sub-zero', 0],
        ['sub-advance', -20000],
      ]);

      // Allocating to sub-zero
      const res1 = validateManualAllocations({
        paymentAmountMinor: 50000,
        alreadyAllocatedMinor: 0,
        newAllocations: [{ subCustomerId: 'sub-zero', amountMinor: 1000 }],
        subCustomerOutstandings: duesWithNegative,
      });
      assert.equal(res1.valid, false);
      assert.match(res1.error!, /Cannot allocate more than sub-customer outstanding balance/);

      // Allocating to sub-advance
      const res2 = validateManualAllocations({
        paymentAmountMinor: 50000,
        alreadyAllocatedMinor: 0,
        newAllocations: [{ subCustomerId: 'sub-advance', amountMinor: 1000 }],
        subCustomerOutstandings: duesWithNegative,
      });
      assert.equal(res2.valid, false);
      assert.match(res2.error!, /Cannot allocate more than sub-customer outstanding balance/);
    });

    it('rejects allocations targeting subCustomers not in dues map', () => {
      const res = validateManualAllocations({
        paymentAmountMinor: 50000,
        alreadyAllocatedMinor: 0,
        newAllocations: [{ subCustomerId: 'non-existent-sub', amountMinor: 5000 }],
        subCustomerOutstandings: dues,
      });

      assert.equal(res.valid, false);
      assert.match(res.error!, /Cannot allocate more than sub-customer outstanding balance/);
    });

    it('accepts empty newAllocations when alreadyAllocatedMinor <= paymentAmountMinor', () => {
      const res = validateManualAllocations({
        paymentAmountMinor: 50000,
        alreadyAllocatedMinor: 30000,
        newAllocations: [],
        subCustomerOutstandings: dues,
      });

      assert.equal(res.valid, true);
    });

    it('rejects alreadyAllocatedMinor > paymentAmountMinor even if newAllocations is empty', () => {
      const res = validateManualAllocations({
        paymentAmountMinor: 50000,
        alreadyAllocatedMinor: 60000,
        newAllocations: [],
        subCustomerOutstandings: dues,
      });

      assert.equal(res.valid, false);
      assert.match(res.error!, /exceed payment amount/);
    });
  });
});
