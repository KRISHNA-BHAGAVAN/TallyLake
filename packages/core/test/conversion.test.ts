import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateCustomerToSupplierConversion,
  validateSupplierToCustomerConversion,
  validateRoleConversion,
  mapCustomerEntryToSupplierEntry,
  mapSupplierEntryToCustomerEntry,
  mapCustomerToSupplier,
  mapSupplierToCustomer,
  verifyConversionBalanceInvariant,
  calculateCustomerBalance,
  calculateSupplierBalance,
} from '../src/index';
import type { CustomerBalanceSummary, SupplierBalanceSummary } from '../src/ledger';
import type { LedgerEntry, SupplierLedgerEntry } from '@tally-lake/contracts';

describe('Customer <-> Supplier Role Conversion Pure Logic (Milestone M7)', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';

  it('validates customer to supplier conversion for valid independent customer', () => {
    const result = validateCustomerToSupplierConversion({
      customer: {
        id: 'cust-1',
        businessId,
        name: 'Ramesh Stores',
        phone: '+919876543210',
        address: '123 Market Rd',
        email: 'ramesh@example.com',
        notes: 'Regular wholesaler candidate',
        parentCustomerId: null,
        isArchived: false,
      },
      activeSubCustomerCount: 0,
    });

    assert.equal(result.valid, true);
    assert.equal(result.error, undefined);
  });

  it('rejects conversion of customer with active sub-customers', () => {
    const result = validateCustomerToSupplierConversion({
      customer: {
        id: 'cust-parent',
        businessId,
        name: 'Parent Corp',
        parentCustomerId: null,
        isArchived: false,
      },
      activeSubCustomerCount: 2,
    });

    assert.equal(result.valid, false);
    assert.equal(result.code, 'HAS_SUB_CUSTOMERS');
    assert.match(result.error || '', /sub-customer/i);
  });

  it('rejects conversion of a sub-customer directly without first making independent', () => {
    const result = validateCustomerToSupplierConversion({
      customer: {
        id: 'cust-child',
        businessId,
        name: 'Branch 1',
        parentCustomerId: 'parent-123',
        isArchived: false,
      },
      activeSubCustomerCount: 0,
    });

    assert.equal(result.valid, false);
    assert.equal(result.code, 'IS_SUB_CUSTOMER');
    assert.match(result.error || '', /independent/i);
  });

  it('rejects conversion of an archived customer', () => {
    const result = validateCustomerToSupplierConversion({
      customer: {
        id: 'cust-archived',
        businessId,
        name: 'Old Customer',
        parentCustomerId: null,
        isArchived: true,
      },
      activeSubCustomerCount: 0,
    });

    assert.equal(result.valid, false);
    assert.equal(result.code, 'CUSTOMER_ARCHIVED');
    assert.match(result.error || '', /archived/i);
  });

  it('validates supplier to customer conversion for active supplier', () => {
    const result = validateSupplierToCustomerConversion({
      supplier: {
        id: 'supp-1',
        businessId,
        name: 'Sharma Distributors',
        phone: '+919123456780',
        gstin: '29ABCDE1234F1Z5',
        isArchived: false,
      },
    });

    assert.equal(result.valid, true);
  });

  it('rejects conversion of an archived supplier', () => {
    const result = validateSupplierToCustomerConversion({
      supplier: {
        id: 'supp-archived',
        businessId,
        name: 'Closed Supplier',
        isArchived: true,
      },
    });

    assert.equal(result.valid, false);
    assert.equal(result.code, 'SUPPLIER_ARCHIVED');
    assert.match(result.error || '', /archived/i);
  });

  it('validates conversion via unified validateRoleConversion dispatcher', () => {
    const custSuccess = validateRoleConversion({
      role: 'CUSTOMER_TO_SUPPLIER',
      customer: {
        id: 'c-1',
        businessId,
        name: 'Cust 1',
        parentCustomerId: null,
        isArchived: false,
      },
      activeSubCustomerCount: 0,
    });
    assert.equal(custSuccess.valid, true);

    const suppSuccess = validateRoleConversion({
      role: 'SUPPLIER_TO_CUSTOMER',
      supplier: {
        id: 's-1',
        businessId,
        name: 'Supp 1',
        isArchived: false,
      },
    });
    assert.equal(suppSuccess.valid, true);

    const missingCustomer = validateRoleConversion({
      role: 'CUSTOMER_TO_SUPPLIER',
    });
    assert.equal(missingCustomer.valid, false);

    const missingSupplier = validateRoleConversion({
      role: 'SUPPLIER_TO_CUSTOMER',
    });
    assert.equal(missingSupplier.valid, false);
  });

  it('preserves all entry metadata and fields when mapping customer entry to supplier entry', () => {
    const customerEntry: LedgerEntry = {
      id: 'entry-uuid-1234',
      businessId,
      customerId: 'cust-source-id',
      entryType: 'YOU_GAVE',
      openingBalanceType: null,
      amountMinor: 75000,
      currency: 'INR',
      occurredAt: '2026-11-15T14:30:00Z',
      dueDate: '2026-11-30',
      description: 'Fertilizer bulk bags',
      paymentMethod: 'UPI',
      reference: 'UPI-REF-999',
      attachmentUri: 'file:///data/bill.pdf',
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: 'user-agent-1',
      createdAt: '2026-11-15T14:30:00Z',
      updatedAt: '2026-11-15T14:30:00Z',
    };

    const targetSupplierId = 'supp-target-id';
    const supplierEntry = mapCustomerEntryToSupplierEntry(customerEntry, targetSupplierId);

    assert.equal(supplierEntry.id, customerEntry.id);
    assert.equal(supplierEntry.businessId, customerEntry.businessId);
    assert.equal(supplierEntry.supplierId, targetSupplierId);
    assert.equal(supplierEntry.entryType, 'YOU_GAVE');
    assert.equal(supplierEntry.amountMinor, 75000);
    assert.equal(supplierEntry.occurredAt, customerEntry.occurredAt);
    assert.equal(supplierEntry.dueDate, '2026-11-30');
    assert.equal(supplierEntry.description, 'Fertilizer bulk bags');
    assert.equal(supplierEntry.paymentMethod, 'UPI');
    assert.equal(supplierEntry.reference, 'UPI-REF-999');
    assert.equal(supplierEntry.attachmentUri, 'file:///data/bill.pdf');
    assert.equal(supplierEntry.status, 'POSTED');
    assert.equal((supplierEntry as any).customerId, undefined);
  });

  it('preserves all entry metadata when mapping supplier entry to customer entry (reverse conversion)', () => {
    const supplierEntry: SupplierLedgerEntry = {
      id: 'entry-uuid-5678',
      businessId,
      supplierId: 'supp-source-id',
      entryType: 'YOU_GOT',
      openingBalanceType: null,
      amountMinor: 120000,
      currency: 'INR',
      occurredAt: '2026-11-16T10:00:00Z',
      dueDate: null,
      description: 'Raw materials delivery',
      paymentMethod: 'BANK_TRANSFER',
      reference: 'NEFT-888',
      attachmentUri: 'file:///data/receipt.jpeg',
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: 'user-agent-1',
      createdAt: '2026-11-16T10:00:00Z',
      updatedAt: '2026-11-16T10:00:00Z',
    };

    const targetCustomerId = 'cust-target-id';
    const customerEntry = mapSupplierEntryToCustomerEntry(supplierEntry, targetCustomerId);

    assert.equal(customerEntry.id, supplierEntry.id);
    assert.equal(customerEntry.businessId, supplierEntry.businessId);
    assert.equal(customerEntry.customerId, targetCustomerId);
    assert.equal(customerEntry.entryType, 'YOU_GOT');
    assert.equal(customerEntry.amountMinor, 120000);
    assert.equal(customerEntry.paymentMethod, 'BANK_TRANSFER');
    assert.equal(customerEntry.reference, 'NEFT-888');
    assert.equal(customerEntry.attachmentUri, 'file:///data/receipt.jpeg');
    assert.equal((customerEntry as any).supplierId, undefined);
  });

  it('validates exact balance conservation theorem between Customer and Supplier', () => {
    // Customer Khata: Gave ₹1,000, Got ₹400 -> Net = +₹600 (Merchant will get ₹600)
    // Converted to Supplier Khata: Gave ₹1,000, Got ₹400 -> Net = -₹600 (Merchant will get ₹600 as advance)
    const custEntries: LedgerEntry[] = [
      {
        id: 'e1',
        businessId,
        customerId: 'party-1',
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 100000,
        currency: 'INR',
        occurredAt: '2026-11-01T10:00:00Z',
        dueDate: null,
        description: 'Supplied goods',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T10:00:00Z',
        updatedAt: '2026-11-01T10:00:00Z',
      },
      {
        id: 'e2',
        businessId,
        customerId: 'party-1',
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 40000,
        currency: 'INR',
        occurredAt: '2026-11-02T10:00:00Z',
        dueDate: null,
        description: 'Partial payment',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-02T10:00:00Z',
        updatedAt: '2026-11-02T10:00:00Z',
      },
    ];

    const suppEntries = custEntries.map((e) =>
      mapCustomerToSupplier(e, 'party-1')
    ) as unknown as SupplierLedgerEntry[];

    const custBal = calculateCustomerBalance(custEntries);
    const suppBal = calculateSupplierBalance(suppEntries);

    assert.equal(custBal.netBalanceMinor, 60000); // Customer owes ₹600
    assert.equal(suppBal.netBalanceMinor, -60000); // Advance of ₹600 with supplier
    assert.equal(custBal.netBalanceMinor, -suppBal.netBalanceMinor);

    const verification = verifyConversionBalanceInvariant({
      customerBalance: custBal,
      supplierBalance: suppBal,
    });
    assert.equal(verification.invariantPreserved, true);
  });

  it('catches balance invariant violation if entries are manipulated', () => {
    const custBal: CustomerBalanceSummary = {
      openingBalanceMinor: 0,
      openingReceivableMinor: 0,
      openingAdvanceMinor: 0,
      totalGaveMinor: 5000,
      totalGotMinor: 2000,
      netBalanceMinor: 3000,
      balanceType: 'RECEIVABLE',
    };

    const suppBalWrong: SupplierBalanceSummary = {
      openingBalanceMinor: 0,
      openingPayableMinor: 0,
      openingAdvanceMinor: 0,
      totalGaveMinor: 5000,
      totalGotMinor: 2000,
      netBalanceMinor: -2500, // Should be -3000
      balanceType: 'ADVANCE',
    };

    const check = verifyConversionBalanceInvariant({
      customerBalance: custBal,
      supplierBalance: suppBalWrong,
    });
    assert.equal(check.invariantPreserved, false);
    assert.match(check.reason || '', /Net balance invariant failed/);
  });

  it('preserves balance symmetry invariant when converting Customer to Supplier with null openingBalanceType', () => {
    // In Customer ledger: openingBalanceType === null defaults to YOU_GAVE (receivable debt owed by customer)
    // When converted to Supplier: openingBalanceType must normalize to YOU_GAVE (advance paid to supplier)
    // Expected: supplier.netBalanceMinor === -1 * customer.netBalanceMinor
    const custOpeningEntry: LedgerEntry = {
      id: 'cust-open-1',
      businessId,
      customerId: 'party-cust-1',
      entryType: 'OPENING_BALANCE',
      openingBalanceType: null,
      amountMinor: 100000, // ₹1,000
      currency: 'INR',
      occurredAt: '2026-11-01T00:00:00Z',
      dueDate: null,
      description: 'Opening balance legacy null',
      paymentMethod: null,
      reference: null,
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    };

    const targetSupplierId = 'supp-party-1';
    const mappedSupplierEntry = mapCustomerEntryToSupplierEntry(custOpeningEntry, targetSupplierId);

    // Assert explicit normalization
    assert.equal(mappedSupplierEntry.openingBalanceType, 'YOU_GAVE');

    const custBal = calculateCustomerBalance([custOpeningEntry]);
    const suppBal = calculateSupplierBalance([
      mappedSupplierEntry as unknown as SupplierLedgerEntry,
    ]);

    assert.equal(custBal.netBalanceMinor, 100000); // Customer owes merchant ₹1,000 (RECEIVABLE)
    assert.equal(custBal.balanceType, 'RECEIVABLE');
    assert.equal(suppBal.netBalanceMinor, -100000); // Merchant paid advance ₹1,000 (ADVANCE)
    assert.equal(suppBal.balanceType, 'ADVANCE');

    // Invariant: Supplier balance === -1 * Customer balance
    assert.equal(suppBal.netBalanceMinor, -1 * custBal.netBalanceMinor);

    const verification = verifyConversionBalanceInvariant({
      customerBalance: custBal,
      supplierBalance: suppBal,
    });
    assert.equal(verification.invariantPreserved, true);
  });

  it('preserves balance symmetry invariant when reverse converting Supplier to Customer with null openingBalanceType', () => {
    // In Supplier ledger: openingBalanceType === null defaults to YOU_GOT (payable debt owed to supplier)
    // When converted to Customer: openingBalanceType must normalize to YOU_GOT (advance credit from customer)
    // Expected: customer.netBalanceMinor === -1 * supplier.netBalanceMinor
    const suppOpeningEntry: SupplierLedgerEntry = {
      id: 'supp-open-1',
      businessId,
      supplierId: 'party-supp-1',
      entryType: 'OPENING_BALANCE',
      openingBalanceType: null,
      amountMinor: 150000, // ₹1,500
      currency: 'INR',
      occurredAt: '2026-11-01T00:00:00Z',
      dueDate: null,
      description: 'Opening supplier balance legacy null',
      paymentMethod: null,
      reference: null,
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    };

    const targetCustomerId = 'cust-party-1';
    const mappedCustomerEntry = mapSupplierEntryToCustomerEntry(suppOpeningEntry, targetCustomerId);

    // Assert explicit normalization
    assert.equal(mappedCustomerEntry.openingBalanceType, 'YOU_GOT');

    const suppBal = calculateSupplierBalance([suppOpeningEntry]);
    const custBal = calculateCustomerBalance([mappedCustomerEntry as unknown as LedgerEntry]);

    assert.equal(suppBal.netBalanceMinor, 150000); // Merchant owes supplier ₹1,500 (PAYABLE)
    assert.equal(suppBal.balanceType, 'PAYABLE');
    assert.equal(custBal.netBalanceMinor, -150000); // Customer has advance ₹1,500 (ADVANCE)
    assert.equal(custBal.balanceType, 'ADVANCE');

    // Invariant: Customer balance === -1 * Supplier balance
    assert.equal(custBal.netBalanceMinor, -1 * suppBal.netBalanceMinor);

    const verification = verifyConversionBalanceInvariant({
      customerBalance: custBal,
      supplierBalance: suppBal,
    });
    assert.equal(verification.invariantPreserved, true);
  });

  it('preserves balance symmetry invariant when openingBalanceType is undefined/omitted', () => {
    const custEntryOmitted: LedgerEntry = {
      id: 'cust-open-omitted',
      businessId,
      customerId: 'party-cust-2',
      entryType: 'OPENING_BALANCE',
      amountMinor: 80000,
      currency: 'INR',
      occurredAt: '2026-11-01T00:00:00Z',
      dueDate: null,
      description: 'Omitted opening balance type',
      paymentMethod: null,
      reference: null,
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    };

    const mappedSupplier = mapCustomerEntryToSupplierEntry(custEntryOmitted, 'supp-party-2');
    assert.equal(mappedSupplier.openingBalanceType, 'YOU_GAVE');

    const cBal = calculateCustomerBalance([custEntryOmitted]);
    const sBal = calculateSupplierBalance([mappedSupplier as unknown as SupplierLedgerEntry]);
    assert.equal(sBal.netBalanceMinor, -1 * cBal.netBalanceMinor);

    const suppEntryOmitted: SupplierLedgerEntry = {
      id: 'supp-open-omitted',
      businessId,
      supplierId: 'supp-party-3',
      entryType: 'OPENING_BALANCE',
      amountMinor: 60000,
      currency: 'INR',
      occurredAt: '2026-11-01T00:00:00Z',
      dueDate: null,
      description: 'Omitted supplier opening balance type',
      paymentMethod: null,
      reference: null,
      attachmentUri: null,
      status: 'POSTED',
      reversalOfId: null,
      reversalReason: null,
      createdByUserId: null,
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    };

    const mappedCustomer = mapSupplierEntryToCustomerEntry(suppEntryOmitted, 'cust-party-3');
    assert.equal(mappedCustomer.openingBalanceType, 'YOU_GOT');

    const sBal2 = calculateSupplierBalance([suppEntryOmitted]);
    const cBal2 = calculateCustomerBalance([mappedCustomer as unknown as LedgerEntry]);
    assert.equal(cBal2.netBalanceMinor, -1 * sBal2.netBalanceMinor);
  });

  it('preserves running balances and conservation in mixed ledger with null openingBalanceType', () => {
    const custEntries: LedgerEntry[] = [
      {
        id: 'e0',
        businessId,
        customerId: 'party-mixed',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: null,
        amountMinor: 100000, // ₹1,000 receivable
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00Z',
        dueDate: null,
        description: 'Opening balance',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-01T00:00:00Z',
      },
      {
        id: 'e1',
        businessId,
        customerId: 'party-mixed',
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 50000, // ₹500 gave
        currency: 'INR',
        occurredAt: '2026-11-02T00:00:00Z',
        dueDate: null,
        description: 'Credit item',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-02T00:00:00Z',
        updatedAt: '2026-11-02T00:00:00Z',
      },
      {
        id: 'e2',
        businessId,
        customerId: 'party-mixed',
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 30000, // ₹300 got
        currency: 'INR',
        occurredAt: '2026-11-03T00:00:00Z',
        dueDate: null,
        description: 'Payment',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-03T00:00:00Z',
        updatedAt: '2026-11-03T00:00:00Z',
      },
    ];

    const mappedSupplierEntries = custEntries.map((e) =>
      mapCustomerEntryToSupplierEntry(e, 'party-mixed')
    ) as unknown as SupplierLedgerEntry[];

    const custBal = calculateCustomerBalance(custEntries);
    const suppBal = calculateSupplierBalance(mappedSupplierEntries);

    assert.equal(custBal.netBalanceMinor, 120000);
    assert.equal(suppBal.netBalanceMinor, -120000);
    assert.equal(custBal.netBalanceMinor, -1 * suppBal.netBalanceMinor);

    const verification = verifyConversionBalanceInvariant({
      customerBalance: custBal,
      supplierBalance: suppBal,
    });
    assert.equal(verification.invariantPreserved, true);
  });
});
