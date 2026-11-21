import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStatementHtml,
  generatePartyStatementPdf,
  sharePartyStatementPdf,
  setMockPdfGenerator,
  setMockSharingFunction,
  resetMockPdfService,
  escapeHtml,
  formatAmount,
} from '../../apps/mobile/src/services/pdf-statement';
import {
  getSmsSettings,
  saveSmsSettings,
  validatePartyPhone,
  buildTransactionSmsUrl,
  dispatchTransactionSms,
  promptAndDispatchEntrySms,
  setMockSmsDispatcher,
  setMockPromptResolver,
  resetMockSmsService,
  DEFAULT_SMS_SETTINGS,
} from '../../apps/mobile/src/services/sms';
import {
  calculateCustomerBalance,
  calculateSupplierBalance,
  calculateRunningBalances,
  calculateSupplierRunningBalances,
  calculateCustomersAggregateSummary,
  calculateSuppliersAggregateSummary,
  validateHierarchyAssignment,
  calculateParentConsolidatedSummary,
  allocatePaymentOldestFirst,
  validateManualAllocations,
  validateCustomerToSupplierConversion,
  validateSupplierToCustomerConversion,
  mapCustomerEntryToSupplierEntry,
  mapSupplierEntryToCustomerEntry,
  verifyConversionBalanceInvariant,
  buildEntrySmsMessage,
  formatINR,
  filterReportEntries,
  calculateReportSummary,
} from '../../packages/core/src';
import {
  normalizeIndianPhoneNumber,
  validateAllocationInputs,
} from '../../apps/mobile/src/utils/validation';
import { getLocalDb, initDatabase, resetDbInstance } from '../../apps/mobile/src/db/sqlite';
import { resetTestDb, getActiveTestDb } from '../adapters/sqlite-test-adapter';
import { resetPlatform, Linking } from '../adapters/react-native-test-adapter';
import type { LedgerEntry, SupplierLedgerEntry } from '../../packages/contracts/src';

