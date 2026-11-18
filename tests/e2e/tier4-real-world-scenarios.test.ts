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
  formatINR,
  rupeesToPaise,
  paiseToRupees,
  buildReminderMessage,
  buildWhatsAppUrl,
  buildSmsUrl,
} from '../../packages/core/src/index';
import type { LedgerEntry } from '../../packages/contracts/src/ledger';
import {
  calculateCashbookSummary,
  CashTransaction,
  aggregateExpensesByCategory,
  BusinessExpense,
  normalizeIndianPhoneNumber,
  createMockLedgerEntry,
} from './helpers';

describe('Tier 4: Real-World Business Pilot Workflows', () => {
  const businessId = '00000000-0000-4000-8000-000000000001';

  it('Scenario 1: Kirana Wholesale Distributor with 3 Branch Outlets & Oldest-First Allocation', () => {
    // Distributor: Sri Krishna Wholesale Provisions
    // Parent: Balaji Supermarket Group
    const parentId = 'parent-balaji';
    const brodipetId = 'branch-brodipet';
    const arundelpetId = 'branch-arundelpet';
    const pattabhiId = 'branch-pattabhipuram';

    // 1. Deliveries across branches
    const brodipetEntries: LedgerEntry[] = [
      createMockLedgerEntry({
        customerId: brodipetId,
        entryType: 'YOU_GAVE',
        amountMinor: 4500000,
        occurredAt: '2026-10-01T08:00:00Z',
        description: 'Rice 50 bags',
      }),
    ];
    const arundelpetEntries: LedgerEntry[] = [
      createMockLedgerEntry({
        customerId: arundelpetId,
        entryType: 'YOU_GAVE',
        amountMinor: 3000000,
        occurredAt: '2026-10-05T09:00:00Z',
        description: 'Edible Oils 20 cartons',
      }),
    ];
    const pattabhiEntries: LedgerEntry[] = [
      createMockLedgerEntry({
        customerId: pattabhiId,
        entryType: 'YOU_GAVE',
        amountMinor: 2500000,
        occurredAt: '2026-10-12T10:00:00Z',
        description: 'Sugar & Spices',
      }),
    ];
    const parentDirectEntries: LedgerEntry[] = [
      createMockLedgerEntry({
        customerId: parentId,
        entryType: 'YOU_GAVE',
        amountMinor: 500000,
        occurredAt: '2026-10-15T11:00:00Z',
        description: 'Head office stationary',
      }),
    ];

    // Verify gross consolidated balance before payment
    const preSummary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: calculateCustomerBalance(parentDirectEntries).netBalanceMinor,
      subCustomers: [
        {
          customerId: brodipetId,
          name: 'Brodipet',
          outstandingBalanceMinor: calculateCustomerBalance(brodipetEntries).netBalanceMinor,
        },
        {
          customerId: arundelpetId,
          name: 'Arundelpet',
          outstandingBalanceMinor: calculateCustomerBalance(arundelpetEntries).netBalanceMinor,
        },
        {
          customerId: pattabhiId,
          name: 'Pattabhipuram',
          outstandingBalanceMinor: calculateCustomerBalance(pattabhiEntries).netBalanceMinor,
        },
      ],
      unallocatedCreditsMinor: 0,
    });

    assert.equal(preSummary.subCustomersGrossOutstandingMinor, 10000000); // ₹1,00,000
    assert.equal(preSummary.grossConsolidatedOutstandingMinor, 10500000); // ₹1,05,000
    assert.equal(preSummary.netConsolidatedDueMinor, 10500000);

    // 2. Parent pays lump sum ₹80,000 via RTGS
    const paymentAmount = 8000000;
    const outstandingDebts: OutstandingBillItem[] = [
      {
        id: '1',
        subCustomerId: brodipetId,
        dueOrOccurredDate: '2026-10-01T08:00:00Z',
        outstandingMinor: 4500000,
      },
      {
        id: '2',
        subCustomerId: arundelpetId,
        dueOrOccurredDate: '2026-10-05T09:00:00Z',
        outstandingMinor: 3000000,
      },
      {
        id: '3',
        subCustomerId: pattabhiId,
        dueOrOccurredDate: '2026-10-12T10:00:00Z',
        outstandingMinor: 2500000,
      },
    ];

    const allocation = allocatePaymentOldestFirst({
      paymentAmountMinor: paymentAmount,
      outstandingItems: outstandingDebts,
    });

    assert.equal(allocation.totalAllocatedMinor, 8000000);
    assert.equal(allocation.remainingUnallocatedMinor, 0);

    // Brodipet (Oct 1) is fully paid ₹45,000
    const brodAlloc = allocation.allocations.find(
      (a) => a.subCustomerId === brodipetId
    )?.amountMinor;
    assert.equal(brodAlloc, 4500000);

    // Arundelpet (Oct 5) is fully paid ₹30,000
    const arundAlloc = allocation.allocations.find(
      (a) => a.subCustomerId === arundelpetId
    )?.amountMinor;
    assert.equal(arundAlloc, 3000000);

    // Pattabhipuram (Oct 12) receives remaining ₹5,000
    const pattAlloc = allocation.allocations.find(
      (a) => a.subCustomerId === pattabhiId
    )?.amountMinor;
    assert.equal(pattAlloc, 500000);

    // Apply allocations to child ledgers
    brodipetEntries.push(
      createMockLedgerEntry({
        customerId: brodipetId,
        entryType: 'YOU_GOT',
        amountMinor: 4500000,
        occurredAt: '2026-10-20T12:00:00Z',
        description: 'RTGS allocation',
      })
    );
    arundelpetEntries.push(
      createMockLedgerEntry({
        customerId: arundelpetId,
        entryType: 'YOU_GOT',
        amountMinor: 3000000,
        occurredAt: '2026-10-20T12:00:00Z',
        description: 'RTGS allocation',
      })
    );
    pattabhiEntries.push(
      createMockLedgerEntry({
        customerId: pattabhiId,
        entryType: 'YOU_GOT',
        amountMinor: 500000,
        occurredAt: '2026-10-20T12:00:00Z',
        description: 'RTGS allocation',
      })
    );

    assert.equal(calculateCustomerBalance(brodipetEntries).netBalanceMinor, 0);
    assert.equal(calculateCustomerBalance(arundelpetEntries).netBalanceMinor, 0);
    assert.equal(calculateCustomerBalance(pattabhiEntries).netBalanceMinor, 2000000); // ₹20,000 remaining due

    // Post-allocation consolidated summary
    const postSummary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: calculateCustomerBalance(parentDirectEntries).netBalanceMinor,
      subCustomers: [
        {
          customerId: brodipetId,
          name: 'Brodipet',
          outstandingBalanceMinor: calculateCustomerBalance(brodipetEntries).netBalanceMinor,
        },
        {
          customerId: arundelpetId,
          name: 'Arundelpet',
          outstandingBalanceMinor: calculateCustomerBalance(arundelpetEntries).netBalanceMinor,
        },
        {
          customerId: pattabhiId,
          name: 'Pattabhipuram',
          outstandingBalanceMinor: calculateCustomerBalance(pattabhiEntries).netBalanceMinor,
        },
      ],
      unallocatedCreditsMinor: 0,
    });

    assert.equal(postSummary.parentOwnBalanceMinor, 500000); // ₹5,000
    assert.equal(postSummary.subCustomersGrossOutstandingMinor, 2000000); // ₹20,000
    assert.equal(postSummary.grossConsolidatedOutstandingMinor, 2500000); // ₹25,000
    assert.equal(postSummary.netConsolidatedDueMinor, 2500000);
  });

  it('Scenario 2: Hardware Supplier & Subcontractor Conversion with Historical Preservation', () => {
    // Vinayaka Electricals starts as independent contractor
    const vinayakaId = 'vinayaka-elec';
    const megaInfraId = 'mega-infra-parent';

    const vinayakaEntries: LedgerEntry[] = [
      createMockLedgerEntry({
        customerId: vinayakaId,
        entryType: 'YOU_GAVE',
        amountMinor: 3500000,
        occurredAt: '2026-09-10T10:00:00Z',
        description: 'PVC conduits',
      }),
      createMockLedgerEntry({
        customerId: vinayakaId,
        entryType: 'YOU_GAVE',
        amountMinor: 6500000,
        occurredAt: '2026-09-25T11:00:00Z',
        description: 'Copper wiring cables',
      }),
      createMockLedgerEntry({
        customerId: vinayakaId,
        entryType: 'YOU_GOT',
        amountMinor: 2000000,
        occurredAt: '2026-10-02T15:00:00Z',
        description: 'Cash advance',
      }),
    ];

    const initialBal = calculateCustomerBalance(vinayakaEntries);
    assert.equal(initialBal.netBalanceMinor, 8000000); // ₹80,000 due

    // Mega Infra Projects acquires contract and Vinayaka is converted to sub-customer
    const canConvert = validateHierarchyAssignment({
      customer: { id: vinayakaId, businessId, parentCustomerId: null },
      targetParent: { id: megaInfraId, businessId, parentCustomerId: null },
      existingSubCustomersOfCustomer: [],
    });
    assert.equal(canConvert.valid, true);

    // Pre-existing Mega Infra account has:
    // Parent own balance: ₹50,000
    // Another sub-customer Site 1: ₹70,000
    const megaSummary = calculateParentConsolidatedSummary({
      parentOwnBalanceMinor: 5000000,
      subCustomers: [
        { customerId: 'mega-site-1', name: 'Site 1', outstandingBalanceMinor: 7000000 },
        {
          customerId: vinayakaId,
          name: 'Vinayaka Electricals',
          outstandingBalanceMinor: initialBal.netBalanceMinor,
        },
      ],
      unallocatedCreditsMinor: 0,
    });

    assert.equal(megaSummary.grossConsolidatedOutstandingMinor, 20000000); // 50,000 + 70,000 + 80,000 = ₹2,00,000

    // Mega Infra pays ₹1,50,000 with manual allocation
    const dues = new Map([
      ['mega-site-1', 7000000],
      [vinayakaId, 8000000],
    ]);

    const manualAllocCheck = validateManualAllocations({
      paymentAmountMinor: 15000000,
      alreadyAllocatedMinor: 0,
      newAllocations: [
        { subCustomerId: vinayakaId, amountMinor: 8000000 }, // Vinayaka fully cleared
        { subCustomerId: 'mega-site-1', amountMinor: 7000000 }, // Site 1 fully cleared
      ],
      subCustomerOutstandings: dues,
    });
    assert.equal(manualAllocCheck.valid, true);

    // Ledger entries of Vinayaka preserve full history + new allocation
    vinayakaEntries.push(
      createMockLedgerEntry({
        customerId: vinayakaId,
        entryType: 'YOU_GOT',
        amountMinor: 8000000,
        occurredAt: '2026-10-18T10:00:00Z',
        description: 'Settlement by Mega Infra',
      })
    );

    const finalVinayakaBal = calculateCustomerBalance(vinayakaEntries);
    assert.equal(finalVinayakaBal.netBalanceMinor, 0);
    assert.equal(finalVinayakaBal.balanceType, 'SETTLED');
    assert.equal(vinayakaEntries.length, 4);
  });

  it('Scenario 3: Daily Offline Dairy & Milk Vendor Workflow', () => {
    // Vendor operates fully offline at farm & delivery route
    const customerA = 'cust-raghu';
    const customerB = 'cust-lakshmi';

    // 1. Morning deliveries on credit
    const raghuEntries: LedgerEntry[] = [
      createMockLedgerEntry({
        customerId: customerA,
        entryType: 'YOU_GAVE',
        amountMinor: 12000,
        occurredAt: '2026-11-01T06:00:00Z',
        description: '2L Buffalo Milk',
      }), // ₹120
    ];
    const lakshmiEntries: LedgerEntry[] = [
      createMockLedgerEntry({
        customerId: customerB,
        entryType: 'YOU_GAVE',
        amountMinor: 18000,
        occurredAt: '2026-11-01T06:30:00Z',
        description: '3L Buffalo Milk',
      }), // ₹180
    ];

    // 2. Retail booth cash transactions
    const cashbook: CashTransaction[] = [
      {
        id: 'cb1',
        businessId,
        type: 'CASH_IN',
        amountMinor: 250000,
        occurredAt: '2026-11-01T05:30:00Z',
        notes: 'Opening cash float',
      }, // ₹2,500
      {
        id: 'cb2',
        businessId,
        type: 'CASH_IN',
        amountMinor: 480000,
        occurredAt: '2026-11-01T08:30:00Z',
        notes: 'Morning retail counter cash sales',
      }, // ₹4,800
      {
        id: 'cb3',
        businessId,
        type: 'CASH_OUT',
        amountMinor: 150000,
        occurredAt: '2026-11-01T10:00:00Z',
        notes: 'Green fodder purchase',
      }, // ₹1,500
    ];

    // 3. Operating expenses
    const expenses: BusinessExpense[] = [
      {
        id: 'exp1',
        businessId,
        category: 'WAGES',
        amountMinor: 50000,
        expenseDate: '2026-11-01',
        paymentMethod: 'CASH',
        notes: 'Daily farm worker wage',
      }, // ₹500
      {
        id: 'exp2',
        businessId,
        category: 'TRANSPORT',
        amountMinor: 20000,
        expenseDate: '2026-11-01',
        paymentMethod: 'CASH',
        notes: 'Diesel for delivery auto',
      }, // ₹200
    ];

    // Deduct daily expenses from cashbook
    cashbook.push({
      id: 'cb4',
      businessId,
      type: 'CASH_OUT',
      amountMinor: 50000,
      occurredAt: '2026-11-01T18:00:00Z',
      notes: 'Daily worker wage',
    });
    cashbook.push({
      id: 'cb5',
      businessId,
      type: 'CASH_OUT',
      amountMinor: 20000,
      occurredAt: '2026-11-01T18:30:00Z',
      notes: 'Delivery auto diesel',
    });

    // Verifications
    const cashSummary = calculateCashbookSummary(cashbook);
    // Total in: 2500 + 4800 = 7300 (730000)
    // Total out: 1500 + 500 + 200 = 2200 (220000)
    // Net cash: 5100 (510000)
    assert.equal(cashSummary.totalInMinor, 730000);
    assert.equal(cashSummary.totalOutMinor, 220000);
    assert.equal(cashSummary.netCashBalanceMinor, 510000);

    const expenseSummary = aggregateExpensesByCategory(expenses);
    assert.equal(expenseSummary.totalExpenseMinor, 70000); // ₹700
    assert.equal(expenseSummary.categoryTotals['WAGES'], 50000);
    assert.equal(expenseSummary.categoryTotals['TRANSPORT'], 20000);

    // Customer ledger running dues
    assert.equal(calculateCustomerBalance(raghuEntries).netBalanceMinor, 12000);
    assert.equal(calculateCustomerBalance(lakshmiEntries).netBalanceMinor, 18000);
  });

  it('Scenario 4: Electronics Retailer Contact Import & Payment Reminder Deep Links', () => {
    // 1. Raw phone from phone contacts
    const rawContact = { name: 'K. Venkat Rao', phone: '098490 12345' };
    const phoneNorm = normalizeIndianPhoneNumber(rawContact.phone);
    assert.equal(phoneNorm.valid, true);
    assert.equal(phoneNorm.normalized, '+919849012345');

    // 2. Customer ledger entry for TV purchase
    const customerId = 'cust-venkat';
    const entries: LedgerEntry[] = [
      createMockLedgerEntry({
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: 2850000,
        occurredAt: '2026-11-01T11:00:00Z',
        description: '43-inch LED Smart TV',
      }), // ₹28,500
      createMockLedgerEntry({
        customerId,
        entryType: 'YOU_GOT',
        amountMinor: 1000000,
        occurredAt: '2026-11-01T11:15:00Z',
        paymentMethod: 'UPI',
        description: 'Down payment',
      }), // ₹10,000
    ];

    const bal = calculateCustomerBalance(entries);
    assert.equal(bal.netBalanceMinor, 1850000); // ₹18,500
    assert.equal(formatINR(bal.netBalanceMinor), '₹18,500.00');

    // 3. Build WhatsApp / SMS reminder message in Telugu
    const message = buildReminderMessage({
      businessName: 'Metro Electronics',
      customerName: rawContact.name,
      amountMinor: bal.netBalanceMinor,
      dueDate: '2026-11-20',
      upiId: 'metroelectronics@icici',
      locale: 'te',
    });

    assert.match(message, /నమస్కారం K\. Venkat Rao గారు/);
    assert.match(message, /₹18,500\.00/);
    assert.match(message, /metroelectronics@icici/);

    // 4. Generate clickable deep links
    const waUrl = buildWhatsAppUrl('9849012345', message);
    assert.match(waUrl, /^https:\/\/wa\.me\/919849012345\?text=/);

    const smsUrl = buildSmsUrl('9849012345', message);
    assert.match(smsUrl, /^sms:9849012345\?body=/);
  });

  it('Scenario 5: Cloth Merchant Disputed Transactions, Reversal & Partial Manual Allocation', () => {
    const customerId = 'deepika-textiles';

    // 1. Merchant ships 3 shipments
    const e1 = createMockLedgerEntry({
      customerId,
      entryType: 'YOU_GAVE',
      amountMinor: 6000000,
      occurredAt: '2026-10-05T10:00:00Z',
      description: 'Shipment 101: Cotton Sarees',
    }); // ₹60,000
    const e2 = createMockLedgerEntry({
      customerId,
      entryType: 'YOU_GAVE',
      amountMinor: 4000000,
      occurredAt: '2026-10-10T11:00:00Z',
      description: 'Shipment 102: Silk Sarees',
    }); // ₹40,000
    const e3 = createMockLedgerEntry({
      customerId,
      entryType: 'YOU_GAVE',
      amountMinor: 3000000,
      occurredAt: '2026-10-15T12:00:00Z',
      description: 'Shipment 103: Chiffon Sarees',
    }); // ₹30,000

    const ledger = [e1, e2, e3];
    assert.equal(calculateCustomerBalance(ledger).netBalanceMinor, 13000000); // ₹1,30,000

    // 2. Shipment 102 has dye defects; merchant records auditable REVERSAL
    e2.status = 'REVERSED';
    e2.reversalReason = 'Dye defect batch returned to Surat mill';

    // Balance automatically reduces by ₹40,000 to ₹90,000
    const balAfterDispute = calculateCustomerBalance(ledger);
    assert.equal(balAfterDispute.netBalanceMinor, 9000000); // ₹90,000

    // Running balances reflect the reversal
    const running = calculateRunningBalances(ledger);
    assert.equal(running[0].runningBalanceMinor, 6000000); // e1 posted: 60,000
    assert.equal(running[1].runningBalanceMinor, 6000000); // e2 reversed: still 60,000
    assert.equal(running[2].runningBalanceMinor, 9000000); // e3 posted: 90,000

    // 3. Customer makes partial NEFT payment of ₹50,000
    const dues = new Map([[customerId, 9000000]]);
    const validManual = validateManualAllocations({
      paymentAmountMinor: 5000000, // ₹50,000
      alreadyAllocatedMinor: 0,
      newAllocations: [{ subCustomerId: customerId, amountMinor: 5000000 }],
      subCustomerOutstandings: dues,
    });
    assert.equal(validManual.valid, true);

    ledger.push(
      createMockLedgerEntry({
        customerId,
        entryType: 'YOU_GOT',
        amountMinor: 5000000,
        occurredAt: '2026-10-25T14:00:00Z',
        description: 'NEFT Payment',
      })
    );

    const finalBal = calculateCustomerBalance(ledger);
    assert.equal(finalBal.netBalanceMinor, 4000000); // ₹40,000 remaining due
    assert.equal(finalBal.balanceType, 'RECEIVABLE');
    assert.equal(ledger.length, 4);
  });
});
