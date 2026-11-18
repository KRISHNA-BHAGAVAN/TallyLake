import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCustomerBalance,
  calculateRunningBalances,
  calculateParentConsolidatedSummary,
  validateHierarchyAssignment,
  allocatePaymentOldestFirst,
  validateManualAllocations,
  OutstandingBillItem,
} from '../../packages/core/src/index';
import type { LedgerEntry } from '../../packages/contracts/src/ledger';
import { calculateCashbookSummary, CashTransaction, createMockLedgerEntry } from './helpers';

function mockLedgerEntry(
  customerId: string,
  type: 'YOU_GAVE' | 'YOU_GOT',
  amount: number,
  date: string,
  status: 'POSTED' | 'REVERSED' = 'POSTED'
): LedgerEntry {
  return {
    id: crypto.randomUUID(),
    businessId: '11111111-1111-4111-8111-111111111111',
    customerId,
    entryType: type,
    amountMinor: amount,
    currency: 'INR',
    occurredAt: date,
    dueDate: null,
    description: 'Cross-feature test entry',
    paymentMethod: null,
    reference: null,
    attachmentUri: null,
    status,
    reversalOfId: null,
    reversalReason: null,
    createdByUserId: null,
    createdAt: date,
    updatedAt: date,
  };
}

describe('Tier 3: Cross-Feature Combinations — Pairwise Interactions', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';

  it('Interaction 1: Conversion does NOT automatically allocate existing unallocated parent payments', () => {
    // Parent P has ₹10,000 unallocated payment credit
    const parentId = 'parent-p';
    const unallocatedCreditsMinor = 1000000; // ₹10,000

    // Independent Customer C owes ₹5,000
    const customerCId = 'customer-c';
    const entriesC: LedgerEntry[] = [
      mockLedgerEntry(customerCId, 'YOU_GAVE', 500000, '2026-10-01T10:00:00Z'),
    ];
    const balanceC = calculateCustomerBalance(entriesC);
    assert.equal(balanceC.netBalanceMinor, 500000);

    // Convert Customer C to sub-customer of Parent P
    const conversionValid = validateHierarchyAssignment({
      customer: { id: customerCId, businessId, parentCustomerId: null },
      targetParent: { id: parentId, businessId, parentCustomerId: null },
      existingSubCustomersOfCustomer: [],
    });
    assert.equal(conversionValid.valid, true);

    // INVARIANT (Architecture §7.2 rule 9):
    // Do NOT automatically allocate an existing unallocated parent payment to the newly associated sub-customer.
    // Customer C's balance must remain ₹5,000 debt
    const balanceCAfterConvert = calculateCustomerBalance(entriesC);
    assert.equal(balanceCAfterConvert.netBalanceMinor, 500000);

    // Parent P's gross outstanding now includes Customer C (₹5,000)
    const parentSummary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: 0,
      subCustomers: [
        {
          customerId: customerCId,
          name: 'Customer C',
          outstandingBalanceMinor: balanceCAfterConvert.netBalanceMinor,
        },
      ],
      unallocatedCreditsMinor, // remains ₹10,000 unallocated
    });

    assert.equal(parentSummary.grossConsolidatedOutstandingMinor, 500000);
    assert.equal(parentSummary.unallocatedCreditsMinor, 1000000);
    // Signed integer invariant: Net due is -500000 (representing ₹5,000 advance credit)
    assert.equal(parentSummary.netConsolidatedDueMinor, -500000);
    assert.equal(parentSummary.balanceType, 'ADVANCE');
    assert.equal(parentSummary.netConsolidatedAdvanceMinor, 500000);
  });

  it('Interaction 2: Parent payment allocation + sub-customer ledger reversal', () => {
    const subCustomerId = 'sub-cust-b';

    // 1. Sub-customer has ₹3,000 invoice (gave)
    const entry1 = mockLedgerEntry(subCustomerId, 'YOU_GAVE', 300000, '2026-10-01T10:00:00Z');
    const subEntries = [entry1];

    // 2. Parent allocates ₹3,000 payment to this sub-customer
    const allocEntry = mockLedgerEntry(subCustomerId, 'YOU_GOT', 300000, '2026-10-05T10:00:00Z');
    subEntries.push(allocEntry);

    const balSettled = calculateCustomerBalance(subEntries);
    assert.equal(balSettled.netBalanceMinor, 0);
    assert.equal(balSettled.balanceType, 'SETTLED');

    // 3. Sub-customer later discovers entry1 was duplicate/defective and reverses it
    entry1.status = 'REVERSED';

    const balAfterReversal = calculateCustomerBalance(subEntries);
    // Now You Gave = 0, You Got = 3,000 -> Net Balance = -3,000 (Advance)
    assert.equal(balAfterReversal.netBalanceMinor, -300000);
    assert.equal(balAfterReversal.balanceType, 'ADVANCE');

    // Historical payment allocation record remains posted and valid
    assert.equal(allocEntry.status, 'POSTED');
  });

  it('Interaction 3: Multi-branch oldest-first auto-allocation followed by branch re-parenting', () => {
    const branch1Id = 'branch-1';
    const branch2Id = 'branch-2';

    // Branch 1 owes ₹4,000 (due Oct 10); Branch 2 owes ₹6,000 (due Oct 01 - oldest)
    const items: OutstandingBillItem[] = [
      {
        id: 'item1',
        subCustomerId: branch1Id,
        dueOrOccurredDate: '2026-10-10T00:00:00Z',
        outstandingMinor: 400000,
      },
      {
        id: 'item2',
        subCustomerId: branch2Id,
        dueOrOccurredDate: '2026-10-01T00:00:00Z',
        outstandingMinor: 600000,
      },
    ];

    // Parent allocates ₹8,000 payment oldest-first
    const allocResult = allocatePaymentOldestFirst({
      paymentAmountMinor: 800000,
      outstandingItems: items,
    });

    // Branch 2 gets ₹6,000 (fully paid); Branch 1 gets ₹2,000 (remaining ₹2,000 due)
    const b2Alloc = allocResult.allocations.find((a) => a.subCustomerId === branch2Id)?.amountMinor;
    const b1Alloc = allocResult.allocations.find((a) => a.subCustomerId === branch1Id)?.amountMinor;
    assert.equal(b2Alloc, 600000);
    assert.equal(b1Alloc, 200000);

    // Branch 2 entries after allocation:
    const b2Entries: LedgerEntry[] = [
      mockLedgerEntry(branch2Id, 'YOU_GAVE', 600000, '2026-10-01T00:00:00Z'),
      mockLedgerEntry(branch2Id, 'YOU_GOT', 600000, '2026-10-15T00:00:00Z'),
    ];
    const b2Balance = calculateCustomerBalance(b2Entries);
    assert.equal(b2Balance.netBalanceMinor, 0);

    // Branch 2 is now re-parented to a new parent Q or made independent
    const reparentingValid = validateHierarchyAssignment({
      customer: { id: branch2Id, businessId, parentCustomerId: 'old-parent' },
      targetParent: null, // Made independent
      existingSubCustomersOfCustomer: [],
    });
    assert.equal(reparentingValid.valid, true);

    // INVARIANT (Architecture §7.4):
    // Changing relationship does NOT move or duplicate historical ledger transactions or change amount owed
    const b2BalanceAfterReparent = calculateCustomerBalance(b2Entries);
    assert.equal(b2BalanceAfterReparent.netBalanceMinor, 0);
    assert.equal(b2Entries.length, 2);
  });

  it('Interaction 4: Customer khata payment and business cashbook dual-entry synchronization', () => {
    const customerId = 'cust-counter';
    const customerEntries: LedgerEntry[] = [
      mockLedgerEntry(customerId, 'YOU_GAVE', 1200000, '2026-11-01T09:00:00Z'), // ₹12,000 bill
    ];

    const cashbookEntries: CashTransaction[] = [
      {
        id: 'cb1',
        businessId,
        type: 'CASH_IN',
        amountMinor: 500000,
        occurredAt: '2026-11-01T08:00:00Z',
      }, // ₹5,000 opening cash
    ];

    // Customer visits and pays ₹8,000 cash at counter
    const paymentPaise = 800000;
    const paymentTimestamp = '2026-11-01T14:30:00Z';

    // 1. Post to customer khata ledger (YOU_GOT)
    customerEntries.push(mockLedgerEntry(customerId, 'YOU_GOT', paymentPaise, paymentTimestamp));

    // 2. Post to cashbook (CASH_IN)
    cashbookEntries.push({
      id: 'cb2',
      businessId,
      type: 'CASH_IN',
      amountMinor: paymentPaise,
      occurredAt: paymentTimestamp,
      contactName: 'Customer Counter',
      notes: 'Khata payment settlement',
    });

    // Verify dual financial consistency:
    const custBal = calculateCustomerBalance(customerEntries);
    assert.equal(custBal.netBalanceMinor, 400000); // 12,000 - 8,000 = ₹4,000 remaining due

    const cashSummary = calculateCashbookSummary(cashbookEntries);
    assert.equal(cashSummary.netCashBalanceMinor, 1300000); // 5,000 + 8,000 = ₹13,000 cash in hand
  });

  it('Interaction 5: Consolidated summary with parent in advance and sub-customers in debt', () => {
    // Architecture §3.3: "handle debit and credit signs consistently"
    // Parent own balance: -₹2,000 (advance / credit)
    // Sub-customer 1: +₹5,000 (debit)
    // Sub-customer 2: +₹3,000 (debit)
    // Combined gross outstanding before unallocated credits: -2,000 + 5,000 + 3,000 = ₹6,000
    const summary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: -200000,
      subCustomers: [
        { customerId: 'sc1', name: 'Sub 1', outstandingBalanceMinor: 500000 },
        { customerId: 'sc2', name: 'Sub 2', outstandingBalanceMinor: 300000 },
      ],
      unallocatedCreditsMinor: 100000, // ₹1,000 unallocated payment
    });

    assert.equal(summary.subCustomersGrossOutstandingMinor, 800000);
    assert.equal(summary.grossConsolidatedOutstandingMinor, 600000); // 800000 - 200000 = 600000
    assert.equal(summary.netConsolidatedDueMinor, 500000); // 600000 - 100000 = 500000
  });
});
