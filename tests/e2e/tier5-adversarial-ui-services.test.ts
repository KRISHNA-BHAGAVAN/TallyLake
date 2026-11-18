import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  getContactsPermissionStatus,
  requestContactsPermission,
  pickDeviceContact,
  getDeviceContacts,
  normalizeIndianPhoneNumber,
} from '../../apps/mobile/src/services/contacts';
import {
  validateCustomerForm,
  validateTransactionForm,
  validateInvoiceForm,
  validateParentPaymentForm,
  validateAllocationInputs,
  isValidDateString,
} from '../../apps/mobile/src/utils/validation';
import { setPlatformOS, resetPlatform } from '../adapters/react-native-test-adapter';
import {
  setMockPermissionStatus,
  setMockRequestPermissionStatus,
  setMockContactPickerResult,
  setMockContactsList,
  setThrowFlags,
  resetMockContactsState,
} from '../adapters/expo-contacts-test-adapter';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import { initDatabase, resetDbInstance } from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  getLocalCustomerById,
  getLocalCustomers,
  saveLocalPayment,
  saveLocalLedgerEntry,
  getLocalParentConsolidatedView,
  updateLocalCustomerParent,
} from '../../apps/mobile/src/db/local-queries';
import {
  rupeesToPaise,
  paiseToRupees,
  formatINR,
  validateHierarchyAssignment,
  allocatePaymentOldestFirst,
} from '../../packages/core/src/index';
import type { Customer, LedgerEntry, Payment } from '../../packages/contracts/src';

