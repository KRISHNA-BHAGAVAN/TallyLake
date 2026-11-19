import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CustomerSchema,
  CreateCustomerSchema,
  UpdateCustomerSchema,
  ConvertCustomerHierarchySchema,
  CreateLedgerEntrySchema,
  ReverseLedgerEntrySchema,
  CreatePaymentSchema,
  AllocatePaymentSchema,
} from '../../packages/contracts/src/index';

// Authoritative Indian Phone Normalizer & Validator per F21 specification
export function normalizeIndianPhoneNumber(rawPhone: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { valid: false, error: 'Phone number is required.' };
  }

  // Remove spaces, hyphens, parentheses, and dots
  const cleaned = rawPhone.replace(/[\s\-().]/g, '');

  // Must only contain digits after stripping leading +
  const digitsOnly = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;
  if (!/^\d+$/.test(digitsOnly)) {
    return { valid: false, error: 'Phone number contains invalid non-numeric characters.' };
  }

  let tenDigitNumber = '';

  if (cleaned.startsWith('+91')) {
    tenDigitNumber = cleaned.slice(3);
  } else if (cleaned.startsWith('91') && cleaned.length === 12) {
    tenDigitNumber = cleaned.slice(2);
  } else if (cleaned.startsWith('0') && cleaned.length === 11) {
    tenDigitNumber = cleaned.slice(1);
  } else if (cleaned.length === 10) {
    tenDigitNumber = cleaned;
  } else {
    return {
      valid: false,
      error: `Invalid phone length (${cleaned.length} characters). Indian numbers must be 10 digits.`,
    };
  }

  // In India, mobile numbers start with 6, 7, 8, or 9
  if (!/^[6-9]\d{9}$/.test(tenDigitNumber)) {
    return { valid: false, error: 'Indian mobile numbers must start with 6, 7, 8, or 9.' };
  }

  return {
    valid: true,
    normalized: `+91${tenDigitNumber}`,
  };
}

describe('Tier 1: F21 — Indian Phone Normalization & Validation', () => {
  it('normalizes a standard 10-digit mobile number to E.164 (+91)', () => {
    const result = normalizeIndianPhoneNumber('9876543210');
    assert.equal(result.valid, true);
    assert.equal(result.normalized, '+919876543210');
  });

  it('normalizes phone with leading zero (STD prefix 0)', () => {
    const result = normalizeIndianPhoneNumber('09876543210');
    assert.equal(result.valid, true);
    assert.equal(result.normalized, '+919876543210');
  });

  it('normalizes phone with existing country code +91 and spaces', () => {
    const result = normalizeIndianPhoneNumber('+91 98765 43210');
    assert.equal(result.valid, true);
    assert.equal(result.normalized, '+919876543210');
  });

  it('normalizes phone with dashes and parentheses formatting', () => {
    const result = normalizeIndianPhoneNumber('(98765)-43210');
    assert.equal(result.valid, true);
    assert.equal(result.normalized, '+919876543210');
  });

  it('normalizes 12-digit number starting with 91', () => {
    const result = normalizeIndianPhoneNumber('919876543210');
    assert.equal(result.valid, true);
    assert.equal(result.normalized, '+919876543210');
  });

  it('rejects numbers shorter than 10 digits', () => {
    const result = normalizeIndianPhoneNumber('987654321');
    assert.equal(result.valid, false);
    assert.match(result.error!, /Invalid phone length/);
  });

  it('rejects numbers longer than 12 digits', () => {
    const result = normalizeIndianPhoneNumber('91987654321099');
    assert.equal(result.valid, false);
    assert.match(result.error!, /Invalid phone length/);
  });

  it('rejects numbers starting with invalid digits (e.g. 0-5 in 10-digit format)', () => {
    const result = normalizeIndianPhoneNumber('1234567890');
    assert.equal(result.valid, false);
    assert.match(result.error!, /must start with 6, 7, 8, or 9/);
  });

  it('rejects non-numeric characters inside the number', () => {
    const result = normalizeIndianPhoneNumber('98765ABC10');
    assert.equal(result.valid, false);
    assert.match(result.error!, /invalid non-numeric characters/);
  });
});

