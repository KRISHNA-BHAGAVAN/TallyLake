import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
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
import {
  CreateCustomerSchema,
  CreateLedgerEntrySchema,
  CreatePaymentSchema,
} from '../../packages/contracts/src/index';

describe('Adversarial Challenge M4: Contacts Service & Phone Normalization Matrix', () => {
  beforeEach(() => {
    resetPlatform();
    resetMockContactsState();
  });

  // =========================================================================
  // 1. Phone Normalization: Standard 10-Digit Indian Numbers (6, 7, 8, 9 Series)
  // =========================================================================
  describe('1. Phone Normalization — Standard 10-Digit Series (6, 7, 8, 9)', () => {
    const validPrefixes = ['6', '7', '8', '9'];

    it('normalizes valid 10-digit mobile numbers starting with 6, 7, 8, and 9', () => {
      for (const prefix of validPrefixes) {
        const raw = `${prefix}123456789`;
        const res = normalizeIndianPhoneNumber(raw);
        assert.equal(res.valid, true, `Expected ${raw} to be valid`);
        assert.equal(res.normalized, `+91${raw}`);
        assert.equal(res.error, undefined);
      }
    });

    it('normalizes representative Indian telecom circle allocations across series', () => {
      const circleSamples = [
        { circle: 'Delhi (Airtel)', number: '9810012345' },
        { circle: 'Mumbai (Jio)', number: '8928012345' },
        { circle: 'Kolkata (Vi)', number: '9830012345' },
        { circle: 'AP / Telangana (BSNL)', number: '9440012345' },
        { circle: 'Karnataka (Airtel)', number: '9845012345' },
        { circle: 'Tamil Nadu (Jio)', number: '7904012345' },
        { circle: 'Maharashtra (Vi)', number: '9822012345' },
        { circle: 'Gujarat (Jio)', number: '6351012345' },
        { circle: 'Rajasthan (Airtel)', number: '7023012345' },
        { circle: 'Punjab (Jio)', number: '8427012345' },
        { circle: 'Kerala (BSNL)', number: '9447012345' },
        { circle: 'Bihar (Airtel)', number: '6200012345' },
      ];

      for (const sample of circleSamples) {
        const res = normalizeIndianPhoneNumber(sample.number);
        assert.equal(res.valid, true, `Failed for ${sample.circle}: ${sample.number}`);
        assert.equal(res.normalized, `+91${sample.number}`);
      }
    });

    it('fuzz tests 500 pseudo-random valid 10-digit numbers', () => {
      for (let i = 0; i < 500; i++) {
        const firstDigit = validPrefixes[i % validPrefixes.length];
        const remaining = Math.floor(Math.random() * 1000000000)
          .toString()
          .padStart(9, '0');
        const num = `${firstDigit}${remaining}`;
        const res = normalizeIndianPhoneNumber(num);
        assert.equal(res.valid, true);
        assert.equal(res.normalized, `+91${num}`);
      }
    });
  });

  // =========================================================================
  // 2. Phone Normalization: Leading Zero (STD Prefix) Formats
  // =========================================================================
  describe('2. Phone Normalization — Leading Zero (0-prefix) Formats', () => {
    it('normalizes 11-digit numbers with leading single zero (06, 07, 08, 09)', () => {
      const samples = ['09876543210', '08987654321', '07876543210', '06876543210'];
      for (const s of samples) {
        const res = normalizeIndianPhoneNumber(s);
        assert.equal(res.valid, true, `Failed for leading zero: ${s}`);
        assert.equal(res.normalized, `+91${s.slice(1)}`);
      }
    });

    it('rejects multiple leading zeros (e.g. 009876543210)', () => {
      const res = normalizeIndianPhoneNumber('009876543210');
      assert.equal(res.valid, false);
      assert.match(res.error!, /Invalid phone length/);
    });

    it('rejects leading zero followed by invalid series (00, 01, 02, 03, 04, 05)', () => {
      const invalidZeroSamples = ['01234567890', '02345678901', '05432109876'];
      for (const s of invalidZeroSamples) {
        const res = normalizeIndianPhoneNumber(s);
        assert.equal(res.valid, false, `Expected ${s} to be rejected`);
        assert.match(res.error!, /must start with 6, 7, 8, or 9/);
      }
    });
  });

  // =========================================================================
  // 3. Phone Normalization: Country Code +91 / 91 with Delimiters
  // =========================================================================
  describe('3. Phone Normalization — +91 and 91 Prefixes with Formatting Delimiters', () => {
    it('normalizes +91 with spaces, brackets, hyphens, and dots', () => {
      const cases = [
        { raw: '+91 98765 43210', expected: '+919876543210' },
        { raw: '+91 (98765) 43210', expected: '+919876543210' },
        { raw: '+91-98765-43210', expected: '+919876543210' },
        { raw: '+91.98765.43210', expected: '+919876543210' },
        { raw: '+91 (987) 654-3210', expected: '+919876543210' },
        { raw: '+919876543210', expected: '+919876543210' },
      ];

      for (const { raw, expected } of cases) {
        const res = normalizeIndianPhoneNumber(raw);
        assert.equal(res.valid, true, `Failed on: ${raw}`);
        assert.equal(res.normalized, expected);
      }
    });

    it('normalizes 12-digit number starting with 91 and delimiters', () => {
      const cases = [
        { raw: '919876543210', expected: '+919876543210' },
        { raw: '91-98765-43210', expected: '+919876543210' },
        { raw: '91 (98765) 43210', expected: '+919876543210' },
        { raw: '(91) 9876543210', expected: '+919876543210' },
        { raw: '91.98765.43210', expected: '+919876543210' },
      ];

      for (const { raw, expected } of cases) {
        const res = normalizeIndianPhoneNumber(raw);
        assert.equal(res.valid, true, `Failed on: ${raw}`);
        assert.equal(res.normalized, expected);
      }
    });

    it('normalizes 10-digit number formatted with parenthesized STD or group brackets', () => {
      const cases = [
        { raw: '(98765)-43210', expected: '+919876543210' },
        { raw: '(9876) 543210', expected: '+919876543210' },
        { raw: '987-654-3210', expected: '+919876543210' },
        { raw: '9876.543.210', expected: '+919876543210' },
      ];

      for (const { raw, expected } of cases) {
        const res = normalizeIndianPhoneNumber(raw);
        assert.equal(res.valid, true, `Failed on: ${raw}`);
        assert.equal(res.normalized, expected);
      }
    });
  });

  // =========================================================================
  // 4. Phone Normalization: Rejection of Invalid Series, Lengths, Non-Numerics
  // =========================================================================
  describe('4. Phone Normalization — Rejection Matrix', () => {
    it('rejects numbers starting with invalid digits (0-5) in 10-digit format', () => {
      const invalidStarters = ['0', '1', '2', '3', '4', '5'];
      for (const s of invalidStarters) {
        const raw = `${s}876543210`;
        const res = normalizeIndianPhoneNumber(raw);
        assert.equal(res.valid, false, `Expected ${raw} to fail`);
        assert.match(res.error!, /must start with 6, 7, 8, or 9/);
      }
    });

    it('rejects numbers shorter than 10 digits', () => {
      const shortNumbers = ['', '1', '98', '9876', '987654321', '98765432'];
      for (const raw of shortNumbers) {
        const res = normalizeIndianPhoneNumber(raw);
        assert.equal(res.valid, false, `Expected ${raw} to be rejected`);
      }
    });

    it('rejects numbers longer than allowed lengths', () => {
      const longNumbers = [
        '98765432101', // 11 digits without 0 prefix
        '9198765432109', // 13 digits
        '+9198765432109', // 13 digits with +91
        '9876543210123456789', // 19 digits
      ];
      for (const raw of longNumbers) {
        const res = normalizeIndianPhoneNumber(raw);
        assert.equal(res.valid, false, `Expected ${raw} to be rejected`);
        assert.ok(res.error);
      }
    });

    it('rejects non-numeric characters inside phone numbers', () => {
      const nonNumerics = [
        '98765ABC10',
        '98765#4321',
        '98765@4321',
        '+91-98765-XYZ1',
        '98765 4321a',
        '987654321$',
        '+91+9876543210',
        '++919876543210',
      ];
      for (const raw of nonNumerics) {
        const res = normalizeIndianPhoneNumber(raw);
        assert.equal(res.valid, false, `Expected ${raw} to be rejected`);
        assert.match(res.error!, /invalid non-numeric characters/);
      }
    });

    it('rejects null, undefined, whitespace, and non-string inputs safely', () => {
      assert.equal(normalizeIndianPhoneNumber(null as any).valid, false);
      assert.equal(normalizeIndianPhoneNumber(undefined as any).valid, false);
      assert.equal(normalizeIndianPhoneNumber(1234567890 as any).valid, false);
      assert.equal(normalizeIndianPhoneNumber({} as any).valid, false);
      assert.equal(normalizeIndianPhoneNumber('   ').valid, false);
    });
  });

  // =========================================================================
  // 5. Contacts Service: Runtime Permission Status & Request Flows
  // =========================================================================
  describe('5. Contacts Service — Permission Status & Requests', () => {
    it('returns true when getContactsPermissionStatus has granted status', async () => {
      setMockPermissionStatus('granted');
      const granted = await getContactsPermissionStatus();
      assert.equal(granted, true);
    });

    it('returns false when getContactsPermissionStatus is denied or undetermined', async () => {
      setMockPermissionStatus('denied');
      assert.equal(await getContactsPermissionStatus(), false);

      setMockPermissionStatus('undetermined');
      assert.equal(await getContactsPermissionStatus(), false);
    });

    it('returns false gracefully when getContactsPermissionStatus encounters exception', async () => {
      setThrowFlags({ permissions: true });
      const status = await getContactsPermissionStatus();
      assert.equal(status, false);
    });

    it('returns false when Platform.OS is web', async () => {
      setPlatformOS('web');
      setMockPermissionStatus('granted');
      assert.equal(await getContactsPermissionStatus(), false);
      assert.equal(await requestContactsPermission(), false);
    });

    it('prompts user and returns true when requestContactsPermission is granted', async () => {
      setMockRequestPermissionStatus('granted');
      const granted = await requestContactsPermission();
      assert.equal(granted, true);
    });

    it('returns false when requestContactsPermission is denied by user', async () => {
      setMockRequestPermissionStatus('denied');
      const granted = await requestContactsPermission();
      assert.equal(granted, false);
    });

    it('returns false gracefully when requestContactsPermission throws native exception', async () => {
      setThrowFlags({ request: true });
      const granted = await requestContactsPermission();
      assert.equal(granted, false);
    });
  });

  // =========================================================================
  // 6. Contacts Service: pickDeviceContact Flow
  // =========================================================================
  describe('6. Contacts Service — pickDeviceContact', () => {
    it('returns null on web platform', async () => {
      setPlatformOS('web');
      const contact = await pickDeviceContact();
      assert.equal(contact, null);
    });

    it('returns null when permission is denied', async () => {
      setMockRequestPermissionStatus('denied');
      const contact = await pickDeviceContact();
      assert.equal(contact, null);
    });

    it('returns null when user dismisses contact picker without selection', async () => {
      setMockRequestPermissionStatus('granted');
      setMockContactPickerResult(null);
      const contact = await pickDeviceContact();
      assert.equal(contact, null);
    });

    it('picks contact and normalizes Indian mobile number to E.164 (+91)', async () => {
      setMockRequestPermissionStatus('granted');
      setMockContactPickerResult({
        id: 'c_101',
        name: 'Ravi Teja',
        phoneNumbers: [{ id: 'p_1', label: 'mobile', number: '9848012345' }],
      });

      const contact = await pickDeviceContact();
      assert.ok(contact);
      assert.equal(contact.id, 'c_101');
      assert.equal(contact.name, 'Ravi Teja');
      assert.equal(contact.phoneNumber, '+919848012345');
      assert.equal(contact.phoneNumbers?.length, 1);
      assert.equal(contact.phoneNumbers![0]?.normalized, '+919848012345');
    });

    it('handles contact with formatted phone (+91 (98765) 43210)', async () => {
      setMockContactPickerResult({
        id: 'c_102',
        name: 'Priya Sharma',
        phoneNumbers: [{ id: 'p_2', label: 'home', number: '+91 (98765) 43210' }],
      });

      const contact = await pickDeviceContact();
      assert.ok(contact);
      assert.equal(contact.phoneNumber, '+919876543210');
    });

    it('prioritizes valid normalized mobile number when multiple numbers exist', async () => {
      setMockContactPickerResult({
        id: 'c_103',
        name: 'Vikram Singh',
        phoneNumbers: [
          { id: 'p_landline', label: 'work', number: '01123456789' }, // Landline invalid series (011)
          { id: 'p_mobile', label: 'mobile', number: '9811122233' }, // Mobile valid series
        ],
      });

      const contact = await pickDeviceContact();
      assert.ok(contact);
      assert.equal(contact.phoneNumber, '+919811122233');
      assert.equal(contact.phoneNumbers?.length, 2);
      assert.equal(contact.phoneNumbers![0]?.normalized, undefined);
      assert.equal(contact.phoneNumbers![1]?.normalized, '+919811122233');
    });

    it('falls back to raw phone when normalization fails on all phones', async () => {
      setMockContactPickerResult({
        id: 'c_104',
        name: 'Foreign Client',
        phoneNumbers: [{ id: 'p_intl', label: 'work', number: '+14155552671' }],
      });

      const contact = await pickDeviceContact();
      assert.ok(contact);
      assert.equal(contact.phoneNumber, '+14155552671');
      assert.equal(contact.phoneNumbers![0]?.normalized, undefined);
    });

    it('constructs contact name from firstName and lastName when name is missing', async () => {
      setMockContactPickerResult({
        id: 'c_105',
        firstName: 'Anil',
        lastName: 'Kumar',
        phoneNumbers: [{ number: '9876543210' }],
      });

      const contact = await pickDeviceContact();
      assert.ok(contact);
      assert.equal(contact.name, 'Anil Kumar');
    });

    it('falls back to Unnamed Contact when all name fields are empty', async () => {
      setMockContactPickerResult({
        id: 'c_106',
        name: '   ',
        phoneNumbers: [{ number: '9876543210' }],
      });

      const contact = await pickDeviceContact();
      assert.ok(contact);
      assert.equal(contact.name, 'Unnamed Contact');
    });

    it('safely catches native picker exceptions without crashing', async () => {
      setThrowFlags({ picker: true });
      const contact = await pickDeviceContact();
      assert.equal(contact, null);
    });
  });

  // =========================================================================
  // 7. Contacts Service: getDeviceContacts Address Book Query
  // =========================================================================
  describe('7. Contacts Service — getDeviceContacts Listing & Pagination', () => {
    const mockBook = [
      { id: '1', name: 'Aarav Patel', phoneNumbers: [{ number: '9825012345' }] },
      { id: '2', name: 'Balaji Hardware', phoneNumbers: [{ number: '09848012345' }] },
      { id: '3', name: 'Chandra Traders', phoneNumbers: [{ number: '+91 (98765) 43210' }] },
      { id: '4', name: 'Deepak Rao', phoneNumbers: [{ number: '91-94400-12345' }] },
      { id: '5', name: '', phoneNumbers: [{ number: '9876543210' }] }, // Missing name -> should be skipped
      { id: '6', name: 'Eswar Store', phoneNumbers: [] }, // No phone
    ];

    beforeEach(() => {
      setMockContactsList(mockBook);
    });

    it('queries device contacts and normalizes valid phone numbers', async () => {
      const contacts = await getDeviceContacts();
      assert.equal(contacts.length, 5); // Empty name contact skipped
      assert.equal(contacts[0]?.name, 'Aarav Patel');
      assert.equal(contacts[0]?.phoneNumber, '+919825012345');
      assert.equal(contacts[1]?.phoneNumber, '+919848012345');
      assert.equal(contacts[2]?.phoneNumber, '+919876543210');
      assert.equal(contacts[3]?.phoneNumber, '+919440012345');
      assert.equal(contacts[4]?.name, 'Eswar Store');
      assert.equal(contacts[4]?.phoneNumber, undefined);
    });

    it('filters contacts by search query string', async () => {
      const results = await getDeviceContacts({ query: 'Balaji' });
      assert.equal(results.length, 1);
      assert.equal(results[0]?.name, 'Balaji Hardware');
    });

    it('supports pagination with pageSize and pageOffset', async () => {
      const page1 = await getDeviceContacts({ pageSize: 2, pageOffset: 0 });
      assert.equal(page1.length, 2);
      assert.equal(page1[0]?.name, 'Aarav Patel');
      assert.equal(page1[1]?.name, 'Balaji Hardware');

      const page2 = await getDeviceContacts({ pageSize: 2, pageOffset: 2 });
      assert.equal(page2.length, 2);
      assert.equal(page2[0]?.name, 'Chandra Traders');
      assert.equal(page2[1]?.name, 'Deepak Rao');
    });

    it('returns empty array on web platform', async () => {
      setPlatformOS('web');
      const contacts = await getDeviceContacts();
      assert.deepEqual(contacts, []);
    });

    it('returns empty array when permission is denied', async () => {
      setMockPermissionStatus('denied');
      setMockRequestPermissionStatus('denied');
      const contacts = await getDeviceContacts();
      assert.deepEqual(contacts, []);
    });

    it('catches native getContacts exceptions gracefully', async () => {
      setThrowFlags({ getContacts: true });
      const contacts = await getDeviceContacts();
      assert.deepEqual(contacts, []);
    });
  });

  // =========================================================================
  // 8. Integration: Customer Form Validation with Normalized Contacts
  // =========================================================================
  describe('8. Customer Form Validation & Contract Integration', () => {
    it('validates customer form created from normalized contact details', () => {
      const input = {
        name: 'Balaji Hardware',
        phone: '+91 (98765) 43210',
        openingBalance: '1250.75',
      };

      const res = validateCustomerForm(input);
      assert.equal(res.valid, true);
      assert.equal(res.normalizedPhone, '+919876543210');
      assert.equal(res.openingBalancePaise, 125075);
      assert.equal(Object.keys(res.errors).length, 0);

      const contractParsed = CreateCustomerSchema.safeParse({
        id: crypto.randomUUID(),
        businessId: '11111111-1111-4111-8111-111111111111',
        name: input.name,
        phone: res.normalizedPhone,
        openingBalanceMinor: res.openingBalancePaise,
        openingBalanceType: 'YOU_GAVE',
      });
      assert.equal(contractParsed.success, true);
    });

    it('validates manual customer entry without phone number', () => {
      const input = {
        name: 'Cash Customer No Phone',
      };

      const res = validateCustomerForm(input);
      assert.equal(res.valid, true);
      assert.equal(res.normalizedPhone, null);
      assert.equal(res.openingBalancePaise, 0);
    });

    it('rejects invalid inputs with targeted inline error fields', () => {
      const res = validateCustomerForm({
        name: '   ',
        phone: '1234567890', // starts with 1 -> invalid
        openingBalance: '-500',
      });

      assert.equal(res.valid, false);
      assert.equal(res.errors.name, 'Customer name is required.');
      assert.match(res.errors.phone!, /must start with 6, 7, 8, or 9/);
      assert.match(res.errors.openingBalance!, /must be 0 or greater/);
    });
  });
});