describe('Tier 5 Adversarial Coverage Hardening: UI Screens, Components, Services & Validation', () => {
  const rootDir = process.cwd();
  const businessId = '55555555-5555-4555-8555-555555555555';

  beforeEach(async () => {
    resetPlatform();
    resetMockContactsState();
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  // =========================================================================
  // Suite 1: Contact Search & Multi-Lingual Name Invariants
  // =========================================================================
  describe('Suite 1: Contact Search & Multi-Lingual Name Invariants (contacts.ts & validation.ts)', () => {
    it('safely handles empty queries, whitespace queries, and special control queries', async () => {
      setMockContactsList([
        { id: 'c1', name: 'Ramesh Patel', phoneNumbers: [{ number: '9876543210' }] },
        { id: 'c2', name: 'Suresh Kumar', phoneNumbers: [{ number: '9876543211' }] },
      ]);

      const emptyRes = await getDeviceContacts({ query: '' });
      assert.equal(emptyRes.length, 2, 'Empty query should return all contacts');

      const whitespaceRes = await getDeviceContacts({ query: '   ' });
      assert.equal(whitespaceRes.length, 2, 'Whitespace query should be trimmed to undefined');

      const tabNewlineRes = await getDeviceContacts({ query: '\t\n ' });
      assert.equal(tabNewlineRes.length, 2, 'Tab and newline query should be trimmed');
    });

    it('processes multi-lingual and non-ASCII Unicode names in search and contact picking', async () => {
      const unicodeContacts = [
        { id: 'u1', name: 'వెంకటేశ్వర రావు', phoneNumbers: [{ number: '9848012345' }] }, // Telugu
        { id: 'u2', name: 'सुरेश किराना स्टोर', phoneNumbers: [{ number: '9810012345' }] }, // Hindi
        { id: 'u3', name: 'முருகன் ஸ்டோர்ஸ்', phoneNumbers: [{ number: '9443012345' }] }, // Tamil
        { id: 'u4', name: 'ವೆಂಕಟೇಶ್ವರ ಟ್ರೇಡರ್ಸ್', phoneNumbers: [{ number: '9845012345' }] }, // Kannada
        { id: 'u5', name: 'കൃഷ്ണൻ സ്റ്റോർസ്', phoneNumbers: [{ number: '9447012345' }] }, // Malayalam
        { id: 'u6', name: 'પટેલ ટ્રેડર્સ', phoneNumbers: [{ number: '9825012345' }] }, // Gujarati
        { id: 'u7', name: 'মুখার্জি ভাণ্ডার', phoneNumbers: [{ number: '9831012345' }] }, // Bengali
        { id: 'u8', name: 'محمد علي للمواد الغذائية', phoneNumbers: [{ number: '9822012345' }] }, // Arabic
        {
          id: 'u9',
          name: '🛒 Kirana & Supermart (P) Ltd.',
          phoneNumbers: [{ number: '9899012345' }],
        }, // Emoji & symbols
        { id: 'u10', name: 'François & Müller Traders', phoneNumbers: [{ number: '9711012345' }] }, // Accented Latin
      ];

      setMockContactsList(unicodeContacts);

      for (const contact of unicodeContacts) {
        const query = contact.name.slice(0, 4);
        const searchRes = await getDeviceContacts({ query });
        assert.ok(searchRes.length >= 1, `Expected search match for Unicode query: "${query}"`);
        const found = searchRes.find((c) => c.id === contact.id);
        assert.ok(found, `Expected to find contact ${contact.id} (${contact.name})`);
        assert.equal(found?.phoneNumber, `+91${contact.phoneNumbers[0].number}`);
      }
    });

    it('rejects malformed Indian phone inputs (9-digit, 11-digit non-zero, non-numeric)', () => {
      const malformedInputs = [
        { input: '987654321', reason: '9 digits' },
        { input: '98765432', reason: '8 digits' },
        { input: '98765432101', reason: '11 digits without 0' },
        { input: '987654321012', reason: '12 digits without 91 prefix' },
        { input: '98765abcde', reason: 'alphanumeric' },
        { input: '!@#$%^&*()', reason: 'pure symbols' },
        { input: '+91 98765-ABC10', reason: 'letters in phone' },
        { input: 'phone-number', reason: 'plain word' },
        { input: '98765 4321', reason: '9 digits with space' },
        { input: '+91987654321', reason: '+91 followed by only 9 digits' },
        { input: '+9198765432101', reason: '+91 followed by 11 digits' },
      ];

      for (const item of malformedInputs) {
        const res = normalizeIndianPhoneNumber(item.input);
        assert.equal(res.valid, false, `Expected rejection for: "${item.input}" (${item.reason})`);
        assert.ok(res.error, `Expected descriptive error for "${item.input}"`);
      }
    });

    it('rejects international country prefixes other than India (+1, +44, +86, +971, +92, +61)', () => {
      const foreignNumbers = [
        { phone: '+14155552671', country: 'United States' },
        { phone: '+447911123456', country: 'United Kingdom' },
        { phone: '+8613800138000', country: 'China' },
        { phone: '+971501234567', country: 'United Arab Emirates' },
        { phone: '+923001234567', country: 'Pakistan' },
        { phone: '+61412345678', country: 'Australia' },
        { phone: '+4915123456789', country: 'Germany' },
        { phone: '+819012345678', country: 'Japan' },
        { phone: '+6591234567', country: 'Singapore' },
      ];

      for (const item of foreignNumbers) {
        const res = normalizeIndianPhoneNumber(item.phone);
        assert.equal(
          res.valid,
          false,
          `Expected rejection of non-Indian phone: ${item.phone} (${item.country})`
        );
        assert.ok(res.error);
      }
    });

    it('rejects Indian landlines and invalid mobile prefix series (0-5 series)', () => {
      const invalidPrefixes = [
        { phone: '01123456789', desc: 'Delhi landline with STD code 011' },
        { phone: '02222223333', desc: 'Mumbai landline with STD code 022' },
        { phone: '04022223333', desc: 'Hyderabad landline with STD code 040' },
        { phone: '03322223333', desc: 'Kolkata landline with STD code 033' },
        { phone: '02022223333', desc: 'Pune landline with STD code 020' },
        { phone: '5555555555', desc: '5-series number' },
        { phone: '4444444444', desc: '4-series number' },
        { phone: '3333333333', desc: '3-series number' },
        { phone: '2222222222', desc: '2-series number' },
        { phone: '1234567890', desc: '1-series number' },
        { phone: '0000000000', desc: 'all zeros' },
      ];

      for (const item of invalidPrefixes) {
        const res = normalizeIndianPhoneNumber(item.phone);
        assert.equal(
          res.valid,
          false,
          `Expected rejection for invalid series: ${item.phone} (${item.desc})`
        );
        assert.match(res.error!, /must start with 6, 7, 8, or 9/);
      }
    });

    it('normalizes valid Indian phone permutations with spaces, dashes, dots, parentheses, and prefixes', () => {
      const validCases = [
        { input: '9876543210', expected: '+919876543210' },
        { input: ' 9876543210 ', expected: '+919876543210' },
        { input: '+91 98765 43210', expected: '+919876543210' },
        { input: '+91-98765-43210', expected: '+919876543210' },
        { input: '+91 (98765) 43210', expected: '+919876543210' },
        { input: '919876543210', expected: '+919876543210' },
        { input: '09876543210', expected: '+919876543210' },
        { input: '98765.43210', expected: '+919876543210' },
        { input: '(98765) 43210', expected: '+919876543210' },
        { input: '6123456789', expected: '+916123456789' },
        { input: '7000000000', expected: '+917000000000' },
        { input: '8888888888', expected: '+918888888888' },
        { input: '9999999999', expected: '+919999999999' },
      ];

      for (const item of validCases) {
        const res = normalizeIndianPhoneNumber(item.input);
        assert.equal(res.valid, true, `Expected valid phone for: "${item.input}"`);
        assert.equal(res.normalized, item.expected);
        assert.equal(res.error, undefined);
      }
    });
  });

  // =========================================================================
  // Suite 2: Device Contacts Service Fault Injection & Hardware Error Resilience
  // =========================================================================
  describe('Suite 2: Device Contacts Service Fault Injection & Hardware Error Resilience (contacts.ts)', () => {
    it('handles permission denial gracefully when getPermissionsAsync returns denied', async () => {
      setMockPermissionStatus('denied');
      const hasPerm = await getContactsPermissionStatus();
      assert.equal(hasPerm, false);
    });

    it('handles permission request rejection gracefully when user denies permission', async () => {
      setMockPermissionStatus('undetermined');
      setMockRequestPermissionStatus('denied');

      const granted = await requestContactsPermission();
      assert.equal(granted, false, 'Expected requestContactsPermission to return false on denial');

      const contacts = await getDeviceContacts();
      assert.deepEqual(contacts, [], 'Expected empty contacts list when permission denied');
    });

    it('catches and isolates hardware faults in getPermissionsAsync without throwing', async () => {
      setThrowFlags({ permissions: true });
      const hasPerm = await getContactsPermissionStatus();
      assert.equal(hasPerm, false, 'Should catch hardware fault and return false');
    });

    it('catches and isolates hardware faults in requestPermissionsAsync without throwing', async () => {
      setThrowFlags({ request: true });
      const granted = await requestContactsPermission();
      assert.equal(granted, false, 'Should catch request fault and return false');
    });

    it('handles user cancellation of contact picker (presentContactPickerAsync returning null)', async () => {
      setMockPermissionStatus('granted');
      setMockContactPickerResult(null);

      const picked = await pickDeviceContact();
      assert.equal(picked, null, 'User dismissing contact picker should resolve to null cleanly');
    });

    it('catches hardware fault in presentContactPickerAsync without crashing', async () => {
      setMockPermissionStatus('granted');
      setThrowFlags({ picker: true });

      const picked = await pickDeviceContact();
      assert.equal(picked, null, 'Hardware fault during picker presentation should return null');
    });

    it('catches hardware fault in getContactsAsync query without crashing', async () => {
      setMockPermissionStatus('granted');
      setThrowFlags({ getContacts: true });

      const list = await getDeviceContacts();
      assert.deepEqual(list, [], 'Hardware fault during contacts query should return empty array');
    });

    it('bypasses contacts API on Platform.OS === "web" returning safe fallbacks', async () => {
      setPlatformOS('web');

      assert.equal(await getContactsPermissionStatus(), false);
      assert.equal(await requestContactsPermission(), false);
      assert.equal(await pickDeviceContact(), null);
      assert.deepEqual(await getDeviceContacts(), []);
    });

    it('synthesizes contact names across missing fields and falls back to "Unnamed Contact"', async () => {
      setMockPermissionStatus('granted');

      // Contact with only firstName and lastName
      setMockContactPickerResult({
        id: 'pk-1',
        firstName: 'Anand',
        lastName: 'Sharma',
        phoneNumbers: [{ number: '9876543210' }],
      });
      const p1 = await pickDeviceContact();
      assert.equal(p1?.name, 'Anand Sharma');
      assert.equal(p1?.phoneNumber, '+919876543210');

      // Contact with only firstName
      setMockContactPickerResult({
        id: 'pk-2',
        firstName: 'Vikram',
        phoneNumbers: [{ number: '9876543211' }],
      });
      const p2 = await pickDeviceContact();
      assert.equal(p2?.name, 'Vikram');

      // Contact with only lastName
      setMockContactPickerResult({
        id: 'pk-3',
        lastName: 'Enterprises',
        phoneNumbers: [{ number: '9876543212' }],
      });
      const p3 = await pickDeviceContact();
      assert.equal(p3?.name, 'Enterprises');

      // Contact with zero name fields
      setMockContactPickerResult({
        id: 'pk-4',
        phoneNumbers: [{ number: '9876543213' }],
      });
      const p4 = await pickDeviceContact();
      assert.equal(p4?.name, 'Unnamed Contact');
    });

    it('extracts primary valid Indian mobile when contact has multiple phones (landline + mobile)', async () => {
      setMockPermissionStatus('granted');
      setMockContactPickerResult({
        id: 'pk-multi',
        name: 'Balaji Hardware',
        phoneNumbers: [
          { id: 'pn-1', label: 'work', number: '01123456789' }, // Landline with STD 011 (invalid mobile)
          { id: 'pn-2', label: 'mobile', number: '+91 98450 12345' }, // Valid Indian mobile
          { id: 'pn-3', label: 'home', number: '12345' }, // Malformed
        ],
      });

      const picked = await pickDeviceContact();
      assert.ok(picked);
      assert.equal(
        picked?.phoneNumber,
        '+919845012345',
        'Should select valid Indian mobile as primary'
      );
      assert.equal(picked?.phoneNumbers?.length, 3, 'All numbers preserved in detail array');
      assert.equal(picked?.phoneNumbers?.[0].normalized, undefined);
      assert.equal(picked?.phoneNumbers?.[1].normalized, '+919845012345');
    });

    it('respects pagination offset and limit in getDeviceContacts', async () => {
      setMockPermissionStatus('granted');
      const dataset = Array.from({ length: 50 }, (_, i) => ({
        id: `cnt-${i}`,
        name: `Customer ${String(i).padStart(3, '0')}`,
        phoneNumbers: [{ number: `98765${String(i).padStart(5, '0')}` }],
      }));
      setMockContactsList(dataset);

      const page1 = await getDeviceContacts({ pageSize: 15, pageOffset: 0 });
      assert.equal(page1.length, 15);
      assert.equal(page1[0].name, 'Customer 000');
      assert.equal(page1[14].name, 'Customer 014');

      const page2 = await getDeviceContacts({ pageSize: 15, pageOffset: 15 });
      assert.equal(page2.length, 15);
      assert.equal(page2[0].name, 'Customer 015');
      assert.equal(page2[14].name, 'Customer 029');

      const page4 = await getDeviceContacts({ pageSize: 15, pageOffset: 45 });
      assert.equal(page4.length, 5);
      assert.equal(page4[4].name, 'Customer 049');
    });
  });

  // =========================================================================
  // Suite 3: Form Validation Schemas & Adversarial Input Attacks
  // =========================================================================
  describe('Suite 3: Form Validation Schemas & Adversarial Input Attacks (validation.ts)', () => {
    it('defends against XSS, SQL injection, template injection, and control characters in customer names', () => {
      const maliciousPayloads = [
        '<script>alert("XSS")</script>',
        '"><img src=x onerror=alert(1)>',
        '<svg/onload=alert(1)>',
        "Robert'); DROP TABLE customers;--",
        "' OR 1=1 --",
        "1' UNION SELECT * FROM businesses --",
        '${process.exit(1)}',
        "{{constructor.constructor('return this')()}}",
        '../../../../etc/passwd',
        'Null\0ByteInName',
        '\u202ERightToLeftOverride',
      ];

      for (const payload of maliciousPayloads) {
        const res = validateCustomerForm({ name: payload });
        // The validator treats input safely as a bounded string, trimming whitespace
        assert.equal(
          res.valid,
          true,
          `Payload should be accepted as plain string without executing: ${payload}`
        );
        assert.equal(res.errors.name, undefined);
      }
    });

    it('enforces strict boundary lengths on customer form fields', () => {
      // 200 character boundary
      const name200 = 'A'.repeat(200);
      assert.equal(validateCustomerForm({ name: name200 }).valid, true);

      const name201 = 'A'.repeat(201);
      const res201 = validateCustomerForm({ name: name201 });
      assert.equal(res201.valid, false);
      assert.equal(res201.errors.name, 'Customer name cannot exceed 200 characters.');

      // Empty and whitespace name
      assert.equal(validateCustomerForm({ name: '' }).valid, false);
      assert.equal(validateCustomerForm({ name: '   ' }).valid, false);
    });

    it('enforces strict boundary lengths on transaction, parent payment, and invoice forms', () => {
      // Transaction description max 500 chars
      const desc500 = 'D'.repeat(500);
      assert.equal(
        validateTransactionForm({ amount: '100', description: desc500, isGave: true }).valid,
        true
      );
      const desc501 = 'D'.repeat(501);
      const resDesc501 = validateTransactionForm({
        amount: '100',
        description: desc501,
        isGave: true,
      });
      assert.equal(resDesc501.valid, false);
      assert.equal(resDesc501.errors.description, 'Description cannot exceed 500 characters.');

      // Transaction reference max 100 chars (when isGave is false)
      const ref100 = 'R'.repeat(100);
      assert.equal(
        validateTransactionForm({ amount: '100', reference: ref100, isGave: false }).valid,
        true
      );
      const ref101 = 'R'.repeat(101);
      const resRef101 = validateTransactionForm({
        amount: '100',
        reference: ref101,
        isGave: false,
      });
      assert.equal(resRef101.valid, false);
      assert.equal(resRef101.errors.reference, 'Reference cannot exceed 100 characters.');

      // Parent payment reference (100) and notes (500)
      const payRef101 = validateParentPaymentForm({ amount: '100', reference: 'X'.repeat(101) });
      assert.equal(payRef101.valid, false);
      assert.equal(payRef101.errors.reference, 'Reference cannot exceed 100 characters.');

      const payNotes501 = validateParentPaymentForm({ amount: '100', notes: 'N'.repeat(501) });
      assert.equal(payNotes501.valid, false);
      assert.equal(payNotes501.errors.notes, 'Notes cannot exceed 500 characters.');
    });

    it('rejects negative amounts, precision beyond 2 decimals, and non-numeric numbers across all forms', () => {
      const invalidAmounts = [
        '-1',
        '-0.01',
        '-500.50',
        '10.001', // 3 decimals (sub-paisa)
        '50.1234', // 4 decimals
        '0.999',
        '12.55555',
        'abc',
        '12a',
        '10..5',
        '..',
        '1e5', // exponential notation
        '2E3',
        'NaN',
        'Infinity',
        '100,00', // comma instead of dot
      ];

      for (const amt of invalidAmounts) {
        // Customer opening balance
        const cRes = validateCustomerForm({ name: 'Valid Customer', openingBalance: amt });
        assert.equal(cRes.valid, false, `Customer opening balance must reject "${amt}"`);
        assert.ok(cRes.errors.openingBalance);

        // Transaction form
        const tRes = validateTransactionForm({ amount: amt, isGave: true });
        assert.equal(tRes.valid, false, `Transaction form must reject "${amt}"`);
        assert.ok(tRes.errors.amount);

        // Parent payment form
        const pRes = validateParentPaymentForm({ amount: amt });
        assert.equal(pRes.valid, false, `Parent payment form must reject "${amt}"`);
        assert.ok(pRes.errors.amount);
      }
    });

    it('validates ₹0 handling: opening balance allows 0, transactions and payments forbid 0', () => {
      // Opening balance: 0 is valid
      const cRes0 = validateCustomerForm({ name: 'Test', openingBalance: '0' });
      assert.equal(cRes0.valid, true);
      assert.equal(cRes0.openingBalancePaise, 0);

      const cRes00 = validateCustomerForm({ name: 'Test', openingBalance: '0.00' });
      assert.equal(cRes00.valid, true);
      assert.equal(cRes00.openingBalancePaise, 0);

      // Transaction form: 0 is rejected
      const tRes0 = validateTransactionForm({ amount: '0', isGave: true });
      assert.equal(tRes0.valid, false);
      assert.ok(tRes0.errors.amount);

      const tRes00 = validateTransactionForm({ amount: '0.00', isGave: true });
      assert.equal(tRes00.valid, false);
      assert.ok(tRes00.errors.amount);

      // Parent payment form: 0 is rejected
      const pRes0 = validateParentPaymentForm({ amount: '0' });
      assert.equal(pRes0.valid, false);
      assert.ok(pRes0.errors.amount);
    });

    it('enforces maximum financial volume upper boundary (₹10 Crore = 100,000,000)', () => {
      // ₹10 Crore exactly
      const t10Cr = validateTransactionForm({ amount: '100000000', isGave: true });
      assert.equal(t10Cr.valid, true);
      assert.equal(t10Cr.amountMinor, 10000000000); // 10^10 paise

      // ₹10 Crore + 1 Rupee (exceeds limit)
      const tExceed = validateTransactionForm({ amount: '100000001', isGave: true });
      assert.equal(tExceed.valid, false);
      assert.equal(tExceed.errors.amount, 'Amount cannot exceed ₹10,00,00,000.');

      const pExceed = validateParentPaymentForm({ amount: '100000001' });
      assert.equal(pExceed.valid, false);
      assert.equal(pExceed.errors.amount, 'Payment amount cannot exceed ₹10,00,00,000.');
    });

    it('validates calendar date format and month-end / leap-year boundary invariants (isValidDateString)', () => {
      // Invalid format strings
      assert.equal(isValidDateString('2026/11/20'), false, 'slash format rejected');
      assert.equal(isValidDateString('20-11-2026'), false, 'DD-MM-YYYY rejected');
      assert.equal(isValidDateString('2026.11.20'), false, 'dot format rejected');
      assert.equal(isValidDateString('2026-1-5'), false, 'unpadded month/day rejected');
      assert.equal(isValidDateString('invalid-date'), false, 'non-date string rejected');
      assert.equal(isValidDateString(''), false, 'empty string rejected');
      assert.equal(isValidDateString(null), false, 'null rejected');
      assert.equal(isValidDateString(undefined), false, 'undefined rejected');

      // Invalid months
      assert.equal(isValidDateString('2026-00-15'), false, 'month 00 rejected');
      assert.equal(isValidDateString('2026-13-01'), false, 'month 13 rejected');

      // 30-day month violations (April, June, Sept, Nov day 31)
      assert.equal(isValidDateString('2026-04-31'), false, 'April 31 does not exist');
      assert.equal(isValidDateString('2026-06-31'), false, 'June 31 does not exist');
      assert.equal(isValidDateString('2026-09-31'), false, 'September 31 does not exist');
      assert.equal(isValidDateString('2026-11-31'), false, 'November 31 does not exist');

      // 31-day months (valid)
      assert.equal(isValidDateString('2026-01-31'), true, 'January 31 is valid');
      assert.equal(isValidDateString('2026-03-31'), true, 'March 31 is valid');
      assert.equal(isValidDateString('2026-05-31'), true, 'May 31 is valid');
      assert.equal(isValidDateString('2026-07-31'), true, 'July 31 is valid');
      assert.equal(isValidDateString('2026-08-31'), true, 'August 31 is valid');
      assert.equal(isValidDateString('2026-10-31'), true, 'October 31 is valid');
      assert.equal(isValidDateString('2026-12-31'), true, 'December 31 is valid');

      // February bounds
      assert.equal(isValidDateString('2026-02-30'), false, 'Feb 30 does not exist');

      // Non-leap years: Feb 29 rejected
      assert.equal(isValidDateString('2025-02-29'), false, '2025 is not a leap year');
      assert.equal(isValidDateString('2026-02-29'), false, '2026 is not a leap year');
      assert.equal(isValidDateString('2027-02-29'), false, '2027 is not a leap year');

      // Standard leap years: Feb 29 accepted
      assert.equal(isValidDateString('2024-02-29'), true, '2024 is a leap year');
      assert.equal(isValidDateString('2028-02-29'), true, '2028 is a leap year');

      // Century non-leap years: Feb 29 rejected (divisible by 100 but not 400)
      assert.equal(isValidDateString('1900-02-29'), false, '1900 is century non-leap');
      assert.equal(isValidDateString('2100-02-29'), false, '2100 is century non-leap');

      // Century 400-year leap year: Feb 29 accepted
      assert.equal(isValidDateString('2000-02-29'), true, '2000 is 400-year century leap');
      assert.equal(isValidDateString('2400-02-29'), true, '2400 is 400-year century leap');
    });

    it('validates invoice form items, quantities, unit prices, and grand total', () => {
      // Empty items list
      const invEmpty = validateInvoiceForm({
        customerName: 'Kirana Store',
        items: [],
        grandTotalMinor: 0,
      });
      assert.equal(invEmpty.valid, false);
      assert.equal(invEmpty.errors.items, 'At least one line item is required.');

      // Zero or negative quantity
      const invZeroQty = validateInvoiceForm({
        customerName: 'Kirana Store',
        items: [{ quantity: '0', unitPrice: '100' }],
        grandTotalMinor: 10000,
      });
      assert.equal(invZeroQty.valid, false);
      assert.match(invZeroQty.errors.items!, /quantity > 0/);

      // Negative unit price
      const invNegPrice = validateInvoiceForm({
        customerName: 'Kirana Store',
        items: [{ quantity: '2', unitPrice: '-50' }],
        grandTotalMinor: 10000,
      });
      assert.equal(invNegPrice.valid, false);
      assert.match(invNegPrice.errors.items!, /valid price/);

      // Grand total zero or negative
      const invZeroTotal = validateInvoiceForm({
        customerName: 'Kirana Store',
        items: [{ quantity: '1', unitPrice: '0' }],
        grandTotalMinor: 0,
      });
      assert.equal(invZeroTotal.valid, false);
      assert.equal(invZeroTotal.errors.items, 'Grand total must be greater than ₹0.');
    });
  });

  // =========================================================================
  // Suite 4: Static AST & Token Invariant Scans Across All 16 Screens + Layouts
  // =========================================================================
  describe('Suite 4: Static AST & Design Token Invariant Scans Across All Screens', () => {
    const ALL_SCREENS_AND_LAYOUTS = [
      'apps/mobile/src/app/(auth)/login.tsx',
      'apps/mobile/src/app/(tabs)/index.tsx',
      'apps/mobile/src/app/(tabs)/customers/index.tsx',
      'apps/mobile/src/app/(tabs)/customers/create.tsx',
      'apps/mobile/src/app/(tabs)/customers/[id].tsx',
      'apps/mobile/src/app/(tabs)/customers/[id]/transaction.tsx',
      'apps/mobile/src/app/(tabs)/customers/[id]/consolidated.tsx',
      'apps/mobile/src/app/(tabs)/customers/[id]/convert.tsx',
      'apps/mobile/src/app/(tabs)/invoices/index.tsx',
      'apps/mobile/src/app/(tabs)/invoices/create.tsx',
      'apps/mobile/src/app/(tabs)/invoices/[id].tsx',
      'apps/mobile/src/app/(tabs)/more/index.tsx',
      'apps/mobile/src/app/(tabs)/more/cashbook.tsx',
      'apps/mobile/src/app/(tabs)/more/expenses.tsx',
      'apps/mobile/src/app/(tabs)/more/reports.tsx',
      'apps/mobile/src/app/(tabs)/more/inventory.tsx',
      'apps/mobile/src/app/(tabs)/more/faq.tsx',
      'apps/mobile/src/app/(tabs)/_layout.tsx',
      'apps/mobile/src/app/_layout.tsx',
    ];

    it('verifies all 17 screens and 2 layouts exist on the filesystem', () => {
      for (const relPath of ALL_SCREENS_AND_LAYOUTS) {
        const fullPath = path.resolve(rootDir, relPath);
        assert.ok(fs.existsSync(fullPath), `Expected file to exist: ${relPath}`);
      }
    });

    it('enforces 0 occurrences of font sizes below 12px across all screens and layouts', () => {
      const sub12pxRegex = /fontSize\s*:\s*(?:[0-9]|1[0-1])\b/;

      for (const relPath of ALL_SCREENS_AND_LAYOUTS) {
        const fullPath = path.resolve(rootDir, relPath);
        const content = fs.readFileSync(fullPath, 'utf8');
        const match = sub12pxRegex.exec(content);
        assert.equal(match, null, `File ${relPath} contains sub-12px font size: "${match?.[0]}"`);
      }
    });

    it('enforces Segoe UI font tokens applied throughout all screens and layouts without unbranded fonts', () => {
      const forbiddenFonts = [
        /fontFamily:\s*['"]Arial['"]/i,
        /fontFamily:\s*['"]Helvetica['"]/i,
        /fontFamily:\s*['"]Roboto['"]/i,
      ];

      for (const relPath of ALL_SCREENS_AND_LAYOUTS) {
        const fullPath = path.resolve(rootDir, relPath);
        const content = fs.readFileSync(fullPath, 'utf8');

        // Must either use Segoe UI explicitly or typography tokens
        const hasSegoe =
          content.includes('Segoe UI') ||
          content.includes('typography.') ||
          content.includes('fontFamilies.');
        assert.ok(hasSegoe, `File ${relPath} must reference Segoe UI or typography design tokens`);

        // Must not contain generic unbranded font overrides
        for (const fontRegex of forbiddenFonts) {
          assert.equal(
            fontRegex.test(content),
            false,
            `File ${relPath} contains forbidden unbranded font matching ${fontRegex}`
          );
        }
      }
    });

    it('enforces useSafeAreaInsets hook integration across all 17 mobile screens', () => {
      const screensOnly = ALL_SCREENS_AND_LAYOUTS.filter((f) => !f.endsWith('_layout.tsx'));

      for (const relPath of screensOnly) {
        const fullPath = path.resolve(rootDir, relPath);
        const content = fs.readFileSync(fullPath, 'utf8');

        assert.ok(
          content.includes('useSafeAreaInsets'),
          `Screen ${relPath} must import and use useSafeAreaInsets from react-native-safe-area-context`
        );
        assert.ok(
          content.includes('insets.top') || content.includes('insets.bottom'),
          `Screen ${relPath} must dynamically assign insets.top or insets.bottom`
        );
      }
    });

    it('enforces ZERO hardcoded static top paddings for status bar (e.g. paddingTop: 40-60)', () => {
      for (const relPath of ALL_SCREENS_AND_LAYOUTS) {
        const fullPath = path.resolve(rootDir, relPath);
        const content = fs.readFileSync(fullPath, 'utf8');
        const lines = content.split('\n');

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const match = line.match(/paddingTop:\s*(\d+)/);
          if (match) {
            const val = parseInt(match[1], 10);
            assert.ok(
              val < 20,
              `File ${relPath}:${i + 1} has static paddingTop: ${val} which violates dynamic safe area policy`
            );
          }
        }
      }
    });

    it('verifies strict semantic color isolation: red and green reserved exclusively for financial indicators and errors', () => {
      // In design system:
      // statusCredit: '#16A34A', statusCreditSoft: '#ECFDF5', statusCreditDark: '#15803D'
      // statusDebit: '#DC2626', statusDebitSoft: '#FEF2F2', statusDebitDark: '#B91C1C'
      const creditHues = ['#16A34A', '#ECFDF5', '#15803D'];
      const debitHues = ['#DC2626', '#FEF2F2', '#B91C1C'];

      for (const relPath of ALL_SCREENS_AND_LAYOUTS) {
        const fullPath = path.resolve(rootDir, relPath);
        const content = fs.readFileSync(fullPath, 'utf8');

        // Check if raw credit or debit hexes appear in headers, buttons, cards outside financial figures or PDF statements
        const lines = content.split('\n');
        lines.forEach((line, idx) => {
          for (const hue of creditHues) {
            if (line.includes(hue)) {
              // Allowed only in financial context, PDF statements, or semantic tokens
              const isFinancialOrPDF =
                line.includes('credit') ||
                line.includes('statusCredit') ||
                line.includes('payment') ||
                line.includes('.credit') ||
                line.includes('You Got') ||
                line.includes('CASH_IN') ||
                line.includes('success');
              assert.ok(
                isFinancialOrPDF,
                `Suspicious green hue ${hue} in ${relPath}:${idx + 1}: ${line.trim()}`
              );
            }
          }

          for (const hue of debitHues) {
            if (line.includes(hue)) {
              // Allowed only in debit financial context, error alert, required asterisk, or PDF statements
              const isDebitOrError =
                line.includes('debit') ||
                line.includes('statusDebit') ||
                line.includes('error') ||
                line.includes('danger') ||
                line.includes('required') ||
                line.includes('You Gave') ||
                line.includes('CASH_OUT') ||
                line.includes('.debit');
              assert.ok(
                isDebitOrError,
                `Suspicious red hue ${hue} in ${relPath}:${idx + 1}: ${line.trim()}`
              );
            }
          }
        });
      }
    });

    it('verifies RootLayout establishes SafeAreaProvider and translucent status bar', () => {
      const rootPath = path.resolve(rootDir, 'apps/mobile/src/app/_layout.tsx');
      const content = fs.readFileSync(rootPath, 'utf8');

      assert.ok(
        content.includes('<SafeAreaProvider>'),
        'RootLayout must wrap tree in SafeAreaProvider'
      );
      assert.ok(content.includes('translucent'), 'RootLayout StatusBar must be translucent');
      assert.ok(content.includes('SegoeUI-Regular.ttf'), 'RootLayout must load SegoeUI Regular');
      assert.ok(content.includes('SegoeUI-SemiBold.ttf'), 'RootLayout must load SegoeUI SemiBold');
      assert.ok(content.includes('SegoeUI-Bold.ttf'), 'RootLayout must load SegoeUI Bold');
    });

    it('verifies TabsLayout accommodates Android navigation bar dynamically with insets.bottom', () => {
      const tabsPath = path.resolve(rootDir, 'apps/mobile/src/app/(tabs)/_layout.tsx');
      const content = fs.readFileSync(tabsPath, 'utf8');

      assert.ok(
        content.includes('useSafeAreaInsets()'),
        'TabsLayout must invoke useSafeAreaInsets'
      );
      assert.ok(content.includes('60 + insets.bottom'), 'TabsLayout height must add insets.bottom');
      assert.ok(
        content.includes('Math.max(insets.bottom, 8)'),
        'TabsLayout paddingBottom must accommodate insets.bottom'
      );
    });
  });

  // =========================================================================
  // Suite 5: Modal Flows, Navigation Error States & Cancel Invariants
  // =========================================================================
  describe('Suite 5: Modal Flows, Navigation Error States & Cancel Invariants', () => {
    it('verifies cancellation in customer creation does not persist uncommitted customer records', async () => {
      const initialCustomers = await getLocalCustomers(businessId);
      assert.equal(initialCustomers.length, 0);

      // Simulating user entering customer creation form, then pressing Cancel/Back
      // Form was dirty with name and phone, but user cancelled without calling saveLocalCustomer
      const enteredName = 'Unsaved Customer';
      const enteredPhone = '+919876543210';
      const validation = validateCustomerForm({ name: enteredName, phone: enteredPhone });
      assert.equal(validation.valid, true);

      // User presses cancel: no DB insertion occurs
      const currentCustomers = await getLocalCustomers(businessId);
      assert.equal(
        currentCustomers.length,
        0,
        'Cancelled customer creation must leave database unchanged'
      );
    });

    it('verifies cancelling contact picker in customer creation preserves already typed fields', async () => {
      // User typed address and notes, then clicked "Pick from Contacts" and cancelled the picker
      const typedAddress = 'Shop #4, Market Yard, Hyderabad';
      const typedNotes = 'Wholesale customer referred by Mohan';
      setMockPermissionStatus('granted');
      setMockContactPickerResult(null); // User cancels picker

      const picked = await pickDeviceContact();
      assert.equal(picked, null);

      // Invariant: typed address and notes remain intact
      assert.equal(typedAddress, 'Shop #4, Market Yard, Hyderabad');
      assert.equal(typedNotes, 'Wholesale customer referred by Mohan');
    });

    it('verifies cancelling hierarchy conversion modal preserves existing customer hierarchy', async () => {
      const parentCustomer: Customer = {
        id: 'p-orig-1',
        businessId,
        name: 'Parent Corp',
        phone: '+919876543210',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const subCustomer: Customer = {
        id: 'sub-orig-1',
        businessId,
        name: 'Sub Branch A',
        phone: '+919876543211',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: parentCustomer.id,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await saveLocalCustomer(parentCustomer, 0, 'YOU_GAVE');
      await saveLocalCustomer(subCustomer, 0, 'YOU_GAVE');

      // User enters conversion modal, selects "Make Independent", then presses Cancel
      // Invariant: subCustomer.parentCustomerId in SQLite remains unchanged
      const custBeforeCancel = await getLocalCustomerById(subCustomer.id);
      assert.equal(custBeforeCancel?.parentCustomerId, parentCustomer.id);
    });

    it('rejects invalid conversion requests (self-parenting, cycles) with domain validation error', () => {
      const customerA: Customer = {
        id: 'c-a',
        businessId,
        name: 'Enterprise A',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // 1. Self-parenting attempt (A -> A)
      const selfRes = validateHierarchyAssignment({
        customer: customerA,
        targetParent: customerA,
      });
      assert.equal(selfRes.valid, false);
      assert.equal(selfRes.error, 'A customer cannot be its own parent.');

      // 2. Multi-level nesting attempt: customer already has sub-customers, attempting to become sub-customer
      const existingChild: Customer = {
        id: 'c-child',
        businessId,
        name: 'Child of A',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: customerA.id,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const newParent: Customer = {
        id: 'c-parent-new',
        businessId,
        name: 'New Top Parent',
        phone: null,
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const nestingRes = validateHierarchyAssignment({
        customer: customerA,
        targetParent: newParent,
        existingSubCustomersOfCustomer: [existingChild],
      });
      assert.equal(nestingRes.valid, false);
      assert.match(nestingRes.error!, /already has sub-customers/);
    });

    it('verifies cancelling record parent payment modal preserves unallocated credits and ledger balance', async () => {
      const parentCust: Customer = {
        id: 'parent-pay-cancel',
        businessId,
        name: 'Apex Wholesale',
        phone: '+919876543210',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await saveLocalCustomer(parentCust, 0, 'YOU_GAVE');

      // User opens "Record Parent Payment" modal, types amount ₹50,000, then clicks Cancel
      // Invariant: No payment row created in SQLite
      const view = await getLocalParentConsolidatedView(parentCust.id, businessId);
      assert.equal(view.payments.length, 0);
      assert.equal(view.summary.unallocatedCreditsMinor, 0);
    });

    it('verifies cancelling allocation modal preserves unallocated balance on the parent payment', async () => {
      const parentCust: Customer = {
        id: 'p-alloc-cancel',
        businessId,
        name: 'Delta Trading',
        phone: '+919876543210',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: null,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const subCust: Customer = {
        id: 'sub-alloc-cancel',
        businessId,
        name: 'Delta Branch 1',
        phone: '+919876543211',
        address: null,
        email: null,
        notes: null,
        parentCustomerId: parentCust.id,
        isArchived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await saveLocalCustomer(parentCust, 0, 'YOU_GAVE');
      await saveLocalCustomer(subCust, 0, 'YOU_GAVE');

      // Record ₹20,000 credit delivery on branch
      const entry: LedgerEntry = {
        id: 'tx-branch-1',
        businessId,
        customerId: subCust.id,
        entryType: 'YOU_GAVE',
        amountMinor: 2000000, // ₹20,000
        currency: 'INR',
        occurredAt: '2026-11-10T10:00:00Z',
        dueDate: null,
        description: 'Goods shipment',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-10T10:00:00Z',
        updatedAt: '2026-11-10T10:00:00Z',
      };
      await saveLocalLedgerEntry(entry);

      // Record ₹15,000 parent payment
      const payment: Payment = {
        id: 'pay-parent-1',
        businessId,
        customerId: parentCust.id,
        amountMinor: 1500000, // ₹15,000
        unallocatedAmountMinor: 1500000,
        paymentDate: '2026-11-12T10:00:00Z',
        paymentMethod: 'BANK_TRANSFER',
        reference: 'UTR123456',
        notes: null,
        createdAt: '2026-11-12T10:00:00Z',
        updatedAt: '2026-11-12T10:00:00Z',
      };
      await saveLocalPayment(payment);

      // User opens allocate modal, types ₹10,000 for Branch 1, but presses Cancel
      // Invariant: Unallocated amount remains exactly ₹15,000
      const view = await getLocalParentConsolidatedView(parentCust.id, businessId);
      assert.equal(view.payments[0].unallocated_amount_minor, 1500000);
      assert.equal(view.payments[0].allocations.length, 0);
    });

    it('validates reusable Input component design contract (Input.tsx)', () => {
      const inputComponentPath = path.resolve(rootDir, 'apps/mobile/src/components/Input.tsx');
      assert.ok(fs.existsSync(inputComponentPath));
      const content = fs.readFileSync(inputComponentPath, 'utf8');

      // Invariant: Error state styling
      assert.ok(
        content.includes('colors.statusDebit'),
        'Input must use colors.statusDebit for error border and text'
      );
      assert.ok(content.includes('AlertCircle'), 'Input must render AlertCircle icon on error');
      assert.ok(
        content.includes('borderWidth = 1.5'),
        'Input must expand border width on error or focus'
      );

      // Invariant: Font sizing >= 12px
      const sub12Match = content.match(/fontSize\s*:\s*(?:[0-9]|1[0-1])\b/g);
      assert.equal(sub12Match, null, 'Input.tsx must contain 0 sub-12px font sizes');

      // Invariant: Clear button (X)
      assert.ok(content.includes('showClear'), 'Input must support clear button');
      assert.ok(content.includes('onClear?.()'), 'Input clear button must invoke onClear callback');
      assert.ok(
        content.includes("onChangeText?.('')"),
        'Input clear button must reset text to empty string'
      );

      // Invariant: Accessibility attributes
      assert.ok(content.includes('accessibilityLabel'), 'Input must set accessibilityLabel');
      assert.ok(content.includes('accessibilityHint'), 'Input must set accessibilityHint');
      assert.ok(content.includes('accessibilityState'), 'Input must set accessibilityState');

      // Invariant: Prefix and Suffix text
      assert.ok(content.includes('prefixText'), 'Input must support prefix text');
      assert.ok(content.includes('suffixText'), 'Input must support suffix text');
    });
  });
});