describe('Milestone M12 Adversarial Challenger 2: End-to-End Workflow & Ledger Invariants', () => {
  const businessId = '00000000-0000-0000-0000-000000000001';

  beforeEach(async () => {
    resetMockPdfService();
    resetMockSmsService();
    resetPlatform();
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  afterEach(() => {
    resetMockPdfService();
    resetMockSmsService();
    resetPlatform();
  });

  /* ========================================================================
   * Focus Area 1: Dual-Party Customer & Supplier Ledger Invariants & Symmetry
   * ======================================================================== */
  describe('Focus 1: Dual-Party Customer & Supplier Ledger Invariants', () => {
    it('1.1: Math Symmetry: Customer vs Supplier ledger math is strictly mirrored', () => {
      // Identical transaction stream for customer vs supplier
      // Customer: GAVE 5000 (receivable +5000), GOT 2000 (received -2000), net = +3000
      // Supplier: GAVE 5000 (payment -5000), GOT 2000 (debt +2000), net = -3000
      const customerEntries: LedgerEntry[] = [
        {
          id: 'c1',
          businessId,
          customerId: 'cust_1',
          entryType: 'YOU_GAVE',
          amountMinor: 500000,
          occurredAt: '2026-10-01T10:00:00Z',
          createdAt: '2026-10-01T10:00:00Z',
          updatedAt: '2026-10-01T10:00:00Z',
        },
        {
          id: 'c2',
          businessId,
          customerId: 'cust_1',
          entryType: 'YOU_GOT',
          amountMinor: 200000,
          occurredAt: '2026-10-02T10:00:00Z',
          createdAt: '2026-10-02T10:00:00Z',
          updatedAt: '2026-10-02T10:00:00Z',
        },
      ];

      const supplierEntries: SupplierLedgerEntry[] = [
        {
          id: 's1',
          businessId,
          supplierId: 'supp_1',
          entryType: 'YOU_GAVE',
          amountMinor: 500000,
          occurredAt: '2026-10-01T10:00:00Z',
          createdAt: '2026-10-01T10:00:00Z',
          updatedAt: '2026-10-01T10:00:00Z',
        },
        {
          id: 's2',
          businessId,
          supplierId: 'supp_1',
          entryType: 'YOU_GOT',
          amountMinor: 200000,
          occurredAt: '2026-10-02T10:00:00Z',
          createdAt: '2026-10-02T10:00:00Z',
          updatedAt: '2026-10-02T10:00:00Z',
        },
      ];

      const custBal = calculateCustomerBalance(customerEntries);
      const suppBal = calculateSupplierBalance(supplierEntries);

      assert.equal(custBal.totalGaveMinor, 500000);
      assert.equal(custBal.totalGotMinor, 200000);
      assert.equal(custBal.netBalanceMinor, 300000);
      assert.equal(custBal.balanceType, 'RECEIVABLE');

      assert.equal(suppBal.totalGaveMinor, 500000);
      assert.equal(suppBal.totalGotMinor, 200000);
      assert.equal(suppBal.netBalanceMinor, -300000);
      assert.equal(suppBal.balanceType, 'ADVANCE');

      // Exact negation invariant
      assert.equal(custBal.netBalanceMinor, -1 * suppBal.netBalanceMinor);
    });

    it('1.2: Opening Balance Symmetry: Opening balance types reflect opposite sides of ledger', () => {
      // Customer with Opening Balance YOU_GAVE: Customer owes us (+5000)
      const custOpeningGave = calculateCustomerBalance([
        {
          id: 'c_ob1',
          businessId,
          customerId: 'cust_ob1',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GAVE',
          amountMinor: 500000,
          occurredAt: '2026-09-01T00:00:00Z',
          createdAt: '2026-09-01T00:00:00Z',
          updatedAt: '2026-09-01T00:00:00Z',
        },
      ]);
      assert.equal(custOpeningGave.netBalanceMinor, 500000);
      assert.equal(custOpeningGave.balanceType, 'RECEIVABLE');

      // Supplier with Opening Balance YOU_GAVE: We gave advance to supplier (-5000)
      const suppOpeningGave = calculateSupplierBalance([
        {
          id: 's_ob1',
          businessId,
          supplierId: 'supp_ob1',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GAVE',
          amountMinor: 500000,
          occurredAt: '2026-09-01T00:00:00Z',
          createdAt: '2026-09-01T00:00:00Z',
          updatedAt: '2026-09-01T00:00:00Z',
        },
      ]);
      assert.equal(suppOpeningGave.netBalanceMinor, -500000);
      assert.equal(suppOpeningGave.balanceType, 'ADVANCE');
      assert.equal(custOpeningGave.netBalanceMinor, -1 * suppOpeningGave.netBalanceMinor);

      // Customer with Opening Balance YOU_GOT: Customer gave us advance (-3000)
      const custOpeningGot = calculateCustomerBalance([
        {
          id: 'c_ob2',
          businessId,
          customerId: 'cust_ob2',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GOT',
          amountMinor: 300000,
          occurredAt: '2026-09-01T00:00:00Z',
          createdAt: '2026-09-01T00:00:00Z',
          updatedAt: '2026-09-01T00:00:00Z',
        },
      ]);
      assert.equal(custOpeningGot.netBalanceMinor, -300000);
      assert.equal(custOpeningGot.balanceType, 'ADVANCE');

      // Supplier with Opening Balance YOU_GOT: We got goods on credit (+3000 payable)
      const suppOpeningGot = calculateSupplierBalance([
        {
          id: 's_ob2',
          businessId,
          supplierId: 'supp_ob2',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GOT',
          amountMinor: 300000,
          occurredAt: '2026-09-01T00:00:00Z',
          createdAt: '2026-09-01T00:00:00Z',
          updatedAt: '2026-09-01T00:00:00Z',
        },
      ]);
      assert.equal(suppOpeningGot.netBalanceMinor, 300000);
      assert.equal(suppOpeningGot.balanceType, 'PAYABLE');
      assert.equal(custOpeningGot.netBalanceMinor, -1 * suppOpeningGot.netBalanceMinor);
    });

    it('1.3: Round-Trip Role Conversion Losslessness: Customer -> Supplier -> Customer', () => {
      const originalEntries: LedgerEntry[] = [
        {
          id: 'entry-01',
          businessId,
          customerId: 'cust-x',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GAVE',
          amountMinor: 100000,
          occurredAt: '2026-01-01T10:00:00Z',
          description: 'Initial balance',
          reference: 'REF-01',
          paymentMethod: 'BANK_TRANSFER',
          status: 'POSTED',
          createdAt: '2026-01-01T10:00:00Z',
          updatedAt: '2026-01-01T10:00:00Z',
        },
        {
          id: 'entry-02',
          businessId,
          customerId: 'cust-x',
          entryType: 'YOU_GAVE',
          amountMinor: 450000,
          occurredAt: '2026-01-05T14:30:00Z',
          description: 'Sales goods',
          status: 'POSTED',
          createdAt: '2026-01-05T14:30:00Z',
          updatedAt: '2026-01-05T14:30:00Z',
        },
        {
          id: 'entry-03',
          businessId,
          customerId: 'cust-x',
          entryType: 'YOU_GOT',
          amountMinor: 200000,
          occurredAt: '2026-01-10T12:00:00Z',
          description: 'Payment received',
          paymentMethod: 'UPI',
          reference: 'UPI123456',
          status: 'POSTED',
          createdAt: '2026-01-10T12:00:00Z',
          updatedAt: '2026-01-10T12:00:00Z',
        },
        {
          id: 'entry-04',
          businessId,
          customerId: 'cust-x',
          entryType: 'YOU_GAVE',
          amountMinor: 50000,
          occurredAt: '2026-01-15T16:00:00Z',
          description: 'Cancelled entry',
          status: 'REVERSED',
          createdAt: '2026-01-15T16:00:00Z',
          updatedAt: '2026-01-15T16:00:00Z',
        },
      ];

      // Convert to supplier entries
      const supplierEntries = originalEntries.map((e) =>
        mapCustomerEntryToSupplierEntry(e as any, 'supp-x')
      );

      // Verify mapping
      for (let i = 0; i < originalEntries.length; i++) {
        const orig = originalEntries[i];
        const supp = supplierEntries[i];
        assert.equal(supp.id, orig.id);
        assert.equal(supp.supplierId, 'supp-x');
        assert.equal(supp.entryType, orig.entryType);
        assert.equal(supp.amountMinor, orig.amountMinor);
        assert.equal(supp.occurredAt, orig.occurredAt);
        assert.equal(supp.description, orig.description);
        assert.equal(supp.status, orig.status);
      }

      // Verify conversion mathematical invariant
      const custBal = calculateCustomerBalance(originalEntries);
      const suppBal = calculateSupplierBalance(supplierEntries as any);
      const invariantRes = verifyConversionBalanceInvariant({
        customerBalance: custBal,
        supplierBalance: suppBal,
      });
      assert.equal(invariantRes.invariantPreserved, true);
      assert.equal(custBal.netBalanceMinor, -1 * suppBal.netBalanceMinor);

      // Convert back to customer entries
      const roundTripCustEntries = supplierEntries.map((e) =>
        mapSupplierEntryToCustomerEntry(e as any, 'cust-x')
      );

      for (let i = 0; i < originalEntries.length; i++) {
        const orig = originalEntries[i];
        const roundTrip = roundTripCustEntries[i];
        assert.equal(roundTrip.id, orig.id);
        assert.equal(roundTrip.customerId, 'cust-x');
        assert.equal(roundTrip.entryType, orig.entryType);
        assert.equal(roundTrip.amountMinor, orig.amountMinor);
        assert.equal(roundTrip.occurredAt, orig.occurredAt);
        assert.equal(roundTrip.description, orig.description);
        assert.equal(roundTrip.status, orig.status);
      }

      const roundTripBal = calculateCustomerBalance(roundTripCustEntries as any);
      assert.equal(roundTripBal.netBalanceMinor, custBal.netBalanceMinor);
      assert.equal(roundTripBal.totalGaveMinor, custBal.totalGaveMinor);
      assert.equal(roundTripBal.totalGotMinor, custBal.totalGotMinor);
    });

    it('1.4: Multi-Party Aggregate Summaries: Conservation across customer & supplier lists', () => {
      // 10 customers with varying balances
      const customerBalances = [
        { netBalanceMinor: 100000 }, // +1000 (receivable / will get)
        { netBalanceMinor: -50000 }, // -500 (advance / will give)
        { netBalanceMinor: 250000 }, // +2500
        { netBalanceMinor: 0 }, // 0 (settled)
        { netBalanceMinor: -150000 }, // -1500
        { netBalanceMinor: 5000000 }, // +50000
      ];

      const custAgg = calculateCustomersAggregateSummary(customerBalances);
      // will get = 1000 + 2500 + 50000 = 53500 (5350000 minor)
      // will give = 500 + 1500 = 2000 (200000 minor)
      assert.equal(custAgg.totalYouWillGetMinor, 5350000);
      assert.equal(custAgg.totalYouWillGiveMinor, 200000);
      assert.equal(custAgg.netReceivableMinor, 5350000 - 200000);

      // 10 suppliers with varying balances
      const supplierBalances = [
        { netBalanceMinor: 300000 }, // +3000 (payable / will give)
        { netBalanceMinor: -100000 }, // -1000 (advance / will get)
        { netBalanceMinor: 0 }, // 0
        { netBalanceMinor: 750000 }, // +7500 (will give)
        { netBalanceMinor: -250000 }, // -2500 (will get)
      ];

      const suppAgg = calculateSuppliersAggregateSummary(supplierBalances);
      // will give = 3000 + 7500 = 10500 (1050000 minor)
      // will get = 1000 + 2500 = 3500 (350000 minor)
      assert.equal(suppAgg.totalYouWillGiveMinor, 1050000);
      assert.equal(suppAgg.totalYouWillGetMinor, 350000);
      assert.equal(suppAgg.netPayableMinor, 1050000 - 350000);
    });

    it('1.5: Running Balances: Strictly ordered chronologically, ignoring reversed entries', () => {
      const entries: LedgerEntry[] = [
        {
          id: 'e3',
          businessId,
          customerId: 'c1',
          entryType: 'YOU_GOT',
          amountMinor: 20000,
          occurredAt: '2026-03-01T12:00:00Z',
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'e1',
          businessId,
          customerId: 'c1',
          entryType: 'YOU_GAVE',
          amountMinor: 50000,
          occurredAt: '2026-01-01T10:00:00Z',
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'e2_reversed',
          businessId,
          customerId: 'c1',
          entryType: 'YOU_GAVE',
          amountMinor: 999999,
          occurredAt: '2026-02-01T10:00:00Z',
          status: 'REVERSED',
          createdAt: '',
          updatedAt: '',
        },
      ];

      const running = calculateRunningBalances(entries);
      assert.equal(running.length, 3);
      // First chronological: e1 (2026-01-01) -> balance 50000
      assert.equal(running[0].id, 'e1');
      assert.equal(running[0].runningBalanceMinor, 50000);

      // Second chronological: e2_reversed (2026-02-01) -> ignored, balance remains 50000
      assert.equal(running[1].id, 'e2_reversed');
      assert.equal(running[1].runningBalanceMinor, 50000);

      // Third chronological: e3 (2026-03-01) -> 50000 - 20000 = 30000
      assert.equal(running[2].id, 'e3');
      assert.equal(running[2].runningBalanceMinor, 30000);
    });
  });

  /* ========================================================================
   * Focus Area 2: Payment Allocation Invariants (Hierarchy & Priority)
   * ======================================================================== */
  describe('Focus 2: Payment Allocation & Hierarchy Invariants', () => {
    it('2.1: Hierarchy Invariants: Strict two-level constraints and cross-tenant rejections', () => {
      const parentNode = { id: 'parent-1', businessId, parentCustomerId: null };
      const subCustNode = { id: 'child-1', businessId, parentCustomerId: 'parent-1' };
      const independentNode = { id: 'indep-1', businessId, parentCustomerId: null };
      const otherTenantNode = {
        id: 'other-biz',
        businessId: 'diff-biz-id',
        parentCustomerId: null,
      };

      // Self parenting rejected
      const selfRes = validateHierarchyAssignment({
        customer: parentNode,
        targetParent: parentNode,
      });
      assert.equal(selfRes.valid, false);
      assert.match(selfRes.error!, /cannot be its own parent/i);

      // Linking across tenants rejected
      const tenantRes = validateHierarchyAssignment({
        customer: independentNode,
        targetParent: otherTenantNode,
      });
      assert.equal(tenantRes.valid, false);
      assert.match(tenantRes.error!, /same business/i);

      // Multi-level nesting rejected (child cannot become parent)
      const multiLevelRes = validateHierarchyAssignment({
        customer: independentNode,
        targetParent: subCustNode,
      });
      assert.equal(multiLevelRes.valid, false);
      assert.match(multiLevelRes.error!, /already a sub-customer/i);

      // Customer with children cannot be converted into a sub-customer
      const hasChildrenRes = validateHierarchyAssignment({
        customer: parentNode,
        targetParent: independentNode,
        existingSubCustomersOfCustomer: [subCustNode],
      });
      assert.equal(hasChildrenRes.valid, false);
      assert.match(hasChildrenRes.error!, /already has sub-customers/i);

      // Valid assignment
      const validRes = validateHierarchyAssignment({
        customer: independentNode,
        targetParent: parentNode,
      });
      assert.equal(validRes.valid, true);

      // Sub-customer cannot be converted directly to supplier
      const subToSupp = validateCustomerToSupplierConversion({
        customer: subCustNode,
        activeSubCustomerCount: 0,
      });
      assert.equal(subToSupp.valid, false);
      assert.equal(subToSupp.code, 'IS_SUB_CUSTOMER');

      // Parent with sub-customers cannot be converted directly to supplier
      const parentToSupp = validateCustomerToSupplierConversion({
        customer: parentNode,
        activeSubCustomerCount: 2,
      });
      assert.equal(parentToSupp.valid, false);
      assert.equal(parentToSupp.code, 'HAS_SUB_CUSTOMERS');
    });

    it('2.2: Consolidated Summary Conservation: Signed integer arithmetic without clamping', () => {
      // Parent owes 1000, 2 children owe 2000 and 3000. Total gross = 6000
      // Unallocated credit = 8000. Net consolidated due = 6000 - 8000 = -2000 (ADVANCE).
      const summary = calculateParentConsolidatedSummary({
        parentOwnBalanceMinor: 100000,
        subCustomerBalancesMinor: [200000, 300000],
        unallocatedCreditsMinor: 800000,
      });

      assert.equal(summary.grossConsolidatedOutstandingMinor, 600000);
      assert.equal(summary.unallocatedCreditsMinor, 800000);
      // Must NOT be clamped to 0
      assert.equal(summary.netConsolidatedDueMinor, -200000);
      assert.equal(summary.netConsolidatedAdvanceMinor, 200000);
      assert.equal(summary.balanceType, 'ADVANCE');
    });

    it('2.3: Oldest-First Allocation: Mathematical Conservation & Priority Invariant', () => {
      // 3 outstanding debts:
      // Item A: 2026-01-01, ₹500 (50000 minor)
      // Item B: 2026-02-01, ₹700 (70000 minor)
      // Item C: 2026-03-01, ₹1000 (100000 minor)
      const debts = [
        { id: 'b', subCustomerId: 'sc2', dueOrOccurredDate: '2026-02-01', outstandingMinor: 70000 },
        {
          id: 'c',
          subCustomerId: 'sc3',
          dueOrOccurredDate: '2026-03-01',
          outstandingMinor: 100000,
        },
        { id: 'a', subCustomerId: 'sc1', dueOrOccurredDate: '2026-01-01', outstandingMinor: 50000 },
      ];

      // Test 1: Partial payment to oldest only (₹300)
      const res1 = allocatePaymentOldestFirst({
        paymentAmountMinor: 30000,
        outstandingItems: debts,
      });
      assert.equal(res1.totalAllocatedMinor, 30000);
      assert.equal(res1.remainingUnallocatedMinor, 0);
      assert.equal(res1.allocations.length, 1);
      assert.equal(res1.allocations[0].subCustomerId, 'sc1');
      assert.equal(res1.allocations[0].amountMinor, 30000);

      // Test 2: Payment covers item A completely, partial item B (₹900)
      const res2 = allocatePaymentOldestFirst({
        paymentAmountMinor: 90000,
        outstandingItems: debts,
      });
      assert.equal(res2.totalAllocatedMinor, 90000);
      assert.equal(res2.remainingUnallocatedMinor, 0);
      assert.equal(res2.allocations.length, 2);
      assert.equal(res2.allocations.find((a) => a.subCustomerId === 'sc1')?.amountMinor, 50000);
      assert.equal(res2.allocations.find((a) => a.subCustomerId === 'sc2')?.amountMinor, 40000);
      // Item C must receive ZERO because older Item B was not fully satisfied
      assert.equal(
        res2.allocations.find((a) => a.subCustomerId === 'sc3'),
        undefined
      );

      // Test 3: Overpayment (₹2500 against ₹2200 total debt)
      const res3 = allocatePaymentOldestFirst({
        paymentAmountMinor: 250000,
        outstandingItems: debts,
      });
      assert.equal(res3.totalAllocatedMinor, 220000);
      assert.equal(res3.remainingUnallocatedMinor, 30000);
      // Conservation check: totalAllocated + remainingUnallocated === paymentAmount
      assert.equal(res3.totalAllocatedMinor + res3.remainingUnallocatedMinor, 250000);
      assert.equal(res3.allocations.find((a) => a.subCustomerId === 'sc1')?.amountMinor, 50000);
      assert.equal(res3.allocations.find((a) => a.subCustomerId === 'sc2')?.amountMinor, 70000);
      assert.equal(res3.allocations.find((a) => a.subCustomerId === 'sc3')?.amountMinor, 100000);

      // Test 4: Zero payment
      const res4 = allocatePaymentOldestFirst({
        paymentAmountMinor: 0,
        outstandingItems: debts,
      });
      assert.equal(res4.totalAllocatedMinor, 0);
      assert.equal(res4.remainingUnallocatedMinor, 0);
      assert.equal(res4.allocations.length, 0);
    });

    it('2.4: Manual Allocation Validation: Aggregates duplicates and enforces debt bounds', () => {
      const duesMap = new Map([
        ['sub1', 100000], // ₹1000 due
        ['sub2', 50000], // ₹500 due
      ]);

      // Duplicate allocations for sub1 that sum to 1200 (exceeds 1000 due)
      const checkOverDue = validateManualAllocations({
        paymentAmountMinor: 200000,
        alreadyAllocatedMinor: 0,
        newAllocations: [
          { subCustomerId: 'sub1', amountMinor: 70000 },
          { subCustomerId: 'sub1', amountMinor: 50000 },
        ],
        subCustomerOutstandings: duesMap,
      });
      assert.equal(checkOverDue.valid, false);
      assert.match(checkOverDue.error!, /cannot allocate more than sub-customer outstanding/i);

      // Exceeds available payment
      const checkOverPayment = validateManualAllocations({
        paymentAmountMinor: 100000,
        alreadyAllocatedMinor: 80000,
        newAllocations: [{ subCustomerId: 'sub2', amountMinor: 30000 }],
        subCustomerOutstandings: duesMap,
      });
      assert.equal(checkOverPayment.valid, false);
      assert.match(checkOverPayment.error!, /exceed payment amount/i);

      // Valid allocation
      const checkValid = validateManualAllocations({
        paymentAmountMinor: 100000,
        alreadyAllocatedMinor: 20000,
        newAllocations: [
          { subCustomerId: 'sub1', amountMinor: 50000 },
          { subCustomerId: 'sub2', amountMinor: 30000 },
        ],
        subCustomerOutstandings: duesMap,
      });
      assert.equal(checkValid.valid, true);
    });
  });

  /* ========================================================================
   * Focus Area 3: PDF Generation Under Extreme Character Sets & Massive Scale
   * ======================================================================== */
  describe('Focus 3: PDF Generation Stress, Unicode & Scale Invariants', () => {
    it('3.1: Massive History Scale: 2,500 transactions render accurately without memory exhaustion', () => {
      const startMs = Date.now();
      const largeEntryCount = 2500;
      const massiveEntries: any[] = [];
      let expectedDebit = 0;
      let expectedCredit = 0;

      for (let i = 0; i < largeEntryCount; i++) {
        const isGave = i % 2 === 0;
        const amountMinor = 1000 + (i % 500);
        if (isGave) expectedDebit += amountMinor;
        else expectedCredit += amountMinor;

        massiveEntries.push({
          id: `tx-${i}`,
          occurredAt: `2026-05-${String((i % 28) + 1).padStart(2, '0')}T10:00:00Z`,
          entryType: isGave ? 'YOU_GAVE' : 'YOU_GOT',
          amountMinor,
          description: `Transaction #${i} at scale`,
          reference: `REF-${i}`,
          status: 'POSTED',
        });
      }

      const html = buildStatementHtml({
        businessName: 'Scale Enterprises',
        party: {
          name: 'Massive Customer',
          phone: '+91 98765 43210',
          partyType: 'CUSTOMER',
        },
        partyType: 'CUSTOMER',
        entries: massiveEntries,
      });

      const durationMs = Date.now() - startMs;
      assert.ok(
        durationMs < 1000,
        `Generation of 2,500 rows took ${durationMs}ms (should be < 1000ms)`
      );
      assert.ok(html.length > 500000, 'HTML output should be comprehensive (>500KB)');

      // Verify Grand Totals are accurately embedded in HTML
      const expectedNet = Math.abs(expectedDebit - expectedCredit);
      assert.ok(html.includes(formatAmount(expectedDebit)), 'Total Debit must match');
      assert.ok(html.includes(formatAmount(expectedCredit)), 'Total Credit must match');
      assert.ok(html.includes(formatAmount(expectedNet)), 'Net balance must match');
      assert.ok(html.includes(`No. of Entries: ${largeEntryCount}`), 'Count must match');
    });

    it('3.2: Extreme Character Sets & XSS Neutralization: Handles Unicode scripts, Emojis, RTL & script injection', () => {
      const maliciousParty = {
        name: '<script>alert("pwned")</script> శ్రీ కృష్ణ ట్రేడర్స్ (Sri Krishna) 🚀 & Co.',
        phone: '+91 98765 43210"><img src=x onerror=alert(1)>',
        address: 'D.No: 12-3/4, నరసరావుపేట, గుంటూరు, AP - 522601; <svg/onload=alert(2)>',
        gstin: "37AAAAA0000A1Z5' OR '1'='1",
        partyType: 'CUSTOMER' as const,
      };

      const maliciousEntries: any[] = [
        {
          id: 'mal-1',
          occurredAt: '2026-06-01T10:00:00Z',
          entryType: 'YOU_GAVE',
          amountMinor: 100000,
          description:
            '<iframe src="javascript:alert(3)"></iframe> Payment for బియ్యం బస్తాలు 🌾 & డ్రై ఫ్రూట్స్',
          reference: 'REF-"><script>',
          paymentMethod: 'UPI <b onmouseover=alert(4)>Hover</b>',
          status: 'POSTED',
        },
      ];

      const html = buildStatementHtml({
        businessName: 'రైతు బజార్ & Farmers Market 🚜 <script>',
        party: maliciousParty,
        partyType: 'CUSTOMER',
        entries: maliciousEntries,
      });

      // Assert NO unescaped malicious tags exist
      assert.ok(!html.includes('<script>'), 'Must not contain raw <script>');
      assert.ok(!html.includes('</script>'), 'Must not contain raw </script>');
      assert.ok(!html.includes('<img src=x'), 'Must not contain raw <img src=x');
      assert.ok(!html.includes('<svg/onload'), 'Must not contain raw <svg/onload');
      assert.ok(!html.includes('<iframe'), 'Must not contain raw <iframe');
      assert.ok(!html.includes('<b onmouseover'), 'Must not contain raw <b onmouseover');

      // Assert escaped characters and valid Unicode exist
      assert.ok(html.includes('&lt;script&gt;'), 'Must contain escaped &lt;script&gt;');
      assert.ok(html.includes('శ్రీ కృష్ణ ట్రేడర్స్'), 'Telugu Unicode must be intact');
      assert.ok(html.includes('నరసరావుపేట'), 'Telugu address must be intact');
      assert.ok(html.includes('బియ్యం బస్తాలు'), 'Telugu details must be intact');
      assert.ok(html.includes('🌾'), 'Food emoji must be preserved');
      assert.ok(html.includes('🚜'), 'Tractor emoji must be preserved');
    });

    it('3.3: Boundary & Missing Fields: Empty statement, null fields and zero balances', () => {
      const html = buildStatementHtml({
        party: {
          name: 'Zero Balance Party',
          phone: null,
          partyType: 'SUPPLIER',
        },
        partyType: 'SUPPLIER',
        entries: [],
      });

      assert.ok(html.includes('Zero Balance Party Statement'), 'Statement title rendered');
      assert.ok(html.includes('Phone Number: N/A'), 'Fallback phone rendered');
      assert.ok(html.includes('No. of Entries: 0'), 'Zero entries count rendered');
      assert.ok(html.includes('Settled up'), 'Net balance settled text rendered');
      assert.ok(html.includes('₹0.00'), 'Zero amount formatted');
    });
  });

  /* ========================================================================
   * Focus Area 4: SMS Settings Mutations & Phone Validation Edge Cases
   * ======================================================================== */
  describe('Focus 4: SMS Settings SQLite Mutations & Phone Validation', () => {
    it('4.1: SQLite local_settings: Concurrent read/write mutations and partial update safety', async () => {
      // Initialize with default
      const initial = await getSmsSettings();
      assert.equal(initial.globalFreeSmsEnabled, true);
      assert.equal(initial.preferredSimSlot, 1);
      assert.equal(initial.defaultLanguage, 'English');

      // Partial mutation: update only preferredSimSlot
      await saveSmsSettings({ preferredSimSlot: 2 });
      const afterSlot = await getSmsSettings();
      assert.equal(afterSlot.preferredSimSlot, 2);
      assert.equal(
        afterSlot.globalFreeSmsEnabled,
        true,
        'globalFreeSmsEnabled should remain untouched'
      );
      assert.equal(afterSlot.defaultLanguage, 'English', 'defaultLanguage should remain untouched');

      // Concurrent update stress: 20 simultaneous writes with differing settings
      const writes = Array.from({ length: 20 }, (_, idx) =>
        saveSmsSettings({
          sim1Carrier: `Sim 1 - Carrier ${idx}`,
          defaultLanguage: idx % 2 === 0 ? 'Telugu' : 'Hindi',
        })
      );
      await Promise.all(writes);

      // Verify DB remains uncorrupted
      const finalSettings = await getSmsSettings();
      assert.ok(['Telugu', 'Hindi'].includes(finalSettings.defaultLanguage));
      assert.ok(finalSettings.sim1Carrier.startsWith('Sim 1 - Carrier'));
      assert.equal(finalSettings.preferredSimSlot, 2, 'Preferred SIM slot 2 preserved');
    });

    it('4.2: Phone Normalization Edge Cases: All valid Indian mobile forms & rigorous rejections', () => {
      // Valid inputs
      const validCases = [
        ['9876543210', '+919876543210'],
        [' 9876543210 ', '+919876543210'],
        ['09876543210', '+919876543210'],
        ['919876543210', '+919876543210'],
        ['+919876543210', '+919876543210'],
        ['+91 98765 43210', '+919876543210'],
        ['+91 (9876) 543-210', '+919876543210'],
        ['+91-87654-32109', '+918765432109'],
        ['7123456789', '+917123456789'],
        ['6987654321', '+916987654321'],
      ];

      for (const [raw, expected] of validCases) {
        const res = normalizeIndianPhoneNumber(raw);
        assert.equal(res.valid, true, `Expected valid for "${raw}"`);
        assert.equal(res.normalized, expected, `Mismatch for "${raw}"`);
      }

      // Invalid inputs
      const invalidCases = [
        ['', 'Phone number is required.'],
        ['   ', 'Phone number contains invalid non-numeric characters.'],
        ['5876543210', 'Indian mobile numbers must start with 6, 7, 8, or 9.'], // Starts with 5
        ['1234567890', 'Indian mobile numbers must start with 6, 7, 8, or 9.'], // Starts with 1
        ['02223456789', 'Indian mobile numbers must start with 6, 7, 8, or 9.'], // Mumbai landline
        ['987654321', 'Invalid phone length (9 characters). Indian numbers must be 10 digits.'], // 9 digits
        [
          '9876543210123',
          'Invalid phone length (13 characters). Indian numbers must be 10 digits.',
        ], // 13 digits
        ['+1 (555) 123-4567', 'Invalid phone length'], // US number
        ['+44 7911 123456', 'Invalid phone length'], // UK number
        ['98765abcde', 'Phone number contains invalid non-numeric characters.'],
        [
          '9876543210; DROP TABLE customers;',
          'Phone number contains invalid non-numeric characters.',
        ],
      ];

      for (const [raw, expectedErrSubstr] of invalidCases) {
        const res = normalizeIndianPhoneNumber(raw);
        assert.equal(res.valid, false, `Expected invalid for "${raw}"`);
        assert.ok(
          res.error?.includes(expectedErrSubstr),
          `Error for "${raw}" was "${res.error}", expected to contain "${expectedErrSubstr}"`
        );
      }

      // Also verify validatePartyPhone handles whitespace as missing
      assert.equal(validatePartyPhone('   ').valid, false);
      assert.equal(validatePartyPhone('   ').error, 'Mobile number is missing.');
    });

    it('4.3: Entry SMS Message Generation & URI Construction: Localized tokens and boundary amounts', () => {
      // Telugu template
      const teMsg = buildEntrySmsMessage({
        partyName: 'శ్రీనివాస్ (Srinivas)',
        amountMinor: 50000, // ₹500
        entryType: 'YOU_GAVE',
        entryDate: '2026-10-25T12:00:00Z',
        totalBalanceMinor: 150000, // +₹1500
        businessName: 'Krishna Foods',
        language: 'Telugu',
      });
      assert.ok(teMsg.includes('రూ. -500'), 'Amount with minus sign in Telugu');
      assert.ok(teMsg.includes('రూ. +1500'), 'Total dues with plus sign in Telugu');
      assert.ok(teMsg.includes('Krishna Foods'), 'Business name in Telugu SMS');
      assert.ok(teMsg.includes('ధన్యవాదాలు'), 'Telugu thank you');

      // Hindi template
      const hiMsg = buildEntrySmsMessage({
        partyName: 'रमेश कुमार (Ramesh)',
        amountMinor: 75000, // ₹750
        entryType: 'YOU_GOT',
        entryDate: '2026-10-25T12:00:00Z',
        totalBalanceMinor: -25000, // -₹250 (Advance)
        businessName: 'Krishna Foods',
        language: 'Hindi',
      });
      assert.ok(hiMsg.includes('रु +750'), 'Amount with plus sign in Hindi');
      assert.ok(hiMsg.includes('रु -250'), 'Advance with minus sign in Hindi');
      assert.ok(hiMsg.includes('धन्यवाद'), 'Hindi thank you');

      // SMS URI Scheme builder
      const uri = buildTransactionSmsUrl(
        '+919876543210',
        'Test message with & and % and Unicode: రూ.'
      );
      assert.ok(uri.startsWith('sms:+919876543210?body='), 'URI prefix correct');
      assert.ok(
        uri.includes(encodeURIComponent('Test message with & and % and Unicode: రూ.')),
        'Body encoded'
      );
    });
  });
});
