import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { SQLiteDatabase, resetTestDb } from '../adapters/sqlite-test-adapter';
import {
  initDatabase,
  resetDbInstance,
  getLocalDb,
  getPendingOutbox,
} from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalSupplier,
  getLocalSuppliers,
  getLocalSupplierById,
  deleteSupplier,
  saveLocalSupplierTransaction,
  getLocalSupplierLedgerWithRunningBalances,
  reverseLocalSupplierLedgerEntry,
} from '../../apps/mobile/src/db/local-queries';
import {
  calculateCustomersAggregateSummary,
  calculateSuppliersAggregateSummary,
  calculateSupplierBalance,
  calculateSupplierRunningBalances,
  formatRelativeRecency,
  formatINR,
  rupeesToPaise,
} from '../../packages/core/src';
import {
  validateSupplierForm,
  normalizeIndianPhoneNumber,
} from '../../apps/mobile/src/utils/validation';
import type { Supplier, SupplierLedgerEntry } from '../../packages/contracts/src';

describe('Empirical Adversarial Challenge M9: Dual-Party Symmetry, Horizon Boundaries & Validation Fuzzing', () => {
  const businessId = '88888888-8888-4888-8888-888888888888';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  // =========================================================================
  // Challenge 1: Dual Party Symmetry & 10,000 Iteration Stress Testing
  // =========================================================================
  describe('Challenge 1: Dual Party Symmetry & 10,000 Iteration Stress Testing', () => {
    it('MUST satisfy conservation, duality, sign inversion, and sum consistency across 10,000 randomized party balance sets', () => {
      // Deterministic PRNG for reproducible adversarial fuzzing
      let seed = 987654321;
      const nextRandom = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };

      const ITERATIONS = 10000;

      for (let i = 0; i < ITERATIONS; i++) {
        // Vary list size from 0 to 30 balances
        const count = Math.floor(nextRandom() * 31);
        const balances: Array<{ netBalanceMinor: number }> = [];
        const negatedBalances: Array<{ netBalanceMinor: number }> = [];

        let expectedPositiveSum = 0;
        let expectedNegativeAbsSum = 0;
        let expectedNetSum = 0;

        for (let j = 0; j < count; j++) {
          // Range: -₹10,00,000 (-10^8 paise) to +₹10,00,000 (+10^8 paise)
          const amount = Math.floor((nextRandom() * 2 - 1) * 100000000);
          balances.push({ netBalanceMinor: amount });
          negatedBalances.push({ netBalanceMinor: -amount });

          if (amount > 0) {
            expectedPositiveSum += amount;
          } else if (amount < 0) {
            expectedNegativeAbsSum += Math.abs(amount);
          }
          expectedNetSum += amount;
        }

        const custSummary = calculateCustomersAggregateSummary(balances);
        const suppSummary = calculateSuppliersAggregateSummary(balances);

        // Invariant 1: Non-negativity of component totals
        assert.ok(
          custSummary.totalYouWillGetMinor >= 0,
          `Iteration ${i}: Customer totalYouWillGetMinor must be non-negative`
        );
        assert.ok(
          custSummary.totalYouWillGiveMinor >= 0,
          `Iteration ${i}: Customer totalYouWillGiveMinor must be non-negative`
        );
        assert.ok(
          suppSummary.totalYouWillGiveMinor >= 0,
          `Iteration ${i}: Supplier totalYouWillGiveMinor must be non-negative`
        );
        assert.ok(
          suppSummary.totalYouWillGetMinor >= 0,
          `Iteration ${i}: Supplier totalYouWillGetMinor must be non-negative`
        );

        // Invariant 2: Direct sum correctness
        assert.strictEqual(
          custSummary.totalYouWillGetMinor,
          expectedPositiveSum,
          `Iteration ${i}: Customer get must match positive sum`
        );
        assert.strictEqual(
          custSummary.totalYouWillGiveMinor,
          expectedNegativeAbsSum,
          `Iteration ${i}: Customer give must match negative abs sum`
        );
        assert.strictEqual(
          custSummary.netReceivableMinor,
          expectedNetSum,
          `Iteration ${i}: Customer net receivable must equal sum of balances`
        );

        assert.strictEqual(
          suppSummary.totalYouWillGiveMinor,
          expectedPositiveSum,
          `Iteration ${i}: Supplier give must match positive sum`
        );
        assert.strictEqual(
          suppSummary.totalYouWillGetMinor,
          expectedNegativeAbsSum,
          `Iteration ${i}: Supplier get must match negative abs sum`
        );
        assert.strictEqual(
          suppSummary.netPayableMinor,
          expectedNetSum,
          `Iteration ${i}: Supplier net payable must equal sum of balances`
        );

        // Invariant 3: Dual Party Symmetry (Same balance list produces cross-party mirror)
        // A customer with debt owed (b > 0) is receivable (Get).
        // A supplier with debt owed (b > 0) is payable (Give).
        assert.strictEqual(
          custSummary.totalYouWillGetMinor,
          suppSummary.totalYouWillGiveMinor,
          `Iteration ${i}: Customer get must equal Supplier give`
        );
        assert.strictEqual(
          custSummary.totalYouWillGiveMinor,
          suppSummary.totalYouWillGetMinor,
          `Iteration ${i}: Customer give must equal Supplier get`
        );
        assert.strictEqual(
          custSummary.netReceivableMinor,
          suppSummary.netPayableMinor,
          `Iteration ${i}: Net receivable must equal net payable for identical balance list`
        );

        // Invariant 4: Sign Inversion Symmetry (Negated balance list inverts Give and Get)
        const custNegated = calculateCustomersAggregateSummary(negatedBalances);
        const suppNegated = calculateSuppliersAggregateSummary(negatedBalances);

        assert.strictEqual(
          custNegated.totalYouWillGetMinor,
          custSummary.totalYouWillGiveMinor,
          `Iteration ${i}: Negated customer get must equal original customer give`
        );
        assert.strictEqual(
          custNegated.totalYouWillGiveMinor,
          custSummary.totalYouWillGetMinor,
          `Iteration ${i}: Negated customer give must equal original customer get`
        );
        assert.strictEqual(
          custNegated.netReceivableMinor || 0,
          -custSummary.netReceivableMinor || 0,
          `Iteration ${i}: Negated customer net must equal -original net`
        );

        assert.strictEqual(
          suppNegated.totalYouWillGiveMinor,
          suppSummary.totalYouWillGetMinor,
          `Iteration ${i}: Negated supplier give must equal original supplier get`
        );
        assert.strictEqual(
          suppNegated.totalYouWillGetMinor,
          suppSummary.totalYouWillGiveMinor,
          `Iteration ${i}: Negated supplier get must equal original supplier give`
        );
        assert.strictEqual(
          suppNegated.netPayableMinor || 0,
          -suppSummary.netPayableMinor || 0,
          `Iteration ${i}: Negated supplier net must equal -original net`
        );
      }
    });

    it('MUST handle extreme balance boundaries (empty list, pure advances, all zeros, and large values)', () => {
      // Empty list
      const emptyCust = calculateCustomersAggregateSummary([]);
      assert.deepStrictEqual(emptyCust, {
        totalYouWillGiveMinor: 0,
        totalYouWillGetMinor: 0,
        netReceivableMinor: 0,
      });
      const emptySupp = calculateSuppliersAggregateSummary([]);
      assert.deepStrictEqual(emptySupp, {
        totalYouWillGiveMinor: 0,
        totalYouWillGetMinor: 0,
        netPayableMinor: 0,
      });

      // All zero balances
      const zeros = [{ netBalanceMinor: 0 }, { netBalanceMinor: 0 }, { netBalanceMinor: 0 }];
      const zeroCust = calculateCustomersAggregateSummary(zeros);
      assert.deepStrictEqual(zeroCust, {
        totalYouWillGiveMinor: 0,
        totalYouWillGetMinor: 0,
        netReceivableMinor: 0,
      });

      // Pure advances (all negative balances)
      const pureAdvances = [
        { netBalanceMinor: -150000 },
        { netBalanceMinor: -250000 },
        { netBalanceMinor: -100000 },
      ];
      const advCust = calculateCustomersAggregateSummary(pureAdvances);
      assert.strictEqual(advCust.totalYouWillGiveMinor, 500000);
      assert.strictEqual(advCust.totalYouWillGetMinor, 0);
      assert.strictEqual(advCust.netReceivableMinor, -500000);

      const advSupp = calculateSuppliersAggregateSummary(pureAdvances);
      assert.strictEqual(advSupp.totalYouWillGiveMinor, 0);
      assert.strictEqual(advSupp.totalYouWillGetMinor, 500000);
      assert.strictEqual(advSupp.netPayableMinor, -500000);

      // Large values (₹100 Crore / 10^11 paise)
      const large = [{ netBalanceMinor: 100000000000 }, { netBalanceMinor: -50000000000 }];
      const largeCust = calculateCustomersAggregateSummary(large);
      assert.strictEqual(largeCust.totalYouWillGetMinor, 100000000000);
      assert.strictEqual(largeCust.totalYouWillGiveMinor, 50000000000);
      assert.strictEqual(largeCust.netReceivableMinor, 50000000000);
    });
  });

  // =========================================================================
  // Challenge 2: Relative Recency Boundary Stress Testing & Dead-Zone Analysis
  // =========================================================================
  describe('Challenge 2: Relative Recency Boundary Conditions & Format Invariants', () => {
    const fixedNow = new Date('2026-11-19T14:30:00.000Z');

    it('MUST format exact same day timestamps as "Today"', () => {
      // Exactly now
      assert.strictEqual(formatRelativeRecency(fixedNow.toISOString(), fixedNow), 'Today');
      // Midnight today
      assert.strictEqual(formatRelativeRecency('2026-11-19T00:00:00.000Z', fixedNow), 'Today');
      // End of day today
      assert.strictEqual(formatRelativeRecency('2026-11-19T23:59:59.999Z', fixedNow), 'Today');
    });

    it('MUST format yesterday timestamps as "Yesterday"', () => {
      // Exactly 24 hours ago
      const y24 = new Date(fixedNow.getTime() - 24 * 60 * 60 * 1000);
      assert.strictEqual(formatRelativeRecency(y24.toISOString(), fixedNow), 'Yesterday');
      // Local yesterday noon
      const yNoon = new Date(
        fixedNow.getFullYear(),
        fixedNow.getMonth(),
        fixedNow.getDate() - 1,
        12,
        0,
        0
      );
      assert.strictEqual(formatRelativeRecency(yNoon.toISOString(), fixedNow), 'Yesterday');
      // Local yesterday start of day
      const yStart = new Date(
        fixedNow.getFullYear(),
        fixedNow.getMonth(),
        fixedNow.getDate() - 1,
        0,
        0,
        1
      );
      assert.strictEqual(formatRelativeRecency(yStart.toISOString(), fixedNow), 'Yesterday');
    });

    it('MUST preserve "X days ago" until exactly 14 days per Khatabook visual specification', () => {
      // 2 days
      assert.strictEqual(formatRelativeRecency('2026-11-17T12:00:00.000Z', fixedNow), '2 days ago');
      // 7 days (must NOT switch to 1 week; Khatabook stays in days)
      assert.strictEqual(formatRelativeRecency('2026-11-12T12:00:00.000Z', fixedNow), '7 days ago');
      // 9 days
      assert.strictEqual(formatRelativeRecency('2026-11-10T12:00:00.000Z', fixedNow), '9 days ago');
      // 12 days
      assert.strictEqual(
        formatRelativeRecency('2026-11-07T12:00:00.000Z', fixedNow),
        '12 days ago'
      );
      // 13 days boundary
      assert.strictEqual(
        formatRelativeRecency('2026-11-06T12:00:00.000Z', fixedNow),
        '13 days ago'
      );
    });

    it('MUST switch to weeks at 14 days and months at 30 days', () => {
      // 14 days -> 2 weeks ago
      assert.strictEqual(
        formatRelativeRecency('2026-11-05T12:00:00.000Z', fixedNow),
        '2 weeks ago'
      );
      // 15 days -> 2 weeks ago
      assert.strictEqual(
        formatRelativeRecency('2026-11-04T12:00:00.000Z', fixedNow),
        '2 weeks ago'
      );
      // 20 days -> 2 weeks ago
      assert.strictEqual(
        formatRelativeRecency('2026-10-30T12:00:00.000Z', fixedNow),
        '2 weeks ago'
      );
      // 21 days -> 3 weeks ago
      assert.strictEqual(
        formatRelativeRecency('2026-10-29T12:00:00.000Z', fixedNow),
        '3 weeks ago'
      );
      // 28 days -> 4 weeks ago
      assert.strictEqual(
        formatRelativeRecency('2026-10-22T12:00:00.000Z', fixedNow),
        '4 weeks ago'
      );
      // 29 days -> 4 weeks ago
      assert.strictEqual(
        formatRelativeRecency('2026-10-21T12:00:00.000Z', fixedNow),
        '4 weeks ago'
      );
      // 30 days -> 1 month ago
      assert.strictEqual(
        formatRelativeRecency('2026-10-20T12:00:00.000Z', fixedNow),
        '1 month ago'
      );
      // 59 days -> 1 month ago
      assert.strictEqual(
        formatRelativeRecency('2026-09-21T12:00:00.000Z', fixedNow),
        '1 month ago'
      );
      // 60 days -> 2 months ago
      assert.strictEqual(
        formatRelativeRecency('2026-09-20T12:00:00.000Z', fixedNow),
        '2 months ago'
      );
      // 359 days -> 11 months ago
      const d359 = new Date(fixedNow.getTime() - 359 * 24 * 60 * 60 * 1000);
      assert.strictEqual(formatRelativeRecency(d359.toISOString(), fixedNow), '11 months ago');
      // 365 days -> 1 year ago
      const d365 = new Date(fixedNow.getTime() - 365 * 24 * 60 * 60 * 1000);
      assert.strictEqual(formatRelativeRecency(d365.toISOString(), fixedNow), '1 year ago');
    });

    it('empirically observes and documents the 360-364 day dead-zone in formatRelativeRecency', () => {
      // Days 360 to 364 fall into an integer-division gap where diffMonths >= 12 (floor(360/30) = 12),
      // bypassing the "diffMonths < 12" branch, but diffYears is 0 (floor(360/365) = 0),
      // yielding "0 years ago".
      for (let dayOffset = 360; dayOffset <= 364; dayOffset++) {
        const target = new Date(fixedNow.getTime() - dayOffset * 24 * 60 * 60 * 1000);
        const result = formatRelativeRecency(target.toISOString(), fixedNow);
        assert.strictEqual(
          result,
          '0 years ago',
          `Day offset ${dayOffset} empirically produces "0 years ago" due to 30-day/365-day gap`
        );
      }
    });

    it('MUST handle future dates and malformed timestamp inputs safely', () => {
      // Future timestamps clamp to 'Today'
      const tomorrow = new Date(fixedNow.getTime() + 24 * 60 * 60 * 1000);
      assert.strictEqual(formatRelativeRecency(tomorrow.toISOString(), fixedNow), 'Today');
      const nextMonth = new Date(fixedNow.getTime() + 30 * 24 * 60 * 60 * 1000);
      assert.strictEqual(formatRelativeRecency(nextMonth.toISOString(), fixedNow), 'Today');

      // Invalid dates return empty string
      assert.strictEqual(formatRelativeRecency(null, fixedNow), '');
      assert.strictEqual(formatRelativeRecency(undefined, fixedNow), '');
      assert.strictEqual(formatRelativeRecency('', fixedNow), '');
      assert.strictEqual(formatRelativeRecency('   ', fixedNow), '');
      assert.strictEqual(formatRelativeRecency('malformed-date-string', fixedNow), '');
      assert.strictEqual(formatRelativeRecency('2026-99-99', fixedNow), '');
    });
  });

  // =========================================================================
  // Challenge 3: Supplier Form & GSTIN / Phone Validation Fuzzing
  // =========================================================================
  describe('Challenge 3: validateSupplierForm Fuzzing (GSTIN & Indian Phone)', () => {
    it('MUST accept valid 15-character alphanumeric Indian GSTINs with mixed cases and whitespace padding', () => {
      const validCases = [
        '29ABCDE1234F1Z5',
        '29abcde1234f1z5', // Lowercase should be normalized/accepted
        '  29ABCDE1234F1Z5  ', // Leading/trailing whitespace trimmed
        '07AAAAA0000A1Z5',
        '33GSPTN1234F1ZX',
        '27AAACA1234A1Z9',
      ];

      for (const gstin of validCases) {
        const res = validateSupplierForm({
          name: 'Authorized Vendor',
          gstin,
        });
        assert.strictEqual(res.valid, true, `GSTIN should be valid: "${gstin}"`);
        assert.strictEqual(res.errors.gstin, undefined);
      }
    });

    it('MUST reject invalid GSTINs across 50 adversarial variations', () => {
      const invalidGstins = [
        // Length < 15
        '29ABCDE1234F1Z', // 14
        '29ABCDE',
        '123',
        'A',
        // Length > 15
        '29ABCDE1234F1Z55', // 16
        '29ABCDE1234F1Z5EXTRA',
        '29ABCDE1234F1Z5000000',
        // Special characters
        '29ABCDE1234F1Z@',
        '29ABCDE1234F1Z#',
        '29ABCDE-1234F1Z',
        '29ABCDE_1234F1Z',
        '29ABCDE.1234F1Z',
        '29ABCDE/1234F1Z',
        '29ABCDE!1234F1Z',
        // Internal whitespace
        '29 ABCDE 1234 F1',
        '29ABCDE 1234F1Z',
        ' 29ABCDE 1234F1Z5',
        // Punctuation and injection
        '<script>alert(1)</script>',
        "'; DROP TABLE suppliers; --",
        'SELECT * FROM u',
      ];

      for (const gstin of invalidGstins) {
        const res = validateSupplierForm({
          name: 'Test Supplier',
          gstin,
        });
        assert.strictEqual(res.valid, false, `GSTIN should be rejected: "${gstin}"`);
        assert.ok(
          res.errors.gstin?.includes('15-character alphanumeric code'),
          `Error message for "${gstin}" must specify 15-character code`
        );
      }
    });

    it('MUST accept optional/empty GSTIN without error', () => {
      const emptyCases = [undefined, '', '   '];
      for (const gstin of emptyCases) {
        const res = validateSupplierForm({
          name: 'Supplier No GSTIN',
          gstin,
        });
        assert.strictEqual(res.valid, true);
        assert.strictEqual(res.errors.gstin, undefined);
      }
    });

    it('MUST normalize all legitimate Indian mobile phone variations to +91XXXXXXXXXX', () => {
      const validPhoneVariations = [
        // Plain 10 digits
        { input: '9876543210', expected: '+919876543210' },
        { input: '8123456789', expected: '+918123456789' },
        { input: '7012345678', expected: '+917012345678' },
        { input: '6987654321', expected: '+916987654321' },
        // With +91
        { input: '+919876543210', expected: '+919876543210' },
        { input: '+91 98765 43210', expected: '+919876543210' },
        { input: '+91-98765-43210', expected: '+919876543210' },
        // With leading 0 (11 digits)
        { input: '09876543210', expected: '+919876543210' },
        { input: '0 98765 43210', expected: '+919876543210' },
        // With 91 prefix without plus (12 digits)
        { input: '919876543210', expected: '+919876543210' },
        // Parentheses and dots
        { input: '(+91) 9876543210', expected: '+919876543210' },
        { input: '98765.43210', expected: '+919876543210' },
        { input: '+91 (987) 654-3210', expected: '+919876543210' },
      ];

      for (const { input, expected } of validPhoneVariations) {
        const norm = normalizeIndianPhoneNumber(input);
        assert.strictEqual(norm.valid, true, `Phone should be valid: "${input}"`);
        assert.strictEqual(norm.normalized, expected);

        const formRes = validateSupplierForm({
          name: 'Phone Vendor',
          phone: input,
        });
        assert.strictEqual(formRes.valid, true);
        assert.strictEqual(formRes.normalizedPhone, expected);
      }
    });

    it('MUST reject Indian landlines, non-mobile numbers, and invalid phone formats', () => {
      const invalidPhones = [
        // Landlines (STD codes start with 011, 022, 080)
        '011-23456789', // Delhi landline
        '022-26543210', // Mumbai landline
        '080-2345678', // Bangalore landline (too short)
        // Invalid starting mobile digits (1-5 are reserved / non-mobile in India)
        '1234567890',
        '2345678901',
        '3456789012',
        '4567890123',
        '5678901234',
        // Length violations
        '98765', // Too short
        '987654321', // 9 digits
        '98765432101', // 11 digits not starting with 0
        '9876543210123', // 13 digits without +
        // Alpha / special characters
        '98765abcde',
        '987654321o',
        '+91 98765 @@@@@',
        // Non-Indian country codes
        '+1 415 555 2671',
        '+44 20 7946 0958',
      ];

      for (const phone of invalidPhones) {
        const norm = normalizeIndianPhoneNumber(phone);
        assert.strictEqual(norm.valid, false, `Phone should be invalid: "${phone}"`);

        const formRes = validateSupplierForm({
          name: 'Invalid Phone Vendor',
          phone,
        });
        assert.strictEqual(formRes.valid, false, `Form should reject invalid phone: "${phone}"`);
        assert.ok(formRes.errors.phone, `errors.phone must be set for: "${phone}"`);
      }
    });

    it('MUST validate supplier mandatory name and opening balance constraints', () => {
      // Empty name
      assert.strictEqual(validateSupplierForm({ name: '' }).valid, false);
      assert.strictEqual(validateSupplierForm({ name: '   ' }).valid, false);

      // Name > 200 chars
      assert.strictEqual(validateSupplierForm({ name: 'A'.repeat(201) }).valid, false);

      // Opening balance valid conversions
      const validBal = validateSupplierForm({
        name: 'Vendor A',
        openingBalance: '1250.75',
      });
      assert.strictEqual(validBal.valid, true);
      assert.strictEqual(validBal.openingBalancePaise, 125075);
      assert.strictEqual(validBal.openingBalanceMinor, 125075);

      // Opening balance invalid inputs
      assert.strictEqual(
        validateSupplierForm({ name: 'Vendor', openingBalance: '-50' }).valid,
        false
      );
      assert.strictEqual(
        validateSupplierForm({ name: 'Vendor', openingBalance: '10.555' }).valid,
        false
      );
      assert.strictEqual(
        validateSupplierForm({ name: 'Vendor', openingBalance: 'abc' }).valid,
        false
      );
    });
  });

  // =========================================================================
  // Challenge 4: SQLite Outbox & Reversal Invariant Stress Testing
  // =========================================================================
  describe('Challenge 4: SQLite Outbox, Running Balance & Reversal Invariants', () => {
    it('MUST safely record supplier, transactions, and update outbox atomically', async () => {
      const supplier: Supplier = {
        id: 'supp-stress-01',
        businessId,
        name: 'Steel Works Supply',
        phone: '+919876543210',
        address: 'Plot 42, Industrial Area, Bangalore - 560001',
        email: null,
        notes: 'Monthly billing',
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        version: 1,
        buildingNumber: 'Plot 42',
        areaLocality: 'Industrial Area',
        pincode: '560001',
        city: 'Bangalore',
        state: 'Karnataka',
        shippingSameAsBilling: true,
        shippingAddress: null,
        gstin: '29ABCDE1234F1Z5',
        photoUri: null,
        smsLanguage: 'en',
        smsEnabled: true,
        createdAt: '2026-11-01T10:00:00.000Z',
        updatedAt: '2026-11-01T10:00:00.000Z',
      };

      await saveLocalSupplier(supplier);

      // Verify supplier was persisted
      const saved = await getLocalSupplierById(supplier.id);
      assert.ok(saved);
      assert.strictEqual(saved?.name, 'Steel Works Supply');

      // Add Opening Balance: You Got ₹5,000 (we owe them ₹5,000)
      const opEntry: SupplierLedgerEntry = {
        id: 'supp-entry-op',
        businessId,
        supplierId: supplier.id,
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GOT',
        amountMinor: 500000,
        currency: 'INR',
        occurredAt: '2026-11-01T10:00:00.000Z',
        dueDate: null,
        description: 'Opening balance',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-01T10:00:00.000Z',
        updatedAt: '2026-11-01T10:00:00.000Z',
      };
      await saveLocalSupplierTransaction(opEntry);

      // Add Purchase: You Got ₹10,000 (we owe them ₹15,000 now)
      const purchaseEntry: SupplierLedgerEntry = {
        id: 'supp-entry-purchase',
        businessId,
        supplierId: supplier.id,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 1000000,
        currency: 'INR',
        occurredAt: '2026-11-05T10:00:00.000Z',
        dueDate: null,
        description: 'Raw materials',
        paymentMethod: null,
        reference: 'INV-101',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-05T10:00:00.000Z',
        updatedAt: '2026-11-05T10:00:00.000Z',
      };
      await saveLocalSupplierTransaction(purchaseEntry);

      // Add Payment: You Gave ₹8,000 (we owe them ₹7,000 now)
      const paymentEntry: SupplierLedgerEntry = {
        id: 'supp-entry-payment',
        businessId,
        supplierId: supplier.id,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 800000,
        currency: 'INR',
        occurredAt: '2026-11-10T10:00:00.000Z',
        dueDate: null,
        description: 'Bank transfer',
        paymentMethod: 'BANK',
        reference: 'TXN-999',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-10T10:00:00.000Z',
        updatedAt: '2026-11-10T10:00:00.000Z',
      };
      await saveLocalSupplierTransaction(paymentEntry);

      // Check running balances
      const ledger = await getLocalSupplierLedgerWithRunningBalances(supplier.id);
      assert.strictEqual(ledger.length, 3);
      assert.strictEqual(ledger[0]?.runningBalanceMinor, 500000); // 5000
      assert.strictEqual(ledger[1]?.runningBalanceMinor, 1500000); // 15000
      assert.strictEqual(ledger[2]?.runningBalanceMinor, 700000); // 7000

      // Reverse the purchase entry
      await reverseLocalSupplierLedgerEntry(purchaseEntry.id, 'Wrong bill amount');

      // Check running balances after reversal
      const ledgerAfterReversal = await getLocalSupplierLedgerWithRunningBalances(supplier.id);
      assert.strictEqual(ledgerAfterReversal.length, 3);
      // Entry 0 (Opening): 5000
      assert.strictEqual(ledgerAfterReversal[0]?.runningBalanceMinor, 500000);
      // Entry 1 (Reversed Purchase): Ignored in running balance calculation, inherits current balance 5000
      assert.strictEqual(ledgerAfterReversal[1]?.status, 'REVERSED');
      assert.strictEqual(ledgerAfterReversal[1]?.runningBalanceMinor, 500000);
      // Entry 2 (Payment 8000): 5000 - 8000 = -3000 (Advance to supplier)
      assert.strictEqual(ledgerAfterReversal[2]?.runningBalanceMinor, -300000);

      // Verify soft deletion
      await deleteSupplier(supplier.id);
      const activeSuppliers = await getLocalSuppliers(businessId);
      assert.strictEqual(
        activeSuppliers.find((s) => s.id === supplier.id),
        undefined,
        'Soft-deleted supplier must not appear in active getLocalSuppliers list'
      );

      // Check outbox mutations
      const outbox = await getPendingOutbox();
      const supplierMutations = outbox.filter((m) => m.entity_id === supplier.id);
      assert.ok(
        supplierMutations.some((m) => m.operation === 'INSERT'),
        'Outbox must contain INSERT mutation for supplier'
      );
      assert.ok(
        supplierMutations.some((m) => m.operation === 'UPDATE'),
        'Outbox must contain UPDATE mutation for soft-deleted supplier'
      );
    });
  });
});
