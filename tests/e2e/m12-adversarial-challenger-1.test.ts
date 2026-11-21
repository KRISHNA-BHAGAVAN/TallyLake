import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import {
  initDatabase,
  resetDbInstance,
  getLocalDb,
  enqueueOutbox,
  getPendingOutbox,
} from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  getLocalCustomerById,
  getLocalCustomers,
  saveLocalLedgerEntry,
  getLocalLedger,
  reverseLocalLedgerEntry,
  saveLocalSupplier,
  getLocalSupplierById,
  getLocalSuppliers,
  saveLocalSupplierTransaction,
  getLocalSupplierLedger,
  convertCustomerToSupplier,
  convertSupplierToCustomer,
  saveLocalAttachment,
  getLocalAttachmentsForEntity,
} from '../../apps/mobile/src/db/local-queries';
import {
  calculateCustomerBalance,
  calculateSupplierBalance,
  calculateRunningBalances,
  calculateSupplierRunningBalances,
  calculateParentConsolidatedSummary,
  allocatePaymentOldestFirst,
  rupeesToPaise,
  paiseToRupees,
  formatINR,
  validateCustomerToSupplierConversion,
  validateSupplierToCustomerConversion,
  mapCustomerEntryToSupplierEntry,
  mapSupplierEntryToCustomerEntry,
  verifyConversionBalanceInvariant,
  evaluateCalculator,
  evaluateCalculatorExpression,
  reduceCalculatorInput,
  MAX_TRANSACTION_RUPEES,
} from '../../packages/core/src';
import type {
  Customer,
  LedgerEntry,
  Supplier,
  SupplierLedgerEntry,
} from '../../packages/contracts/src';