describe('Tier 1: F19 & F20 — Dual Customer Creation & Contact Picker Contract', () => {
  interface DeviceContact {
    id: string;
    name: string;
    phoneNumber?: string;
  }

  function createCustomerFromContact(contact: DeviceContact, businessId: string) {
    const phoneResult = contact.phoneNumber
      ? normalizeIndianPhoneNumber(contact.phoneNumber)
      : null;
    return CreateCustomerSchema.safeParse({
      id: crypto.randomUUID(),
      businessId,
      name: contact.name,
      phone: phoneResult?.valid ? phoneResult.normalized : null,
      openingBalanceMinor: 0,
      openingBalanceType: 'YOU_GAVE',
    });
  }

  function createCustomerManual(params: {
    name: string;
    phone?: string;
    businessId: string;
    openingBalanceRupees?: number;
    openingBalanceType?: 'YOU_GAVE' | 'YOU_GOT';
  }) {
    const phoneResult = params.phone ? normalizeIndianPhoneNumber(params.phone) : null;
    return CreateCustomerSchema.safeParse({
      id: crypto.randomUUID(),
      businessId: params.businessId,
      name: params.name,
      phone: phoneResult?.valid ? phoneResult.normalized : (params.phone ?? null),
      openingBalanceMinor: Math.round((params.openingBalanceRupees || 0) * 100),
      openingBalanceType: params.openingBalanceType || 'YOU_GAVE',
    });
  }

  const businessId = '11111111-1111-4111-8111-111111111111';

  it('creates customer successfully when importing from device contact', () => {
    const contact: DeviceContact = {
      id: 'contact_123',
      name: 'Ravi Teja',
      phoneNumber: '9848012345',
    };

    const parsed = createCustomerFromContact(contact, businessId);
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.name, 'Ravi Teja');
      assert.equal(parsed.data.phone, '+919848012345');
      assert.equal(parsed.data.openingBalanceMinor, 0);
    }
  });

  it('creates customer successfully via manual data entry', () => {
    const parsed = createCustomerManual({
      name: 'Balaji Hardware',
      phone: '9440012345',
      businessId,
      openingBalanceRupees: 500.5,
      openingBalanceType: 'YOU_GAVE',
    });

    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.name, 'Balaji Hardware');
      assert.equal(parsed.data.phone, '+919440012345');
      assert.equal(parsed.data.openingBalanceMinor, 50050); // 500.50 * 100
      assert.equal(parsed.data.openingBalanceType, 'YOU_GAVE');
    }
  });

  it('supports contact selection without phone number (name only)', () => {
    const contact: DeviceContact = {
      id: 'contact_name_only',
      name: 'Suresh Store',
    };

    const parsed = createCustomerFromContact(contact, businessId);
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.name, 'Suresh Store');
      assert.equal(parsed.data.phone, null);
    }
  });
});

