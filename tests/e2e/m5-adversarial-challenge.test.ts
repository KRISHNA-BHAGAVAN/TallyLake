import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateHierarchyAssignment,
  calculateParentConsolidatedSummary,
  CustomerHierarchyNode,
  allocatePaymentOldestFirst,
  validateManualAllocations,
  OutstandingBillItem,
  ProposedAllocation,
} from '../../packages/core/src/index';
import {
  validateParentPaymentForm,
  validateAllocationInputs,
} from '../../apps/mobile/src/utils/validation';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import { initDatabase, resetDbInstance } from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  saveLocalLedgerEntry,
  saveLocalPayment,
  getCustomerAllocations,
  getLocalParentConsolidatedView,
} from '../../apps/mobile/src/db/local-queries';
import type { Customer, LedgerEntry, Payment } from '../../packages/contracts/src';

// Deterministic PRNG for reproducible adversarial fuzz testing
function pseudoRandom(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

describe('Empirical Challenge M5: Hierarchy Math, Payment Allocation & Conversion Invariants', () => {
  const businessId = '99999999-9999-4999-8999-999999999999';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  // =========================================================================
  // 1. Customer Conversion & Hierarchy Assignment Invariants
  // =========================================================================
  describe('1. Customer Conversion Validation (validateHierarchyAssignment)', () => {
    it('rejects self-parenting where customer.id matches targetParent.id', () => {
      const customerId = 'cust-self-123';
      const customer: CustomerHierarchyNode = {
        id: customerId,
        businessId,
        parentCustomerId: null,
      };
      const targetParent: CustomerHierarchyNode = {
        id: customerId,
        businessId,
        parentCustomerId: null,
      };

      const res = validateHierarchyAssignment({
        customer,
        targetParent,
        existingSubCustomersOfCustomer: [],
      });

      assert.equal(res.valid, false);
      assert.match(res.error || '', /cannot be its own parent/i);
    });

    it('rejects making a customer with active sub-customers into a sub-customer', () => {
      const parentCustomer: CustomerHierarchyNode = {
        id: 'cust-parent-existing',
        businessId,
        parentCustomerId: null,
      };
      const childCustomer: CustomerHierarchyNode = {
        id: 'cust-child-existing',
        businessId,
        parentCustomerId: parentCustomer.id,
      };
      const newTargetParent: CustomerHierarchyNode = {
        id: 'cust-grandparent-candidate',
        businessId,
        parentCustomerId: null,
      };

      const res = validateHierarchyAssignment({
        customer: parentCustomer,
        targetParent: newTargetParent,
        existingSubCustomersOfCustomer: [childCustomer],
      });

      assert.equal(res.valid, false);
      assert.match(res.error || '', /already has sub-customers/i);
    });

    it('rejects converting parent even if existing sub-customers are multiple or varied', () => {
      const parentCustomer: CustomerHierarchyNode = {
        id: 'cust-multi-parent',
        businessId,
        parentCustomerId: null,
      };
      const children: CustomerHierarchyNode[] = [
        { id: 'sc-1', businessId, parentCustomerId: parentCustomer.id },
        { id: 'sc-2', businessId, parentCustomerId: parentCustomer.id, isArchived: true },
        { id: 'sc-3', businessId, parentCustomerId: parentCustomer.id },
      ];
      const targetParent: CustomerHierarchyNode = {
        id: 'cust-target-1',
        businessId,
        parentCustomerId: null,
      };

      const res = validateHierarchyAssignment({
        customer: parentCustomer,
        targetParent,
        existingSubCustomersOfCustomer: children,
      });

      assert.equal(res.valid, false);
      assert.match(res.error || '', /already has sub-customers/i);
    });

    it('rejects setting a sub-customer as target parent (strictly enforces 1-level hierarchy)', () => {
      const candidate: CustomerHierarchyNode = {
        id: 'cust-candidate',
        businessId,
        parentCustomerId: null,
      };
      const targetParentWhichIsSubCustomer: CustomerHierarchyNode = {
        id: 'cust-sub-parent',
        businessId,
        parentCustomerId: 'cust-higher-parent', // Already a sub-customer
      };

      const res = validateHierarchyAssignment({
        customer: candidate,
        targetParent: targetParentWhichIsSubCustomer,
        existingSubCustomersOfCustomer: [],
      });

      assert.equal(res.valid, false);
      assert.match(res.error || '', /already a sub-customer.*1-level/i);
    });

    it('rejects setting an archived customer as target parent', () => {
      const candidate: CustomerHierarchyNode = {
        id: 'cust-candidate-2',
        businessId,
        parentCustomerId: null,
      };
      const archivedParent: CustomerHierarchyNode = {
        id: 'cust-archived-parent',
        businessId,
        parentCustomerId: null,
        isArchived: true,
      };

      const res = validateHierarchyAssignment({
        customer: candidate,
        targetParent: archivedParent,
        existingSubCustomersOfCustomer: [],
      });

      assert.equal(res.valid, false);
      assert.match(res.error || '', /archived/i);
    });

    it('rejects target parent from a different business tenant (cross-tenant security)', () => {
      const candidate: CustomerHierarchyNode = {
        id: 'cust-c1',
        businessId: 'tenant-aaa',
        parentCustomerId: null,
      };
      const foreignParent: CustomerHierarchyNode = {
        id: 'cust-p1',
        businessId: 'tenant-bbb',
        parentCustomerId: null,
      };

      const res = validateHierarchyAssignment({
        customer: candidate,
        targetParent: foreignParent,
        existingSubCustomersOfCustomer: [],
      });

      assert.equal(res.valid, false);
      assert.match(res.error || '', /same business/i);
    });

    it('rejects assignment when customer or parent has missing/empty businessId', () => {
      const candidate: CustomerHierarchyNode = {
        id: 'cust-c2',
        businessId: '',
        parentCustomerId: null,
      };
      const parent: CustomerHierarchyNode = {
        id: 'cust-p2',
        businessId: 'tenant-aaa',
        parentCustomerId: null,
      };

      const res1 = validateHierarchyAssignment({
        customer: candidate,
        targetParent: parent,
      });
      assert.equal(res1.valid, false);

      const res2 = validateHierarchyAssignment({
        customer: { id: 'cust-c3', businessId: 'tenant-aaa', parentCustomerId: null },
        targetParent: { id: 'cust-p3', businessId: '', parentCustomerId: null },
      });
      assert.equal(res2.valid, false);
    });

    it('allows detaching any sub-customer to become independent (targetParent = null)', () => {
      const subCustomer: CustomerHierarchyNode = {
        id: 'cust-sub-1',
        businessId,
        parentCustomerId: 'cust-parent-1',
      };

      const res = validateHierarchyAssignment({
        customer: subCustomer,
        targetParent: null,
      });

      assert.equal(res.valid, true);
    });

    it('allows valid re-parenting of a leaf sub-customer to another eligible parent', () => {
      const subCustomer: CustomerHierarchyNode = {
        id: 'cust-branch-1',
        businessId,
        parentCustomerId: 'cust-old-parent',
      };
      const newParent: CustomerHierarchyNode = {
        id: 'cust-new-parent',
        businessId,
        parentCustomerId: null,
        isArchived: false,
      };

      const res = validateHierarchyAssignment({
        customer: subCustomer,
        targetParent: newParent,
        existingSubCustomersOfCustomer: [],
      });

      assert.equal(res.valid, true);
    });
  });

  // =========================================================================
  // 2. Parent Consolidated Math & Advance Balance Scenarios
  // =========================================================================
  describe('2. Parent Consolidated Math & Advance Balance Scenarios', () => {
    it('verifies gross outstanding = parentOwnBalance + sum(subCustomers)', () => {
      const summary = calculateParentConsolidatedSummary({
        parentOwnBalanceMinor: 250000, // ₹2,500
        subCustomers: [
          { customerId: 'sc1', name: 'Branch 1', outstandingBalanceMinor: 150000 }, // ₹1,500
          { customerId: 'sc2', name: 'Branch 2', outstandingBalanceMinor: 350000 }, // ₹3,500
          { customerId: 'sc3', name: 'Branch 3', outstandingBalanceMinor: 0 },
        ],
        unallocatedCreditsMinor: 0,
      });

      assert.equal(summary.subCustomersGrossOutstandingMinor, 500000);
      assert.equal(summary.grossConsolidatedOutstandingMinor, 750000); // 2,500 + 5,000 = ₹7,500
      assert.equal(summary.netConsolidatedDueMinor, 750000);
      assert.equal(summary.netConsolidatedAdvanceMinor, 0);
      assert.equal(summary.balanceType, 'RECEIVABLE');
    });

    it('verifies net due is signed negative when unallocated credits exceed gross debt (Advance Balance)', () => {
      // Parent: ₹1,000, Branches: ₹2,000 + ₹1,500 = ₹4,500 gross. Unallocated payment = ₹7,000.
      const summary = calculateParentConsolidatedSummary({
        parentOwnBalanceMinor: 100000,
        subCustomers: [
          { customerId: 'sc1', name: 'Branch 1', outstandingBalanceMinor: 200000 },
          { customerId: 'sc2', name: 'Branch 2', outstandingBalanceMinor: 150000 },
        ],
        unallocatedCreditsMinor: 700000,
      });

      assert.equal(summary.grossConsolidatedOutstandingMinor, 450000); // ₹4,500
      assert.equal(summary.unallocatedCreditsMinor, 700000); // ₹7,000
      assert.equal(summary.netConsolidatedDueMinor, -250000); // -₹2,500 (signed invariant)
      assert.equal(summary.netConsolidatedAdvanceMinor, 250000); // ₹2,500 advance magnitude
      assert.equal(summary.balanceType, 'ADVANCE');
    });

    it('verifies advance balance when gross debt is 0 and parent holds unallocated payment', () => {
      const summary = calculateParentConsolidatedSummary({
        parentOwnBalanceMinor: 0,
        subCustomers: [
          { customerId: 'sc1', name: 'Branch 1', outstandingBalanceMinor: 0 },
          { customerId: 'sc2', name: 'Branch 2', outstandingBalanceMinor: 0 },
        ],
        unallocatedCreditsMinor: 500000, // ₹5,000 unallocated payment
      });

      assert.equal(summary.grossConsolidatedOutstandingMinor, 0);
      assert.equal(summary.netConsolidatedDueMinor, -500000);
      assert.equal(summary.netConsolidatedAdvanceMinor, 500000);
      assert.equal(summary.balanceType, 'ADVANCE');
    });

    it('verifies exact SETTLED balance when gross outstanding exactly equals unallocated credits', () => {
      const summary = calculateParentConsolidatedSummary({
        parentOwnBalanceMinor: 200000,
        subCustomers: [{ customerId: 'sc1', name: 'Branch 1', outstandingBalanceMinor: 300000 }],
        unallocatedCreditsMinor: 500000, // Exactly ₹5,000
      });

      assert.equal(summary.grossConsolidatedOutstandingMinor, 500000);
      assert.equal(summary.netConsolidatedDueMinor, 0);
      assert.equal(summary.netConsolidatedAdvanceMinor, 0);
      assert.equal(summary.balanceType, 'SETTLED');
    });

    it('supports direct subCustomerBalancesMinor array and parentBalanceMinor legacy alias', () => {
      const summary = calculateParentConsolidatedSummary({
        parentBalanceMinor: 300000, // Legacy alias
        subCustomerBalancesMinor: [100000, 200000, 400000], // Array of numbers
        unallocatedCreditsMinor: 150000,
      });

      assert.equal(summary.parentOwnBalanceMinor, 300000);
      assert.equal(summary.subCustomersGrossOutstandingMinor, 700000);
      assert.equal(summary.grossConsolidatedOutstandingMinor, 1000000);
      assert.equal(summary.netConsolidatedDueMinor, 850000);
      assert.equal(summary.netConsolidatedAdvanceMinor, 0);
      assert.equal(summary.balanceType, 'RECEIVABLE');
    });

    it('safely handles empty or omitted parameters defaulting all values to 0', () => {
      const summary = calculateParentConsolidatedSummary({});
      assert.equal(summary.parentOwnBalanceMinor, 0);
      assert.equal(summary.subCustomersGrossOutstandingMinor, 0);
      assert.equal(summary.grossConsolidatedOutstandingMinor, 0);
      assert.equal(summary.unallocatedCreditsMinor, 0);
      assert.equal(summary.netConsolidatedDueMinor, 0);
      assert.equal(summary.netConsolidatedAdvanceMinor, 0);
      assert.equal(summary.balanceType, 'SETTLED');
    });

    it('stress tests large financial volume (100 sub-customers, ₹10 Crore totals)', () => {
      const subCustomers = [];
      let expectedSubTotal = 0;
      for (let i = 0; i < 100; i++) {
        const bal = 10000000; // ₹1,00,000 each = 1 Crore total across 100
        subCustomers.push({
          customerId: `sc-${i}`,
          name: `Branch ${i}`,
          outstandingBalanceMinor: bal,
        });
        expectedSubTotal += bal;
      }

      const summary = calculateParentConsolidatedSummary({
        parentOwnBalanceMinor: 50000000, // ₹50 Lakhs (5 * 10^7)
        subCustomers,
        unallocatedCreditsMinor: 2000000000, // ₹2 Crores (2 * 10^9 paise) unallocated
      });

      const expectedGross = 50000000 + expectedSubTotal; // 1.05 Crores (1,050,000,000)
      assert.equal(summary.subCustomersGrossOutstandingMinor, expectedSubTotal);
      assert.equal(summary.grossConsolidatedOutstandingMinor, expectedGross);
      assert.equal(summary.netConsolidatedDueMinor, expectedGross - 2000000000); // -950,000,000 (Advance)
      assert.equal(summary.balanceType, 'ADVANCE');
      assert.equal(summary.netConsolidatedAdvanceMinor, 2000000000 - expectedGross);
    });
  });

  // =========================================================================
  // 3. Payment Allocation Conservation Invariant & Randomized Fuzzing
  // =========================================================================
  describe('3. Payment Allocation Invariants & Deterministic Fuzzing', () => {
    it('satisfies conservation invariant across 5,000 randomized allocation scenarios', () => {
      const rng = pseudoRandom(4294967);
      const totalRuns = 5000;

      for (let run = 0; run < totalRuns; run++) {
        // Payment amount: 0, 1 paisa, up to ₹1,00,00,000 (10^9 paise)
        let paymentAmountMinor = 0;
        const roll = rng();
        if (roll < 0.05) {
          paymentAmountMinor = 0;
        } else if (roll < 0.1) {
          paymentAmountMinor = 1;
        } else if (roll < 0.5) {
          paymentAmountMinor = Math.floor(rng() * 1000000); // up to ₹10,000
        } else {
          paymentAmountMinor = Math.floor(rng() * 100000000); // up to ₹10 Lakhs
        }

        // Generate between 0 and 20 debt items
        const numItems = Math.floor(rng() * 21);
        const outstandingItems: OutstandingBillItem[] = [];
        const customerIds = ['cust-1', 'cust-2', 'cust-3', 'cust-4', 'cust-5'];

        for (let j = 0; j < numItems; j++) {
          const debtMinor = Math.floor(rng() * 500000); // up to ₹5,000
          const subCustomerId = customerIds[Math.floor(rng() * customerIds.length)];
          const day = 1 + Math.floor(rng() * 28);
          const dateStr = `2026-10-${day.toString().padStart(2, '0')}T00:00:00Z`;

          outstandingItems.push({
            id: `bill-${run}-${j}`,
            subCustomerId,
            dueOrOccurredDate: dateStr,
            outstandingMinor: debtMinor,
          });
        }

        const result = allocatePaymentOldestFirst({
          paymentAmountMinor,
          outstandingItems,
        });

        // 1. Conservation invariant: totalAllocated + remainingUnallocated === paymentAmount
        const sumAllocations = result.allocations.reduce((sum, a) => sum + a.amountMinor, 0);
        assert.equal(
          sumAllocations,
          result.totalAllocatedMinor,
          `Allocations array sum must equal totalAllocatedMinor on run ${run}`
        );
        assert.equal(
          result.totalAllocatedMinor + result.remainingUnallocatedMinor,
          paymentAmountMinor,
          `Conservation invariant violated on run ${run}: totalAllocated=${result.totalAllocatedMinor}, remaining=${result.remainingUnallocatedMinor}, payment=${paymentAmountMinor}`
        );

        // 2. Non-negativity invariant
        assert.ok(result.totalAllocatedMinor >= 0);
        assert.ok(result.remainingUnallocatedMinor >= 0);
        for (const alloc of result.allocations) {
          assert.ok(alloc.amountMinor > 0, 'Every proposed allocation must be strictly positive');
        }

        // 3. Unique subCustomerId per allocation output
        const seenCusts = new Set<string>();
        for (const alloc of result.allocations) {
          assert.ok(
            !seenCusts.has(alloc.subCustomerId),
            'Duplicate subCustomerId in allocations output'
          );
          seenCusts.add(alloc.subCustomerId);
        }
      }
    });

    it('rejects invalid payment amount types (negative, NaN, Infinity, non-integer)', () => {
      const items: OutstandingBillItem[] = [
        {
          id: '1',
          subCustomerId: 'sc1',
          dueOrOccurredDate: '2026-10-01T00:00:00Z',
          outstandingMinor: 1000,
        },
      ];

      assert.throws(() =>
        allocatePaymentOldestFirst({ paymentAmountMinor: -50, outstandingItems: items })
      );
      assert.throws(() =>
        allocatePaymentOldestFirst({ paymentAmountMinor: NaN, outstandingItems: items })
      );
      assert.throws(() =>
        allocatePaymentOldestFirst({ paymentAmountMinor: Infinity, outstandingItems: items })
      );
      assert.throws(() =>
        allocatePaymentOldestFirst({ paymentAmountMinor: 100.5, outstandingItems: items })
      );
    });
  });

  // =========================================================================
  // 4. Tie-Breaker Stability with Identical Dates & Faulty Timestamps
  // =========================================================================
  describe('4. Deterministic Tie-Breaker Stability Across Identical Timestamps', () => {
    it('breaks ties deterministically using bill item id when dates are identical', () => {
      const items: OutstandingBillItem[] = [
        {
          id: 'item-Z',
          subCustomerId: 'sc-Z',
          dueOrOccurredDate: '2026-11-01T00:00:00Z',
          outstandingMinor: 50000,
        },
        {
          id: 'item-A',
          subCustomerId: 'sc-A',
          dueOrOccurredDate: '2026-11-01T00:00:00Z',
          outstandingMinor: 50000,
        },
        {
          id: 'item-M',
          subCustomerId: 'sc-M',
          dueOrOccurredDate: '2026-11-01T00:00:00Z',
          outstandingMinor: 50000,
        },
      ];

      // Payment is ₹750 (75,000 paise) — enough for 1 full debt and 1 partial debt
      const result = allocatePaymentOldestFirst({
        paymentAmountMinor: 75000,
        outstandingItems: items,
      });

      // Expected deterministic order by id: item-A (50000), then item-M (25000), item-Z gets 0
      assert.equal(result.allocations.length, 2);
      assert.equal(result.allocations[0].subCustomerId, 'sc-A');
      assert.equal(result.allocations[0].amountMinor, 50000);
      assert.equal(result.allocations[1].subCustomerId, 'sc-M');
      assert.equal(result.allocations[1].amountMinor, 25000);
    });

    it('preserves exact allocation order regardless of input array shuffling', () => {
      const itemsOrder1: OutstandingBillItem[] = [
        {
          id: 'bill-1',
          subCustomerId: 'sc-1',
          dueOrOccurredDate: '2026-11-10T00:00:00Z',
          outstandingMinor: 30000,
        },
        {
          id: 'bill-2',
          subCustomerId: 'sc-2',
          dueOrOccurredDate: '2026-11-10T00:00:00Z',
          outstandingMinor: 30000,
        },
        {
          id: 'bill-3',
          subCustomerId: 'sc-3',
          dueOrOccurredDate: '2026-11-10T00:00:00Z',
          outstandingMinor: 30000,
        },
      ];

      const itemsOrder2 = [itemsOrder1[2], itemsOrder1[0], itemsOrder1[1]]; // Shuffled

      const res1 = allocatePaymentOldestFirst({
        paymentAmountMinor: 50000,
        outstandingItems: itemsOrder1,
      });
      const res2 = allocatePaymentOldestFirst({
        paymentAmountMinor: 50000,
        outstandingItems: itemsOrder2,
      });

      assert.deepEqual(
        res1,
        res2,
        'Allocation output must be strictly identical regardless of input order'
      );
    });

    it('handles corrupted, unparseable date strings safely via epoch fallback', () => {
      const items: OutstandingBillItem[] = [
        {
          id: 'bill-valid-newer',
          subCustomerId: 'sc-1',
          dueOrOccurredDate: '2026-11-15T00:00:00Z',
          outstandingMinor: 20000,
        },
        {
          id: 'bill-corrupt-1',
          subCustomerId: 'sc-2',
          dueOrOccurredDate: 'invalid-iso-date',
          outstandingMinor: 20000,
        },
        {
          id: 'bill-corrupt-2',
          subCustomerId: 'sc-3',
          dueOrOccurredDate: 'another-bad-date',
          outstandingMinor: 20000,
        },
      ];

      // Corrupted dates parse as NaN -> safeTime fallback to 0 (epoch 1970).
      // Therefore corrupt-1 and corrupt-2 are considered older than 2026-11-15 and sorted by id.
      const res = allocatePaymentOldestFirst({
        paymentAmountMinor: 30000,
        outstandingItems: items,
      });

      assert.equal(res.totalAllocatedMinor, 30000);
      assert.equal(res.remainingUnallocatedMinor, 0);
      // 'bill-corrupt-1' comes before 'bill-corrupt-2' by id
      assert.equal(res.allocations[0].subCustomerId, 'sc-2');
      assert.equal(res.allocations[0].amountMinor, 20000);
      assert.equal(res.allocations[1].subCustomerId, 'sc-3');
      assert.equal(res.allocations[1].amountMinor, 10000);
    });
  });

  // =========================================================================
  // 5. Manual Allocation Edge Cases & Form Validation
  // =========================================================================
  describe('5. Manual Allocation Edge Cases & Validation Matrix', () => {
    const duesMap = new Map<string, number>([
      ['branch-1', 400000], // ₹4,000
      ['branch-2', 250000], // ₹2,500
      ['branch-3', 100000], // ₹1,000
    ]);

    it('rejects manual allocation allocating more than branch debt (core + UI)', () => {
      // 1. Core domain validation
      const coreRes = validateManualAllocations({
        paymentAmountMinor: 1000000,
        alreadyAllocatedMinor: 0,
        newAllocations: [{ subCustomerId: 'branch-1', amountMinor: 400001 }], // 1 paisa over debt
        subCustomerOutstandings: duesMap,
      });
      assert.equal(coreRes.valid, false);
      assert.match(coreRes.error || '', /Cannot allocate more than sub-customer outstanding/i);

      // 2. UI validation
      const uiRes = validateAllocationInputs({
        paymentAmountMinor: 1000000,
        alreadyAllocatedMinor: 0,
        allocationInputs: { 'branch-1': '4000.01' },
        subCustomerOutstandings: duesMap,
      });
      assert.equal(uiRes.valid, false);
      assert.ok(uiRes.errors['branch-1']);
      assert.match(uiRes.errors['branch-1'], /Cannot exceed debt of ₹4000.00/i);
    });

    it('rejects manual allocation allocating more than unallocated credit (payment - alreadyAllocated)', () => {
      // Payment: ₹5,000. Already allocated: ₹3,000. Available: ₹2,000.
      // Attempting to allocate ₹2,100 across branches.
      const coreRes = validateManualAllocations({
        paymentAmountMinor: 500000,
        alreadyAllocatedMinor: 300000,
        newAllocations: [
          { subCustomerId: 'branch-1', amountMinor: 150000 },
          { subCustomerId: 'branch-2', amountMinor: 60000 },
        ],
        subCustomerOutstandings: duesMap,
      });
      assert.equal(coreRes.valid, false);
      assert.match(coreRes.error || '', /exceed payment amount/i);

      const uiRes = validateAllocationInputs({
        paymentAmountMinor: 500000,
        alreadyAllocatedMinor: 300000,
        allocationInputs: {
          'branch-1': '1500',
          'branch-2': '600',
        },
        subCustomerOutstandings: duesMap,
      });
      assert.equal(uiRes.valid, false);
      assert.ok(uiRes.errors.form);
      assert.match(uiRes.errors.form, /exceeds available credit/i);
    });

    it('rejects multiple duplicate allocations to the same subCustomer that exceed debt in aggregate', () => {
      // branch-2 owes ₹2,500. Two allocations of ₹1,500 each = ₹3,000 > ₹2,500.
      const res = validateManualAllocations({
        paymentAmountMinor: 500000,
        alreadyAllocatedMinor: 0,
        newAllocations: [
          { subCustomerId: 'branch-2', amountMinor: 150000 },
          { subCustomerId: 'branch-2', amountMinor: 150000 },
        ],
        subCustomerOutstandings: duesMap,
      });
      assert.equal(res.valid, false);
      assert.match(res.error || '', /Cannot allocate more than sub-customer outstanding/i);
    });

    it('rejects invalid rupee inputs in UI form (negative, non-numeric, >2 decimals)', () => {
      const testCases = [
        { val: '-50', expectedMsg: /greater than ₹0/i },
        { val: '0', expectedMsg: /greater than ₹0/i },
        { val: 'abc', expectedMsg: /greater than ₹0/i },
        { val: '10.999', expectedMsg: /greater than ₹0/i },
      ];

      for (const tc of testCases) {
        const res = validateAllocationInputs({
          paymentAmountMinor: 500000,
          alreadyAllocatedMinor: 0,
          allocationInputs: { 'branch-1': tc.val },
          subCustomerOutstandings: duesMap,
        });
        assert.equal(res.valid, false, `Expected ${tc.val} to be rejected`);
        assert.match(res.errors['branch-1'] || '', tc.expectedMsg);
      }
    });

    it('accepts exact "Max Due" allocation matching branch debt to the paisa', () => {
      const res = validateAllocationInputs({
        paymentAmountMinor: 500000,
        alreadyAllocatedMinor: 0,
        allocationInputs: { 'branch-2': '2500' }, // Exactly ₹2,500
        subCustomerOutstandings: duesMap,
      });

      assert.equal(res.valid, true);
      assert.equal(res.allocationsToSave.length, 1);
      assert.equal(res.allocationsToSave[0].amountMinor, 250000);
      assert.equal(res.totalAllocatingMinor, 250000);
      assert.equal(res.remainingUnallocatedMinor, 250000);
    });

    it('validates parent payment creation form boundaries (validateParentPaymentForm)', () => {
      // Rejects empty, 0, negative
      assert.equal(validateParentPaymentForm({ amount: '' }).valid, false);
      assert.equal(validateParentPaymentForm({ amount: '0' }).valid, false);
      assert.equal(validateParentPaymentForm({ amount: '-500' }).valid, false);
      assert.equal(validateParentPaymentForm({ amount: '50.123' }).valid, false);

      // Rejects > ₹10,00,00,000
      assert.equal(validateParentPaymentForm({ amount: '100000001' }).valid, false);

      // Rejects reference > 100 chars, notes > 500 chars
      assert.equal(
        validateParentPaymentForm({ amount: '100', reference: 'x'.repeat(101) }).valid,
        false
      );
      assert.equal(
        validateParentPaymentForm({ amount: '100', notes: 'y'.repeat(501) }).valid,
        false
      );

      // Accepts valid
      const validRes = validateParentPaymentForm({
        amount: '15000.50',
        reference: 'UPI-REF-1234',
        notes: 'Monthly advance payment',
      });
      assert.equal(validRes.valid, true);
      assert.equal(validRes.amountMinor, 1500050);
    });
  });

  // =========================================================================
  // 6. End-to-End SQLite Hierarchy & Payment Allocation Workflow
  // =========================================================================
  describe('6. SQLite Hierarchy, Payment Allocation & Consolidated View Integration', () => {
    it('executes complete parent-branch workflow: ledger entry -> central payment -> FIFO allocation -> consolidated view', async () => {
      const parentId = 'cust-hq-01';
      const branch1Id = 'cust-br-01';
      const branch2Id = 'cust-br-02';

      // 1. Create Parent and Branches in SQLite
      const parentCustomer: Customer = {
        id: parentId,
        businessId,
        name: 'Metro Corporation HQ',
        phone: '+919876500001',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      };

      const branch1: Customer = {
        id: branch1Id,
        businessId,
        name: 'Metro North Branch',
        phone: '+919876500002',
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      };

      const branch2: Customer = {
        id: branch2Id,
        businessId,
        name: 'Metro South Branch',
        phone: '+919876500003',
        parentCustomerId: parentId,
        isArchived: false,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      };

      await saveLocalCustomer(parentCustomer);
      await saveLocalCustomer(branch1);
      await saveLocalCustomer(branch2);

      // 2. Post debits: Branch 1 owes ₹3,000 (dated Nov 2), Branch 2 owes ₹5,000 (dated Nov 5)
      const debitEntry1: LedgerEntry = {
        id: 'le-br1-01',
        businessId,
        customerId: branch1Id,
        entryType: 'YOU_GAVE',
        amountMinor: 300000, // ₹3,000
        currency: 'INR',
        occurredAt: '2026-11-02T10:00:00Z',
        dueDate: null,
        description: 'Goods supply North',
        paymentMethod: null,
        reference: 'INV-001',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-02T10:00:00Z',
        updatedAt: '2026-11-02T10:00:00Z',
      };

      const debitEntry2: LedgerEntry = {
        id: 'le-br2-01',
        businessId,
        customerId: branch2Id,
        entryType: 'YOU_GAVE',
        amountMinor: 500000, // ₹5,000
        currency: 'INR',
        occurredAt: '2026-11-05T10:00:00Z',
        dueDate: null,
        description: 'Goods supply South',
        paymentMethod: null,
        reference: 'INV-002',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-05T10:00:00Z',
        updatedAt: '2026-11-05T10:00:00Z',
      };

      await saveLocalLedgerEntry(debitEntry1);
      await saveLocalLedgerEntry(debitEntry2);

      // Pre-payment consolidated view: Gross = ₹8,000, Unallocated = ₹0, Net Due = ₹8,000 (RECEIVABLE)
      const preView = await getLocalParentConsolidatedView(parentId, businessId);
      assert.ok(preView);
      assert.equal(preView.summary.subCustomersGrossOutstandingMinor, 800000);
      assert.equal(preView.summary.grossConsolidatedOutstandingMinor, 800000);
      assert.equal(preView.summary.unallocatedCreditsMinor, 0);
      assert.equal(preView.summary.netConsolidatedDueMinor, 800000);
      assert.equal(preView.summary.balanceType, 'RECEIVABLE');

      // 3. Parent makes a central payment of ₹6,000 (unallocated)
      const paymentId = 'pay-parent-01';
      const initialPayment: Payment = {
        id: paymentId,
        businessId,
        customerId: parentId,
        amountMinor: 600000, // ₹6,000
        unallocatedAmountMinor: 600000,
        paymentDate: '2026-11-10T12:00:00Z',
        paymentMethod: 'BANK_TRANSFER',
        reference: 'NEFT-HQ-001',
        notes: 'November bulk settlement',
        createdAt: '2026-11-10T12:00:00Z',
        updatedAt: '2026-11-10T12:00:00Z',
        allocations: [],
      };

      await saveLocalPayment(initialPayment, []);

      // Unallocated payment recorded: Gross = ₹8,000, Unallocated = ₹6,000, Net Due = ₹2,000
      const midView = await getLocalParentConsolidatedView(parentId, businessId);
      assert.ok(midView);
      assert.equal(midView.summary.grossConsolidatedOutstandingMinor, 800000);
      assert.equal(midView.summary.unallocatedCreditsMinor, 600000);
      assert.equal(midView.summary.netConsolidatedDueMinor, 200000);
      assert.equal(midView.payments[0].allocations.length, 0);

      // 4. Distribute payment: Oldest first (Branch 1 gets ₹3,000, Branch 2 gets remaining ₹3,000)
      const debtItems: OutstandingBillItem[] = [
        {
          id: debitEntry1.id,
          subCustomerId: branch1Id,
          dueOrOccurredDate: debitEntry1.occurredAt,
          outstandingMinor: 300000,
        },
        {
          id: debitEntry2.id,
          subCustomerId: branch2Id,
          dueOrOccurredDate: debitEntry2.occurredAt,
          outstandingMinor: 500000,
        },
      ];

      const allocPlan = allocatePaymentOldestFirst({
        paymentAmountMinor: 600000,
        outstandingItems: debtItems,
      });

      assert.equal(allocPlan.totalAllocatedMinor, 600000);
      assert.equal(allocPlan.remainingUnallocatedMinor, 0);

      // Persist allocations
      const updatedPayment: Payment = {
        ...initialPayment,
        unallocatedAmountMinor: allocPlan.remainingUnallocatedMinor,
      };

      await saveLocalPayment(updatedPayment, allocPlan.allocations);

      // 5. Query allocations via getCustomerAllocations for each branch
      const branch1Allocs = await getCustomerAllocations(branch1Id);
      assert.equal(branch1Allocs.length, 1);
      assert.equal(branch1Allocs[0].subCustomerId, branch1Id);
      assert.equal(branch1Allocs[0].amountMinor, 300000);
      assert.equal(branch1Allocs[0].paymentReference, 'NEFT-HQ-001');

      const branch2Allocs = await getCustomerAllocations(branch2Id);
      assert.equal(branch2Allocs.length, 1);
      assert.equal(branch2Allocs[0].subCustomerId, branch2Id);
      assert.equal(branch2Allocs[0].amountMinor, 300000);

      // 6. Query parent consolidated view after allocation:
      // Note: In the local query, when an allocation is saved, a credit ledger entry is posted to the child ledger,
      // reducing branch debts.
      const postView = await getLocalParentConsolidatedView(parentId, businessId);
      assert.ok(postView);
      // Branch 1 debt was 3000 - 3000 = 0. Branch 2 debt was 5000 - 3000 = 2000.
      assert.equal(postView.summary.subCustomersGrossOutstandingMinor, 200000); // Only Branch 2 owes ₹2,000 now
      assert.equal(postView.summary.unallocatedCreditsMinor, 0); // Payment is 100% allocated
      assert.equal(postView.summary.netConsolidatedDueMinor, 200000);
      assert.equal(postView.payments[0].allocations.length, 2);
    });
  });
});