describe('Milestone M12 Empirical Challenger 1: Full-Suite Stress, Boundary & Invariant Suite', () => {
  const businessId = '00000000-0000-4000-8000-000000000001';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  // =========================================================================
  // Vector 1: Fuzz Testing Calculation Boundaries across packages/core
  // =========================================================================
  describe('Vector 1: Fuzz Testing Calculation Boundaries across packages/core', () => {
    it('1.1: 1,000 iterations fuzz test for customer & supplier balances across extreme values', () => {
      for (let i = 0; i < 1000; i++) {
        // Test combinations of 0, 1, normal amounts, and massive amounts up to 10^10 paise (₹10 Crore)
        const possibleAmounts = [0, 1, 100, 5050, 999999, 10_000_000_00, 100_000_000_00];
        const gaveAmount = possibleAmounts[i % possibleAmounts.length]!;
        const gotAmount = possibleAmounts[(i * 3 + 1) % possibleAmounts.length]!;
        const openingAmount = possibleAmounts[(i * 7 + 2) % possibleAmounts.length]!;

        const customerEntries: LedgerEntry[] = [
          {
            id: `c-open-${i}`,
            businessId,
            customerId: `c-${i}`,
            entryType: 'OPENING_BALANCE',
            openingBalanceType: i % 2 === 0 ? 'YOU_GAVE' : 'YOU_GOT',
            amountMinor: openingAmount,
            currency: 'INR',
            occurredAt: '2026-01-01T00:00:00Z',
            status: 'POSTED',
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
          {
            id: `c-gave-${i}`,
            businessId,
            customerId: `c-${i}`,
            entryType: 'YOU_GAVE',
            amountMinor: gaveAmount,
            currency: 'INR',
            occurredAt: '2026-01-02T00:00:00Z',
            status: 'POSTED',
            createdAt: '2026-01-02T00:00:00Z',
            updatedAt: '2026-01-02T00:00:00Z',
          },
          {
            id: `c-got-${i}`,
            businessId,
            customerId: `c-${i}`,
            entryType: 'YOU_GOT',
            amountMinor: gotAmount,
            currency: 'INR',
            occurredAt: '2026-01-03T00:00:00Z',
            status: 'POSTED',
            createdAt: '2026-01-03T00:00:00Z',
            updatedAt: '2026-01-03T00:00:00Z',
          },
        ];

        const custBalance = calculateCustomerBalance(customerEntries);

        // Verification of Customer Balance Formula:
        // netBalance = (openingGave - openingGot) + totalGave - totalGot
        const expectedOpening = i % 2 === 0 ? openingAmount : -openingAmount;
        const expectedCustomerNet = expectedOpening + gaveAmount - gotAmount;

        assert.strictEqual(
          custBalance.netBalanceMinor,
          expectedCustomerNet,
          `Customer net balance mismatch at iter ${i}`
        );
        assert.strictEqual(
          custBalance.totalGaveMinor,
          gaveAmount,
          `Customer total gave mismatch at iter ${i}`
        );
        assert.strictEqual(
          custBalance.totalGotMinor,
          gotAmount,
          `Customer total got mismatch at iter ${i}`
        );

        // Test dual supplier entries with identical economics
        const supplierEntries: SupplierLedgerEntry[] = [
          {
            id: `s-open-${i}`,
            businessId,
            supplierId: `s-${i}`,
            entryType: 'OPENING_BALANCE',
            openingBalanceType: i % 2 === 0 ? 'YOU_GAVE' : 'YOU_GOT',
            amountMinor: openingAmount,
            currency: 'INR',
            occurredAt: '2026-01-01T00:00:00Z',
            status: 'POSTED',
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
          {
            id: `s-gave-${i}`,
            businessId,
            supplierId: `s-${i}`,
            entryType: 'YOU_GAVE',
            amountMinor: gaveAmount,
            currency: 'INR',
            occurredAt: '2026-01-02T00:00:00Z',
            status: 'POSTED',
            createdAt: '2026-01-02T00:00:00Z',
            updatedAt: '2026-01-02T00:00:00Z',
          },
          {
            id: `s-got-${i}`,
            businessId,
            supplierId: `s-${i}`,
            entryType: 'YOU_GOT',
            amountMinor: gotAmount,
            currency: 'INR',
            occurredAt: '2026-01-03T00:00:00Z',
            status: 'POSTED',
            createdAt: '2026-01-03T00:00:00Z',
            updatedAt: '2026-01-03T00:00:00Z',
          },
        ];

        const suppBalance = calculateSupplierBalance(supplierEntries);

        // Supplier Invariant: Closing due = (openingGot - openingGave) + totalGot - totalGave
        // This is mathematically exactly -1 * custBalance.netBalanceMinor
        const expectedSuppNet =
          custBalance.netBalanceMinor === 0 ? 0 : -custBalance.netBalanceMinor;
        assert.strictEqual(
          suppBalance.netBalanceMinor,
          expectedSuppNet,
          `Dual-party balance inversion failed at iter ${i}: customer=${custBalance.netBalanceMinor}, supplier=${suppBalance.netBalanceMinor}`
        );

        const invCheck = verifyConversionBalanceInvariant({
          customerBalance: custBalance,
          supplierBalance: suppBalance,
        });
        assert.strictEqual(invCheck.invariantPreserved, true);
      }
    });

    it('1.2: calculateRunningBalances & calculateSupplierRunningBalances preserve chronological invariants', () => {
      const entries: LedgerEntry[] = [
        {
          id: 'e1',
          businessId,
          customerId: 'c1',
          entryType: 'OPENING_BALANCE',
          openingBalanceType: 'YOU_GAVE',
          amountMinor: 5000,
          currency: 'INR',
          occurredAt: '2026-01-01T10:00:00Z',
          status: 'POSTED',
          createdAt: '2026-01-01T10:00:00Z',
          updatedAt: '2026-01-01T10:00:00Z',
        },
        {
          id: 'e2',
          businessId,
          customerId: 'c1',
          entryType: 'YOU_GAVE',
          amountMinor: 2000,
          currency: 'INR',
          occurredAt: '2026-01-02T10:00:00Z',
          status: 'POSTED',
          createdAt: '2026-01-02T10:00:00Z',
          updatedAt: '2026-01-02T10:00:00Z',
        },
        {
          id: 'e3',
          businessId,
          customerId: 'c1',
          entryType: 'YOU_GOT',
          amountMinor: 10000,
          currency: 'INR',
          occurredAt: '2026-01-03T10:00:00Z',
          status: 'POSTED',
          createdAt: '2026-01-03T10:00:00Z',
          updatedAt: '2026-01-03T10:00:00Z',
        },
        {
          id: 'e4',
          businessId,
          customerId: 'c1',
          entryType: 'YOU_GAVE',
          amountMinor: 999999,
          currency: 'INR',
          occurredAt: '2026-01-04T10:00:00Z',
          status: 'REVERSED', // Should have zero effect on running balance
          createdAt: '2026-01-04T10:00:00Z',
          updatedAt: '2026-01-04T10:00:00Z',
        },
        {
          id: 'e5',
          businessId,
          customerId: 'c1',
          entryType: 'YOU_GAVE',
          amountMinor: 4000,
          currency: 'INR',
          occurredAt: '2026-01-05T10:00:00Z',
          status: 'POSTED',
          createdAt: '2026-01-05T10:00:00Z',
          updatedAt: '2026-01-05T10:00:00Z',
        },
      ];

      const customerRunning = calculateRunningBalances(entries);
      assert.strictEqual(customerRunning.length, 5);
      // e1: +5000
      assert.strictEqual(customerRunning[0]!.runningBalanceMinor, 5000);
      // e2: 5000 + 2000 = 7000
      assert.strictEqual(customerRunning[1]!.runningBalanceMinor, 7000);
      // e3: 7000 - 10000 = -3000
      assert.strictEqual(customerRunning[2]!.runningBalanceMinor, -3000);
      // e4 (REVERSED): stays -3000
      assert.strictEqual(customerRunning[3]!.runningBalanceMinor, -3000);
      // e5: -3000 + 4000 = +1000
      assert.strictEqual(customerRunning[4]!.runningBalanceMinor, 1000);

      const netCustomer = calculateCustomerBalance(entries);
      assert.strictEqual(customerRunning[4]!.runningBalanceMinor, netCustomer.netBalanceMinor);

      // Now verify supplier running balance on corresponding supplier entries
      const supplierEntries: SupplierLedgerEntry[] = entries.map((e) => ({
        ...e,
        supplierId: 's1',
      }));
      const supplierRunning = calculateSupplierRunningBalances(supplierEntries);

      // In supplier ledger:
      // e1 (OPENING_BALANCE YOU_GAVE): merchant paid advance -> payable decreases by 5000 -> -5000
      assert.strictEqual(supplierRunning[0]!.runningBalanceMinor, -5000);
      // e2 (YOU_GAVE): payment to supplier -> decreases payable by 2000 -> -7000
      assert.strictEqual(supplierRunning[1]!.runningBalanceMinor, -7000);
      // e3 (YOU_GOT): goods received -> increases payable by 10000 -> +3000
      assert.strictEqual(supplierRunning[2]!.runningBalanceMinor, 3000);
      // e4 (REVERSED): stays +3000
      assert.strictEqual(supplierRunning[3]!.runningBalanceMinor, 3000);
      // e5 (YOU_GAVE): payment -> decreases payable by 4000 -> -1000
      assert.strictEqual(supplierRunning[4]!.runningBalanceMinor, -1000);

      const netSupplier = calculateSupplierBalance(supplierEntries);
      assert.strictEqual(supplierRunning[4]!.runningBalanceMinor, netSupplier.netBalanceMinor);
    });

    it('1.3: currency helpers handle 0, negative values, and extreme values accurately', () => {
      assert.strictEqual(rupeesToPaise(0), 0);
      assert.strictEqual(rupeesToPaise(100.5), 10050);
      assert.strictEqual(rupeesToPaise(-50.25), -5025);
      assert.strictEqual(rupeesToPaise(10000000), 1000000000);

      assert.strictEqual(paiseToRupees(0), 0);
      assert.strictEqual(paiseToRupees(10050), 100.5);
      assert.strictEqual(paiseToRupees(-5025), -50.25);

      assert.strictEqual(formatINR(0), '₹0.00');
      assert.strictEqual(formatINR(10050), '₹100.50');
      assert.strictEqual(formatINR(-5025), '₹-50.25');
      assert.strictEqual(formatINR(-5025, { absolute: true }), '₹50.25');
      assert.strictEqual(formatINR(10000000, { showPrefix: false }), '1,00,000.00');
    });

    it('1.4: 500 iterations fuzz test for calculateParentConsolidatedSummary preserves math invariant', () => {
      for (let k = 0; k < 500; k++) {
        const parentBalance = ((k * 137) % 200000) - 100000; // Can be negative, zero, positive
        const subCount = k % 10;
        const subBalances: number[] = [];
        for (let s = 0; s < subCount; s++) {
          subBalances.push(((s * 997 + k) % 300000) - 150000);
        }
        const unallocatedCredits = (k * 211) % 50000;

        const summary = calculateParentConsolidatedSummary({
          parentBalanceMinor: parentBalance,
          subCustomerBalancesMinor: subBalances,
          unallocatedCreditsMinor: unallocatedCredits,
        });

        const sumSubs = subBalances.reduce((a, b) => a + b, 0);
        const expectedGross = parentBalance + sumSubs;
        const expectedNet = expectedGross - unallocatedCredits;

        assert.strictEqual(
          summary.grossConsolidatedOutstandingMinor,
          expectedGross,
          `Gross consolidated mismatch at k=${k}`
        );
        assert.strictEqual(
          summary.netConsolidatedDueMinor,
          expectedNet,
          `Net consolidated due mismatch at k=${k}`
        );
      }
    });

    it('1.5: 500 iterations fuzz test for allocatePaymentOldestFirst strictly preserves conservation invariant', () => {
      for (let k = 0; k < 500; k++) {
        const paymentAmount = (k * 733) % 200000;
        const itemCount = (k % 8) + 1;
        const items = [];
        for (let i = 0; i < itemCount; i++) {
          items.push({
            id: `debt-${k}-${i}`,
            subCustomerId: `sub-${i}`,
            dueOrOccurredDate: `2026-0${(i % 9) + 1}-15T00:00:00Z`,
            outstandingMinor: ((i * 311 + k * 17) % 50000) + 1,
          });
        }

        const allocResult = allocatePaymentOldestFirst({
          paymentAmountMinor: paymentAmount,
          outstandingItems: items,
        });

        const totalAllocated = allocResult.allocations.reduce((sum, a) => sum + a.amountMinor, 0);
        assert.strictEqual(
          totalAllocated,
          allocResult.totalAllocatedMinor,
          `Total allocated sum mismatch at k=${k}`
        );
        assert.strictEqual(
          totalAllocated + allocResult.remainingUnallocatedMinor,
          paymentAmount,
          `Conservation invariant failed: allocated(${totalAllocated}) + unallocated(${allocResult.remainingUnallocatedMinor}) !== payment(${paymentAmount}) at k=${k}`
        );

        // Assert non-negativity
        for (const alloc of allocResult.allocations) {
          assert.ok(alloc.amountMinor > 0, `Allocated amount must be strictly positive at k=${k}`);
        }
        assert.ok(
          allocResult.remainingUnallocatedMinor >= 0,
          `Remaining unallocated must be non-negative at k=${k}`
        );
      }
    });
  });

  // =========================================================================
  // Vector 2: Role Conversion Under Active Transactions, Running Balances, and Reverse Operations
  // =========================================================================
  describe('Vector 2: Role Conversion Under Active Transactions, Running Balances, and Reverse Operations', () => {
    it('2.1: Full lifecycle test: Customer -> Transactions -> Convert to Supplier -> Supplier Transactions -> Convert back to Customer', async () => {
      const db = await getLocalDb();
      const partyId = 'party-lifecycle-001';

      // 1. Create initial customer
      const customer: Customer = {
        id: partyId,
        businessId,
        name: 'Venkata Traders',
        phone: '+919988776655',
        address: 'Bapatla, Andhra Pradesh',
        email: 'venkata@example.com',
        notes: 'Wholesale client converting to supplier',
        parentCustomerId: null,
        isArchived: false,
        createdAt: '2026-10-01T08:00:00Z',
        updatedAt: '2026-10-01T08:00:00Z',
      };
      await saveLocalCustomer(db, customer);

      // 2. Add customer transactions: Opening (Gave 50,000), Gave 20,000, Got 10,000, Reversed Gave 30,000
      await saveLocalLedgerEntry(db, {
        id: 'tx-open-1',
        businessId,
        customerId: partyId,
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GAVE',
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-10-01T09:00:00Z',
        status: 'POSTED',
        createdAt: '2026-10-01T09:00:00Z',
        updatedAt: '2026-10-01T09:00:00Z',
      });

      await saveLocalLedgerEntry(db, {
        id: 'tx-gave-1',
        businessId,
        customerId: partyId,
        entryType: 'YOU_GAVE',
        amountMinor: 20000,
        currency: 'INR',
        occurredAt: '2026-10-02T10:00:00Z',
        status: 'POSTED',
        createdAt: '2026-10-02T10:00:00Z',
        updatedAt: '2026-10-02T10:00:00Z',
      });

      await saveLocalLedgerEntry(db, {
        id: 'tx-got-1',
        businessId,
        customerId: partyId,
        entryType: 'YOU_GOT',
        amountMinor: 10000,
        currency: 'INR',
        occurredAt: '2026-10-03T11:00:00Z',
        status: 'POSTED',
        createdAt: '2026-10-03T11:00:00Z',
        updatedAt: '2026-10-03T11:00:00Z',
      });

      await saveLocalLedgerEntry(db, {
        id: 'tx-rev-1',
        businessId,
        customerId: partyId,
        entryType: 'YOU_GAVE',
        amountMinor: 30000,
        currency: 'INR',
        occurredAt: '2026-10-04T12:00:00Z',
        status: 'POSTED',
        createdAt: '2026-10-04T12:00:00Z',
        updatedAt: '2026-10-04T12:00:00Z',
      });
      // Reverse tx-rev-1
      await reverseLocalLedgerEntry('tx-rev-1', 'Cancelled bill');

      // Add attachment
      await saveLocalAttachment(db, {
        id: 'att-1',
        businessId,
        entityType: 'LEDGER_ENTRY',
        entityId: 'tx-gave-1',
        localFilePath: 'file:///data/bill1.jpg',
        fileKey: 'key-bill-1',
        fileName: 'bill1.jpg',
        fileSizeBytes: 1024,
        contentType: 'image/jpeg',
        createdAt: '2026-10-02T10:00:00Z',
        updatedAt: '2026-10-02T10:00:00Z',
      });

      // Customer net balance = +50000 (opening) + 20000 (gave) - 10000 (got) = +60,000 paise
      const initialCustLedger = await getLocalLedger(db, partyId);
      assert.strictEqual(initialCustLedger.length, 4);
      const custBalBefore = calculateCustomerBalance(initialCustLedger);
      assert.strictEqual(custBalBefore.netBalanceMinor, 60000);

      // 3. Convert Customer to Supplier
      const convertedSupplierId = await convertCustomerToSupplier(db, partyId);
      assert.strictEqual(convertedSupplierId, partyId);

      // Verify original customer is archived
      const archivedCust = await getLocalCustomerById(db, partyId);
      assert.strictEqual(archivedCust?.isArchived, true);

      // Verify customer ledger entries migrated to supplier ledger
      const emptyCustLedger = await getLocalLedger(db, partyId);
      assert.strictEqual(emptyCustLedger.length, 0);

      const suppLedger = await getLocalSupplierLedger(db, partyId);
      assert.strictEqual(suppLedger.length, 4);

      // Verify attachments entity_type updated to SUPPLIER_LEDGER_ENTRY
      const atts = await getLocalAttachmentsForEntity(db, 'tx-gave-1');
      assert.strictEqual(atts.length, 1);
      assert.strictEqual(atts[0]!.entityType, 'SUPPLIER_LEDGER_ENTRY');

      // Verify mathematical balance inversion invariant:
      // Customer net was +60,000 (customer owes us).
      // Supplier net must be -60,000 (we paid advance / supplier owes us).
      const suppBal = calculateSupplierBalance(suppLedger);
      assert.strictEqual(suppBal.netBalanceMinor, -60000);
      assert.strictEqual(suppBal.netBalanceMinor, -custBalBefore.netBalanceMinor);

      // Verify running balances on supplier ledger
      const suppRunning = calculateSupplierRunningBalances(suppLedger);
      assert.strictEqual(suppRunning[suppRunning.length - 1]!.runningBalanceMinor, -60000);

      // Verify reversed entry remained reversed and had zero impact
      const revEntry = suppLedger.find((e) => e.id === 'tx-rev-1');
      assert.strictEqual(revEntry?.status, 'REVERSED');

      // 4. Record new transactions while operating as Supplier
      await saveLocalSupplierTransaction(db, {
        id: 'tx-supp-got-1',
        businessId,
        supplierId: partyId,
        entryType: 'YOU_GOT',
        amountMinor: 80000, // Goods received from supplier: +80,000 payable
        currency: 'INR',
        occurredAt: '2026-10-05T10:00:00Z',
        status: 'POSTED',
        createdAt: '2026-10-05T10:00:00Z',
        updatedAt: '2026-10-05T10:00:00Z',
      });

      const updatedSuppLedger = await getLocalSupplierLedger(db, partyId);
      assert.strictEqual(updatedSuppLedger.length, 5);
      // Supplier net balance now: -60,000 + 80,000 = +20,000 (we owe supplier ₹200)
      const updatedSuppBal = calculateSupplierBalance(updatedSuppLedger);
      assert.strictEqual(updatedSuppBal.netBalanceMinor, 20000);

      // 5. Reverse Conversion: Convert Supplier back to Customer
      const convertedCustId = await convertSupplierToCustomer(db, partyId);
      assert.strictEqual(convertedCustId, partyId);

      // Verify supplier is archived
      const archivedSupp = await getLocalSupplierById(db, partyId);
      assert.strictEqual(archivedSupp?.isArchived, true);

      // Verify customer is un-archived and independent
      const restoredCust = await getLocalCustomerById(db, partyId);
      assert.strictEqual(restoredCust?.isArchived, false);
      assert.strictEqual(restoredCust?.parentCustomerId, null);

      // Verify all 5 ledger entries are back in customer ledger
      const restoredCustLedger = await getLocalLedger(db, partyId);
      assert.strictEqual(restoredCustLedger.length, 5);

      // Verify attachments restored to LEDGER_ENTRY
      const restoredAtts = await getLocalAttachmentsForEntity(db, 'tx-gave-1');
      assert.strictEqual(restoredAtts.length, 1);
      assert.strictEqual(restoredAtts[0]!.entityType, 'LEDGER_ENTRY');

      // Verify balance inversion invariant maintained on reverse conversion:
      // Supplier net was +20,000 (we owe supplier).
      // Customer net must now be -20,000 (customer gave advance to us).
      const restoredCustBal = calculateCustomerBalance(restoredCustLedger);
      assert.strictEqual(restoredCustBal.netBalanceMinor, -20000);
      assert.strictEqual(restoredCustBal.netBalanceMinor, -updatedSuppBal.netBalanceMinor);

      // Running balance end matches net balance
      const restoredRunning = calculateRunningBalances(restoredCustLedger);
      assert.strictEqual(restoredRunning[restoredRunning.length - 1]!.runningBalanceMinor, -20000);
    });

    it('2.2: Rejects conversion when constraints are violated (sub-customers, parent, archived)', async () => {
      // Constraint 1: Sub-customers exist
      const res1 = validateCustomerToSupplierConversion({
        customer: {
          id: 'c1',
          businessId,
          name: 'Parent Customer',
          isArchived: false,
          parentCustomerId: null,
        },
        activeSubCustomerCount: 2,
      });
      assert.strictEqual(res1.valid, false);
      assert.strictEqual(res1.code, 'HAS_SUB_CUSTOMERS');

      // Constraint 2: Is a sub-customer
      const res2 = validateCustomerToSupplierConversion({
        customer: {
          id: 'c2',
          businessId,
          name: 'Child Customer',
          isArchived: false,
          parentCustomerId: 'parent-123',
        },
        activeSubCustomerCount: 0,
      });
      assert.strictEqual(res2.valid, false);
      assert.strictEqual(res2.code, 'IS_SUB_CUSTOMER');

      // Constraint 3: Archived customer
      const res3 = validateCustomerToSupplierConversion({
        customer: {
          id: 'c3',
          businessId,
          name: 'Archived Customer',
          isArchived: true,
          parentCustomerId: null,
        },
        activeSubCustomerCount: 0,
      });
      assert.strictEqual(res3.valid, false);
      assert.strictEqual(res3.code, 'CUSTOMER_ARCHIVED');

      // Constraint 4: Archived supplier
      const res4 = validateSupplierToCustomerConversion({
        supplier: {
          id: 's1',
          businessId,
          name: 'Archived Supplier',
          isArchived: true,
        },
      });
      assert.strictEqual(res4.valid, false);
      assert.strictEqual(res4.code, 'SUPPLIER_ARCHIVED');
    });
  });

  // =========================================================================
  // Vector 3: Calculator Keypad Expression Engine Under Stress
  // =========================================================================
  describe('Vector 3: Calculator Keypad Expression Engine Under Stress', () => {
    it('3.1: Consecutive binary operators reject cleanly without throwing', () => {
      const invalidExpressions = [
        '10++5',
        '10+-5',
        '10*+5',
        '10//5',
        '10**5',
        '10%%5',
        '10+-/*5',
        '++10',
        '--10',
        '*50',
        '/20',
        '%100',
      ];

      for (const expr of invalidExpressions) {
        const res = evaluateCalculator(expr);
        assert.strictEqual(
          res.isValid,
          false,
          `Expression "${expr}" should be invalid but returned isValid=true`
        );
        assert.strictEqual(res.error, 'INVALID_SYNTAX');
      }
    });

    it('3.2: Division by zero returns DIVISION_BY_ZERO error safely', () => {
      const divZeroCases = ['100/0', '50÷0', '0/0', '100/0.0', '1000/00', '25+10/0'];

      for (const expr of divZeroCases) {
        const res = evaluateCalculator(expr);
        assert.strictEqual(
          res.isValid,
          false,
          `Expression "${expr}" should detect division by zero`
        );
        assert.strictEqual(res.error, 'DIVISION_BY_ZERO');
        assert.ok(res.displayFormula.includes('÷0'));
      }
    });

    it('3.3: Parentheses and unexpected characters are rejected safely as INVALID_SYNTAX', () => {
      const weirdChars = [
        '(100+50)',
        '100*(2+3)',
        ')50+10(',
        '100$50',
        '100#20',
        '100@10',
        '100!5',
        'abc+123',
      ];

      for (const expr of weirdChars) {
        const res = evaluateCalculator(expr);
        assert.strictEqual(
          res.isValid,
          false,
          `Expression "${expr}" with foreign characters must be invalid`
        );
        assert.strictEqual(res.error, 'INVALID_SYNTAX');
      }
    });

    it('3.4: Multiple decimals and malformed dots are handled safely', () => {
      const malformedDots = ['10.5.2', '10..5', '.5.5', '..5', '10...20'];

      for (const expr of malformedDots) {
        const res = evaluateCalculator(expr);
        assert.strictEqual(res.isValid, false, `Expression "${expr}" must be invalid`);
        assert.strictEqual(res.error, 'INVALID_SYNTAX');
      }

      // Valid single leading dot expressions
      const validDot = evaluateCalculator('.5+10');
      assert.strictEqual(validDot.isValid, true);
      assert.strictEqual(validDot.result, 10.5);
    });

    it('3.5: Percentage engine evaluates contextual, standalone, and multi-factor percentage math', () => {
      // 1. Contextual markup (addition): 100 + 10% = 110
      const markup = evaluateCalculator('100+10%');
      assert.strictEqual(markup.isValid, true);
      assert.strictEqual(markup.result, 110);
      assert.strictEqual(markup.amountMinor, 11000);

      // 2. Contextual discount (subtraction): 100 - 10% = 90
      const discount = evaluateCalculator('100-10%');
      assert.strictEqual(discount.isValid, true);
      assert.strictEqual(discount.result, 90);
      assert.strictEqual(discount.amountMinor, 9000);

      // 3. Multiplicative: 200 * 15% = 30
      const mult = evaluateCalculator('200*15%');
      assert.strictEqual(mult.isValid, true);
      assert.strictEqual(mult.result, 30);
      assert.strictEqual(mult.amountMinor, 3000);

      // 4. Infix % modulo/percentage: 100 % 10 = 10
      const infix = evaluateCalculator('100%10');
      assert.strictEqual(infix.isValid, true);
      assert.strictEqual(infix.result, 10);

      // 5. Standalone percentage: 50% = 0.5
      const standalone = evaluateCalculator('50%');
      assert.strictEqual(standalone.isValid, true);
      assert.strictEqual(standalone.result, 0.5);

      // 6. Multiple % rejection: 100%%
      const doublePercent = evaluateCalculator('100%%');
      assert.strictEqual(doublePercent.isValid, false);
      assert.strictEqual(doublePercent.error, 'INVALID_SYNTAX');
    });

    it('3.6: Live typing trailing operators are stripped cleanly for instant preview', () => {
      const live1 = evaluateCalculator('100+');
      assert.strictEqual(live1.isValid, true);
      assert.strictEqual(live1.result, 100);

      const live2 = evaluateCalculator('50*');
      assert.strictEqual(live2.isValid, true);
      assert.strictEqual(live2.result, 50);

      const live3 = evaluateCalculator('25-');
      assert.strictEqual(live3.isValid, true);
      assert.strictEqual(live3.result, 25);

      const live4 = evaluateCalculator('10/');
      assert.strictEqual(live4.isValid, true);
      assert.strictEqual(live4.result, 10);

      // Lone operator without digits is invalid
      const loneOp = evaluateCalculator('+');
      assert.strictEqual(loneOp.isValid, false);
    });

    it('3.7: Boundary limits: MAX_BOUND_EXCEEDED, NEGATIVE_AMOUNT, and sub-paisa rounding', () => {
      // Max bound exceeded (> ₹10 Crore)
      const huge = evaluateCalculator(`${MAX_TRANSACTION_RUPEES + 1}`);
      assert.strictEqual(huge.isValid, false);
      assert.strictEqual(huge.error, 'MAX_BOUND_EXCEEDED');

      // Negative amount when allowNegative is false (default)
      const neg = evaluateCalculator('10-50');
      assert.strictEqual(neg.isValid, false);
      assert.strictEqual(neg.error, 'NEGATIVE_AMOUNT');

      // Negative amount when allowNegative is true
      const negAllowed = evaluateCalculator('10-50', { allowNegative: true });
      assert.strictEqual(negAllowed.isValid, true);
      assert.strictEqual(negAllowed.result, -40);
      assert.strictEqual(negAllowed.amountMinor, -4000);

      // Sub-paisa fractional precision rounds cleanly to nearest paisa
      // 100 / 3 = 33.333333... -> 33.33 rupees, 3333 paise
      const fractional = evaluateCalculator('100/3');
      assert.strictEqual(fractional.isValid, true);
      assert.strictEqual(fractional.result, 33.33);
      assert.strictEqual(fractional.amountMinor, 3333);
    });

    it('3.8: reduceCalculatorInput handles key replacement, dot clamping, and formula evaluation', () => {
      let expr = '';

      // Digits
      expr = reduceCalculatorInput(expr, '1');
      expr = reduceCalculatorInput(expr, '0');
      expr = reduceCalculatorInput(expr, '0');
      assert.strictEqual(expr, '100');

      // Replacing consecutive binary operators (+ then - replaces with -)
      expr = reduceCalculatorInput(expr, '+');
      assert.strictEqual(expr, '100+');
      expr = reduceCalculatorInput(expr, '-');
      assert.strictEqual(expr, '100-');

      // Append number
      expr = reduceCalculatorInput(expr, '2');
      expr = reduceCalculatorInput(expr, '0');
      assert.strictEqual(expr, '100-20');

      // Evaluate with '='
      expr = reduceCalculatorInput(expr, '=');
      assert.strictEqual(expr, '80');

      // Decimal point handling: prevents multiple dots in same segment
      expr = reduceCalculatorInput(expr, '.');
      expr = reduceCalculatorInput(expr, '5');
      assert.strictEqual(expr, '80.5');
      expr = reduceCalculatorInput(expr, '.'); // Ignored!
      assert.strictEqual(expr, '80.5');

      // '00' clamping: already 1 decimal place ('5'), appending '00' adds only one '0'
      expr = reduceCalculatorInput(expr, '00');
      assert.strictEqual(expr, '80.50');
      expr = reduceCalculatorInput(expr, '00'); // At 2 decimal places, ignored!
      assert.strictEqual(expr, '80.50');

      // Backspace
      expr = reduceCalculatorInput(expr, '⌫');
      assert.strictEqual(expr, '80.5');

      // AC clears all
      expr = reduceCalculatorInput(expr, 'AC');
      assert.strictEqual(expr, '');
    });
  });

  // =========================================================================
  // Vector 4: SQLite Persistence Under Concurrent Operations & Outbox Enqueueing
  // =========================================================================
  describe('Vector 4: SQLite Persistence Under Concurrent Operations & Outbox Enqueueing', () => {
    it('4.1: 50 concurrent transactions perform customer creates, entries insertions, and outbox enqueueing', async () => {
      const db = await getLocalDb();
      const concurrentTasks = [];

      for (let i = 0; i < 50; i++) {
        const customerId = `concurrent-cust-${i}`;
        const entryId = `concurrent-tx-${i}`;

        concurrentTasks.push(
          (async () => {
            // Save customer
            await saveLocalCustomer(db, {
              id: customerId,
              businessId,
              name: `Concurrent Customer ${i}`,
              phone: `+9198765432${i < 10 ? '0' + i : i}`,
              parentCustomerId: null,
              isArchived: false,
              createdAt: '2026-11-01T00:00:00Z',
              updatedAt: '2026-11-01T00:00:00Z',
            });

            // Save ledger entry
            await saveLocalLedgerEntry(db, {
              id: entryId,
              businessId,
              customerId,
              entryType: i % 2 === 0 ? 'YOU_GAVE' : 'YOU_GOT',
              amountMinor: (i + 1) * 1000,
              currency: 'INR',
              occurredAt: '2026-11-02T00:00:00Z',
              status: 'POSTED',
              createdAt: '2026-11-02T00:00:00Z',
              updatedAt: '2026-11-02T00:00:00Z',
            });
          })()
        );
      }

      // Execute all 50 in parallel
      await Promise.all(concurrentTasks);

      // Verify all 50 customers exist in SQLite
      const customers = await getLocalCustomers(db, businessId);
      assert.strictEqual(customers.length, 50);

      // Verify all 50 ledger entries exist in SQLite
      const totalEntriesRow = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) as count FROM ledger_entries WHERE business_id = ?',
        [businessId]
      );
      assert.strictEqual(totalEntriesRow?.count, 50);

      // Verify outbox mutations: each task enqueued 1 CUSTOMER INSERT + 1 LEDGER_ENTRY INSERT = 100 mutations
      const outboxRows = await getPendingOutbox(200);
      assert.strictEqual(outboxRows.length, 100);

      // Verify outbox payload integrity: parse every single JSON payload
      for (const row of outboxRows) {
        assert.strictEqual(row.sync_status, 'PENDING');
        assert.strictEqual(row.attempt_count, 0);
        const parsed = JSON.parse(row.payload);
        assert.ok(parsed && typeof parsed === 'object');
        assert.ok(parsed.id);
      }
    });

    it('4.2: Atomic rollback invariant: mid-transaction failure rolls back completely without orphans', async () => {
      const db = await getLocalDb();
      const failCustomerId = 'fail-test-cust-999';

      let caughtError = false;
      try {
        await db.withTransactionAsync(async () => {
          // 1. Insert customer
          await db.runAsync(
            `INSERT INTO customers (id, business_id, name, is_archived, created_at, updated_at)
             VALUES (?, ?, ?, 0, '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z')`,
            [failCustomerId, businessId, 'Should Rollback']
          );

          // 2. Enqueue outbox
          await enqueueOutbox('CUSTOMER', failCustomerId, 'INSERT', { id: failCustomerId });

          // 3. Force artificial failure
          throw new Error('Simulated atomic rollback condition triggered');
        });
      } catch (err: any) {
        if (err.message.includes('Simulated atomic rollback')) {
          caughtError = true;
        }
      }

      assert.strictEqual(caughtError, true);

      // Customer row must NOT exist
      const checkCust = await db.getFirstAsync('SELECT * FROM customers WHERE id = ?', [
        failCustomerId,
      ]);
      assert.strictEqual(checkCust, null);

      // Outbox row must NOT exist
      const checkOutbox = await db.getFirstAsync('SELECT * FROM sync_outbox WHERE entity_id = ?', [
        failCustomerId,
      ]);
      assert.strictEqual(checkOutbox, null);
    });
  });
});