describe('Tier 1: F25 — Form Validation Schemas & Inline Error Feedback Contracts', () => {
  const businessId = '11111111-1111-4111-8111-111111111111';
  const customerId = '22222222-2222-4222-8222-222222222222';

  describe('Customer Creation Form Validation', () => {
    it('rejects customer creation when name is empty string', () => {
      const result = CreateCustomerSchema.safeParse({
        id: crypto.randomUUID(),
        businessId,
        name: '',
      });
      assert.equal(result.success, false);
      assert.ok(result.error.issues.some((i) => i.path.includes('name')));
    });

    it('rejects customer creation when name exceeds 200 characters', () => {
      const longName = 'A'.repeat(201);
      const result = CreateCustomerSchema.safeParse({
        id: crypto.randomUUID(),
        businessId,
        name: longName,
      });
      assert.equal(result.success, false);
      assert.ok(result.error.issues.some((i) => i.path.includes('name')));
    });

    it('rejects invalid email formats', () => {
      const result = CreateCustomerSchema.safeParse({
        id: crypto.randomUUID(),
        businessId,
        name: 'Valid Name',
        email: 'not-an-email',
      });
      assert.equal(result.success, false);
      assert.ok(result.error.issues.some((i) => i.path.includes('email')));
    });

    it('rejects negative opening balance', () => {
      const result = CreateCustomerSchema.safeParse({
        id: crypto.randomUUID(),
        businessId,
        name: 'Valid Name',
        openingBalanceMinor: -500,
      });
      assert.equal(result.success, false);
      assert.ok(result.error.issues.some((i) => i.path.includes('openingBalanceMinor')));
    });

    it('rejects non-UUID parentCustomerId format', () => {
      const result = CreateCustomerSchema.safeParse({
        id: crypto.randomUUID(),
        businessId,
        name: 'Valid Name',
        parentCustomerId: 'invalid-parent-id',
      });
      assert.equal(result.success, false);
      assert.ok(result.error.issues.some((i) => i.path.includes('parentCustomerId')));
    });
  });

  describe('Ledger Entry Form Validation', () => {
    it('accepts valid YOU_GAVE and YOU_GOT entries with positive amounts', () => {
      const gave = CreateLedgerEntrySchema.safeParse({
        id: crypto.randomUUID(),
        businessId,
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: 100000,
        occurredAt: new Date().toISOString(),
        description: 'Fertilizer 50kg bag',
      });
      assert.equal(gave.success, true);

      const got = CreateLedgerEntrySchema.safeParse({
        id: crypto.randomUUID(),
        businessId,
        customerId,
        entryType: 'YOU_GOT',
        amountMinor: 50000,
        occurredAt: new Date().toISOString(),
        paymentMethod: 'CASH',
      });
      assert.equal(got.success, true);
    });

    it('rejects ledger entry with zero or negative amount', () => {
      const zeroResult = CreateLedgerEntrySchema.safeParse({
        id: crypto.randomUUID(),
        businessId,
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: 0,
        occurredAt: new Date().toISOString(),
      });
      assert.equal(zeroResult.success, false);

      const negResult = CreateLedgerEntrySchema.safeParse({
        id: crypto.randomUUID(),
        businessId,
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: -100,
        occurredAt: new Date().toISOString(),
      });
      assert.equal(negResult.success, false);
    });

    it('rejects invalid entry types outside the enum', () => {
      const result = CreateLedgerEntrySchema.safeParse({
        id: crypto.randomUUID(),
        businessId,
        customerId,
        entryType: 'INVALID_TYPE' as any,
        amountMinor: 5000,
        occurredAt: new Date().toISOString(),
      });
      assert.equal(result.success, false);
    });

    it('rejects description longer than 500 characters', () => {
      const result = CreateLedgerEntrySchema.safeParse({
        id: crypto.randomUUID(),
        businessId,
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: 5000,
        occurredAt: new Date().toISOString(),
        description: 'X'.repeat(501),
      });
      assert.equal(result.success, false);
      assert.ok(result.error.issues.some((i) => i.path.includes('description')));
    });

    it('validates ReverseLedgerEntrySchema requires non-empty reason', () => {
      const emptyReason = ReverseLedgerEntrySchema.safeParse({
        entryId: crypto.randomUUID(),
        reason: '',
      });
      assert.equal(emptyReason.success, false);

      const validReason = ReverseLedgerEntrySchema.safeParse({
        entryId: crypto.randomUUID(),
        reason: 'Customer returned damaged goods',
      });
      assert.equal(validReason.success, true);
    });
  });

  describe('Payment & Allocation Form Validation', () => {
    it('accepts valid payment creation with default CASH method', () => {
      const payment = CreatePaymentSchema.safeParse({
        id: crypto.randomUUID(),
        businessId,
        customerId,
        amountMinor: 500000, // ₹5,000
        paymentDate: new Date().toISOString(),
      });
      assert.equal(payment.success, true);
      if (payment.success) {
        assert.equal(payment.data.paymentMethod, 'CASH');
      }
    });

    it('rejects payment creation with zero amount', () => {
      const payment = CreatePaymentSchema.safeParse({
        id: crypto.randomUUID(),
        businessId,
        customerId,
        amountMinor: 0,
        paymentDate: new Date().toISOString(),
      });
      assert.equal(payment.success, false);
    });

    it('rejects payment allocation when allocations array is empty', () => {
      const alloc = AllocatePaymentSchema.safeParse({
        paymentId: crypto.randomUUID(),
        businessId,
        allocations: [],
      });
      assert.equal(alloc.success, false);
    });

    it('rejects payment allocation with non-positive amount', () => {
      const alloc = AllocatePaymentSchema.safeParse({
        paymentId: crypto.randomUUID(),
        businessId,
        allocations: [
          {
            subCustomerId: crypto.randomUUID(),
            amountMinor: -100,
          },
        ],
      });
      assert.equal(alloc.success, false);
    });
  });
});

import {
  validateCustomerForm,
  validateTransactionForm,
  validateInvoiceForm,
  isValidDateString,
  normalizeIndianPhoneNumber as mobileNormalizePhone,
} from '../../apps/mobile/src/utils/validation';

describe('Tier 1: M4 — Mobile Form Validation & Helper Units', () => {
  describe('isValidDateString Calendar Validation', () => {
    it('accepts valid YYYY-MM-DD dates', () => {
      assert.equal(isValidDateString('2026-11-20'), true);
      assert.equal(isValidDateString('2024-02-29'), true); // Leap year
    });

    it('rejects non-leap year February 29th', () => {
      assert.equal(isValidDateString('2025-02-29'), false);
    });

    it('rejects invalid months and days', () => {
      assert.equal(isValidDateString('2026-13-01'), false);
      assert.equal(isValidDateString('2026-04-31'), false); // April has 30 days
      assert.equal(isValidDateString('2026-00-10'), false);
      assert.equal(isValidDateString(''), false);
      assert.equal(isValidDateString(null), false);
      assert.equal(isValidDateString('not-a-date'), false);
    });
  });

  describe('validateCustomerForm', () => {
    it('validates a correct customer input', () => {
      const res = validateCustomerForm({
        name: 'Balaji Hardware',
        phone: '9876543210',
        openingBalance: '150.50',
      });
      assert.equal(res.valid, true);
      assert.equal(res.normalizedPhone, '+919876543210');
      assert.equal(res.openingBalancePaise, 15050);
      assert.equal(Object.keys(res.errors).length, 0);
    });

    it('validates customer without phone or opening balance', () => {
      const res = validateCustomerForm({
        name: 'Walk-in Customer',
      });
      assert.equal(res.valid, true);
      assert.equal(res.normalizedPhone, null);
      assert.equal(res.openingBalancePaise, 0);
    });

    it('rejects empty customer name and invalid phone', () => {
      const res = validateCustomerForm({
        name: '   ',
        phone: '12345',
        openingBalance: '-50',
      });
      assert.equal(res.valid, false);
      assert.ok(res.errors.name);
      assert.ok(res.errors.phone);
      assert.ok(res.errors.openingBalance);
    });

    it('rejects name exceeding 200 characters', () => {
      const res = validateCustomerForm({
        name: 'A'.repeat(201),
      });
      assert.equal(res.valid, false);
      assert.ok(res.errors.name);
    });
  });

  describe('validateTransactionForm', () => {
    it('validates a correct YOU_GAVE transaction with due date', () => {
      const res = validateTransactionForm({
        amount: '2500.75',
        description: 'Rice bags credit',
        dueDate: '2026-12-15',
        isGave: true,
      });
      assert.equal(res.valid, true);
      assert.equal(res.amountMinor, 250075);
      assert.equal(Object.keys(res.errors).length, 0);
    });

    it('validates a correct YOU_GOT transaction with reference', () => {
      const res = validateTransactionForm({
        amount: '1000',
        isGave: false,
        reference: 'UPI-987654',
      });
      assert.equal(res.valid, true);
      assert.equal(res.amountMinor, 100000);
    });

    it('rejects zero, negative, and invalid amounts', () => {
      const zero = validateTransactionForm({ amount: '0', isGave: true });
      assert.equal(zero.valid, false);
      assert.ok(zero.errors.amount);

      const neg = validateTransactionForm({ amount: '-50', isGave: true });
      assert.equal(neg.valid, false);

      const empty = validateTransactionForm({ amount: '', isGave: true });
      assert.equal(empty.valid, false);
    });

    it('rejects invalid due dates on YOU_GAVE transactions', () => {
      const badDate = validateTransactionForm({
        amount: '100',
        isGave: true,
        dueDate: '2026-02-31',
      });
      assert.equal(badDate.valid, false);
      assert.ok(badDate.errors.dueDate);
    });

    it('rejects overly long descriptions (>500 chars)', () => {
      const longDesc = validateTransactionForm({
        amount: '100',
        isGave: true,
        description: 'X'.repeat(501),
      });
      assert.equal(longDesc.valid, false);
      assert.ok(longDesc.errors.description);
    });
  });

  describe('validateInvoiceForm', () => {
    it('validates a valid invoice with items and positive total', () => {
      const res = validateInvoiceForm({
        customerName: 'Krishna Enterprises',
        customerPhone: '9849012345',
        items: [
          { description: 'Item 1', quantity: '2', unitPrice: '100' },
          { description: 'Item 2', quantity: '1', unitPrice: '50.5' },
        ],
        grandTotalMinor: 25050,
      });
      assert.equal(res.valid, true);
      assert.equal(res.normalizedPhone, '+919849012345');
      assert.equal(Object.keys(res.errors).length, 0);
    });

    it('rejects invoice with empty customer name or invalid phone', () => {
      const res = validateInvoiceForm({
        customerName: '',
        customerPhone: '12345',
        items: [{ quantity: '1', unitPrice: '10' }],
        grandTotalMinor: 1000,
      });
      assert.equal(res.valid, false);
      assert.ok(res.errors.customerName);
      assert.ok(res.errors.customerPhone);
    });

    it('rejects invoice with empty items list or invalid item quantity/price', () => {
      const emptyItems = validateInvoiceForm({
        customerName: 'Ramesh',
        items: [],
        grandTotalMinor: 0,
      });
      assert.equal(emptyItems.valid, false);
      assert.ok(emptyItems.errors.items);

      const badItem = validateInvoiceForm({
        customerName: 'Ramesh',
        items: [{ quantity: '0', unitPrice: '10' }],
        grandTotalMinor: 0,
      });
      assert.equal(badItem.valid, false);
      assert.ok(badItem.errors.items);
    });
  });

  describe('mobileNormalizePhone Consistency', () => {
    it('behaves identically to test normalizer', () => {
      assert.deepEqual(mobileNormalizePhone('9876543210'), {
        valid: true,
        normalized: '+919876543210',
      });
      assert.deepEqual(mobileNormalizePhone('+91 98765 43210'), {
        valid: true,
        normalized: '+919876543210',
      });
      assert.equal(mobileNormalizePhone('12345').valid, false);
    });
  });
});
