import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  toDateString,
  getDateRangeForPreset,
  filterReportEntries,
  calculateReportSummary,
} from '../../packages/core/src/report';
import {
  buildEntrySmsMessage,
  buildReminderMessage,
  buildWhatsAppUrl,
  buildSmsUrl,
} from '../../packages/core/src/reminders';
import {
  buildStatementHtml,
  escapeHtml,
  formatAmount,
} from '../../apps/mobile/src/services/pdf-statement';
import type { LedgerEntry, SupplierLedgerEntry } from '../../packages/contracts/src/index';

describe('Milestone M11 Empirical Challenger: Adversarial Stress Test Suite', () => {
  // =========================================================================
  // Vector 1: Extreme Date Ranges & Presets
  // =========================================================================
  describe('Vector 1: Extreme Date Ranges & Presets', () => {
    it('1.1: handles leap years accurately (Feb 29 on 2024, 2028 vs Feb 28 on 2025, 2026)', () => {
      // 2024 leap year
      const leap2024 = new Date(2024, 1, 15);
      const range2024 = getDateRangeForPreset('THIS_MONTH', leap2024);
      assert.strictEqual(range2024.startDate, '2024-02-01');
      assert.strictEqual(range2024.endDate, '2024-02-29');

      // 2028 leap year
      const leap2028 = new Date(2028, 1, 20);
      const range2028 = getDateRangeForPreset('THIS_MONTH', leap2028);
      assert.strictEqual(range2028.startDate, '2028-02-01');
      assert.strictEqual(range2028.endDate, '2028-02-29');

      // 2026 non-leap year
      const nonLeap2026 = new Date(2026, 1, 10);
      const range2026 = getDateRangeForPreset('THIS_MONTH', nonLeap2026);
      assert.strictEqual(range2026.startDate, '2026-02-01');
      assert.strictEqual(range2026.endDate, '2026-02-28');

      // Century non-leap year (1900) vs century leap year (2000)
      const yr1900 = new Date(1900, 1, 5);
      const range1900 = getDateRangeForPreset('THIS_MONTH', yr1900);
      assert.strictEqual(range1900.endDate, '1900-02-28');

      const yr2000 = new Date(2000, 1, 5);
      const range2000 = getDateRangeForPreset('THIS_MONTH', yr2000);
      assert.strictEqual(range2000.endDate, '2000-02-29');
    });

    it('1.2: handles month boundaries and calendar extremes', () => {
      // Day 1 of month
      const jan1 = new Date(2026, 0, 1);
      const rangeJan = getDateRangeForPreset('THIS_MONTH', jan1);
      assert.strictEqual(rangeJan.startDate, '2026-01-01');
      assert.strictEqual(rangeJan.endDate, '2026-01-31');

      // Last day of month
      const dec31 = new Date(2026, 11, 31);
      const rangeDec = getDateRangeForPreset('THIS_MONTH', dec31);
      assert.strictEqual(rangeDec.startDate, '2026-12-01');
      assert.strictEqual(rangeDec.endDate, '2026-12-31');

      // 30-day month (April)
      const apr15 = new Date(2026, 3, 15);
      const rangeApr = getDateRangeForPreset('THIS_MONTH', apr15);
      assert.strictEqual(rangeApr.startDate, '2026-04-01');
      assert.strictEqual(rangeApr.endDate, '2026-04-30');
    });

    it('1.3: THIS_WEEK handles crossing year and month boundaries seamlessly', () => {
      // 31 Dec 2026 is Thursday. Monday is 28 Dec 2026, Sunday is 03 Jan 2027.
      const dec31_2026 = new Date(2026, 11, 31);
      const weekOverYear = getDateRangeForPreset('THIS_WEEK', dec31_2026);
      assert.strictEqual(weekOverYear.startDate, '2026-12-28');
      assert.strictEqual(weekOverYear.endDate, '2027-01-03');

      // Sunday 03 Jan 2027: ref is on Sunday. Must still yield Monday 28 Dec 2026 to Sunday 03 Jan 2027.
      const sunJan3 = new Date(2027, 0, 3);
      const weekSun = getDateRangeForPreset('THIS_WEEK', sunJan3);
      assert.strictEqual(weekSun.startDate, '2026-12-28');
      assert.strictEqual(weekSun.endDate, '2027-01-03');
    });

    it('1.4: handles far future and far past dates safely', () => {
      const farFuture = new Date(9999, 11, 31);
      const rangeFuture = getDateRangeForPreset('THIS_MONTH', farFuture);
      assert.strictEqual(rangeFuture.startDate, '9999-12-01');
      assert.strictEqual(rangeFuture.endDate, '9999-12-31');

      const farPast = new Date(1970, 0, 1);
      const rangePast = getDateRangeForPreset('THIS_MONTH', farPast);
      assert.strictEqual(rangePast.startDate, '1970-01-01');
      assert.strictEqual(rangePast.endDate, '1970-01-31');
    });

    it('1.5: handles reversed start and end dates (startDate > endDate) gracefully', () => {
      const entries: LedgerEntry[] = [
        {
          id: 'e1',
          businessId: 'b1',
          customerId: 'c1',
          entryType: 'YOU_GAVE',
          amountMinor: 50000,
          currency: 'INR',
          occurredAt: '2026-06-15T10:00:00Z',
          dueDate: null,
          description: 'Mid year sale',
          paymentMethod: null,
          reference: null,
          attachmentUri: null,
          status: 'POSTED',
          reversalOfId: null,
          reversalReason: null,
          createdByUserId: null,
          createdAt: '2026-06-15T10:00:00Z',
          updatedAt: '2026-06-15T10:00:00Z',
        },
      ];

      // startDate is AFTER endDate
      const filtered = filterReportEntries(
        entries,
        {
          datePreset: 'CUSTOM',
          startDate: '2026-12-31',
          endDate: '2026-01-01',
          entryType: 'ALL',
        },
        'CUSTOMER'
      );

      // Must not crash and should return empty array because no date can be both >= 2026-12-31 and <= 2026-01-01
      assert.strictEqual(filtered.length, 0);
    });

    it('1.6: handles malformed or invalid occurredAt strings in entries without throwing', () => {
      const malformedEntries: LedgerEntry[] = [
        {
          id: 'bad-1',
          businessId: 'b1',
          customerId: 'c1',
          entryType: 'YOU_GAVE',
          amountMinor: 10000,
          currency: 'INR',
          occurredAt: 'invalid-iso-date',
          dueDate: null,
          description: 'Bad date entry',
          paymentMethod: null,
          reference: null,
          attachmentUri: null,
          status: 'POSTED',
          reversalOfId: null,
          reversalReason: null,
          createdByUserId: null,
          createdAt: 'invalid-date',
          updatedAt: 'invalid-date',
        },
        {
          id: 'bad-2',
          businessId: 'b1',
          customerId: 'c1',
          entryType: 'YOU_GOT',
          amountMinor: 20000,
          currency: 'INR',
          occurredAt: '',
          dueDate: null,
          description: 'Empty date string',
          paymentMethod: null,
          reference: null,
          attachmentUri: null,
          status: 'POSTED',
          reversalOfId: null,
          reversalReason: null,
          createdByUserId: null,
          createdAt: '',
          updatedAt: '',
        },
      ];

      // Does not throw when date filter applied
      assert.doesNotThrow(() => {
        const res = filterReportEntries(
          malformedEntries,
          {
            datePreset: 'CUSTOM',
            startDate: '2026-01-01',
            endDate: '2026-12-31',
            entryType: 'ALL',
          },
          'CUSTOMER'
        );
        assert.ok(Array.isArray(res));
      });
    });
  });

  // =========================================================================
  // Vector 2: Entry Set Scale, Zero Amounts & Extreme Values
  // =========================================================================
  describe('Vector 2: Entry Set Scale, Zero Amounts & Extreme Values', () => {
    it('2.1: handles completely empty entry sets', () => {
      const filtered = filterReportEntries([], { datePreset: 'ALL', entryType: 'ALL' }, 'CUSTOMER');
      assert.deepStrictEqual(filtered, []);

      const summaryCust = calculateReportSummary([], 'CUSTOMER');
      assert.strictEqual(summaryCust.totalDebitMinor, 0);
      assert.strictEqual(summaryCust.totalCreditMinor, 0);
      assert.strictEqual(summaryCust.netBalanceMinor, 0);
      assert.strictEqual(summaryCust.entryCount, 0);
      assert.strictEqual(summaryCust.balanceLabel, 'Settled up');
      assert.strictEqual(summaryCust.balanceColorType, 'NEUTRAL');

      const summarySupp = calculateReportSummary([], 'SUPPLIER');
      assert.strictEqual(summarySupp.totalDebitMinor, 0);
      assert.strictEqual(summarySupp.totalCreditMinor, 0);
      assert.strictEqual(summarySupp.netBalanceMinor, 0);
      assert.strictEqual(summarySupp.entryCount, 0);
      assert.strictEqual(summarySupp.balanceLabel, 'Settled up');
      assert.strictEqual(summarySupp.balanceColorType, 'NEUTRAL');
    });

    it('2.2: handles zero amounts and fractional paise edge cases', () => {
      const zeroEntries: LedgerEntry[] = [
        {
          id: 'z1',
          businessId: 'b1',
          customerId: 'c1',
          entryType: 'YOU_GAVE',
          amountMinor: 0,
          currency: 'INR',
          occurredAt: '2026-11-01T10:00:00Z',
          dueDate: null,
          description: 'Zero gave',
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
          id: 'z2',
          businessId: 'b1',
          customerId: 'c1',
          entryType: 'YOU_GOT',
          amountMinor: 0,
          currency: 'INR',
          occurredAt: '2026-11-02T10:00:00Z',
          dueDate: null,
          description: 'Zero got',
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

      const summary = calculateReportSummary(zeroEntries, 'CUSTOMER');
      assert.strictEqual(summary.totalDebitMinor, 0);
      assert.strictEqual(summary.totalCreditMinor, 0);
      assert.strictEqual(summary.netBalanceMinor, 0);
      assert.strictEqual(summary.entryCount, 2);
      assert.strictEqual(summary.balanceLabel, 'Settled up');
    });

    it('2.3: handles massive entry set of 12,000 entries efficiently and accurately', () => {
      const MASSIVE_COUNT = 12000;
      const massiveEntries: LedgerEntry[] = [];
      let expectedDebit = 0;
      let expectedCredit = 0;
      let expectedActiveCount = 0;

      for (let i = 0; i < MASSIVE_COUNT; i++) {
        const isReversed = i % 10 === 0; // 10% reversed
        const isGave = i % 2 === 0;
        const amountMinor = (i + 1) * 100; // Rs (i+1)

        if (!isReversed) {
          expectedActiveCount++;
          if (isGave) {
            expectedDebit += amountMinor;
          } else {
            expectedCredit += amountMinor;
          }
        }

        massiveEntries.push({
          id: `entry-${i}`,
          businessId: 'b1',
          customerId: 'c1',
          entryType: isGave ? 'YOU_GAVE' : 'YOU_GOT',
          amountMinor,
          currency: 'INR',
          occurredAt: '2026-11-05T12:00:00Z',
          dueDate: null,
          description: `Transaction #${i} items`,
          paymentMethod: null,
          reference: `REF-${i}`,
          attachmentUri: null,
          status: isReversed ? 'REVERSED' : 'POSTED',
          reversalOfId: null,
          reversalReason: null,
          createdByUserId: null,
          createdAt: '2026-11-05T12:00:00Z',
          updatedAt: '2026-11-05T12:00:00Z',
        });
      }

      const t0 = performance.now();
      const filtered = filterReportEntries(
        massiveEntries,
        { datePreset: 'ALL', entryType: 'ALL' },
        'CUSTOMER'
      );
      const summary = calculateReportSummary(filtered, 'CUSTOMER');
      const totalTimeMs = performance.now() - t0;

      // Invariant checks
      assert.strictEqual(filtered.length, expectedActiveCount);
      assert.strictEqual(summary.entryCount, expectedActiveCount);
      assert.strictEqual(summary.totalDebitMinor, expectedDebit);
      assert.strictEqual(summary.totalCreditMinor, expectedCredit);
      assert.strictEqual(summary.netBalanceMinor, Math.abs(expectedDebit - expectedCredit));

      // Performance check: 12,000 entries should process in well under 200ms
      assert.ok(totalTimeMs < 200, `Massive 12k entries processed in ${totalTimeMs.toFixed(2)}ms`);
    });

    it('2.4: preserves precision with extreme financial amounts (₹100 Crores)', () => {
      const croreEntries: LedgerEntry[] = [
        {
          id: 'c1',
          businessId: 'b1',
          customerId: 'c1',
          entryType: 'YOU_GAVE',
          amountMinor: 10_000_000_000, // Rs 10 Crore = 10^10 paise
          currency: 'INR',
          occurredAt: '2026-11-01T00:00:00Z',
          dueDate: null,
          description: 'Industrial Machinery Supply',
          paymentMethod: null,
          reference: 'INV-BIG-1',
          attachmentUri: null,
          status: 'POSTED',
          reversalOfId: null,
          reversalReason: null,
          createdByUserId: null,
          createdAt: '2026-11-01T00:00:00Z',
          updatedAt: '2026-11-01T00:00:00Z',
        },
        {
          id: 'c2',
          businessId: 'b1',
          customerId: 'c1',
          entryType: 'YOU_GOT',
          amountMinor: 3_500_000_000, // Rs 3.5 Crore = 3.5 * 10^9 paise
          currency: 'INR',
          occurredAt: '2026-11-02T00:00:00Z',
          dueDate: null,
          description: 'RTGS Advance Payment',
          paymentMethod: 'BANK_TRANSFER',
          reference: 'RTGS-999',
          attachmentUri: null,
          status: 'POSTED',
          reversalOfId: null,
          reversalReason: null,
          createdByUserId: null,
          createdAt: '2026-11-02T00:00:00Z',
          updatedAt: '2026-11-02T00:00:00Z',
        },
      ];

      const summary = calculateReportSummary(croreEntries, 'CUSTOMER');
      assert.strictEqual(summary.totalDebitMinor, 10_000_000_000);
      assert.strictEqual(summary.totalCreditMinor, 3_500_000_000);
      assert.strictEqual(summary.netBalanceMinor, 6_500_000_000);
      assert.strictEqual(summary.balanceLabel, 'You will get');
      assert.strictEqual(summary.balanceColorType, 'DEBIT');
    });
  });

  // =========================================================================
  // Vector 3: Search Query & Injection Hardening
  // =========================================================================
  describe('Vector 3: Search Query & Injection Hardening', () => {
    const testEntries: LedgerEntry[] = [
      {
        id: 's1',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 1250, // Rs 12.50
        currency: 'INR',
        occurredAt: '2026-11-09T10:00:00Z',
        dueDate: null,
        description: 'Special [regex] (test) + more * items?',
        paymentMethod: null,
        reference: 'REF/2026-001',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-09T10:00:00Z',
        updatedAt: '2026-11-09T10:00:00Z',
      },
      {
        id: 's2',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GOT',
        amountMinor: 50000, // Rs 500
        currency: 'INR',
        occurredAt: '2026-11-09T11:00:00Z',
        dueDate: null,
        description: 'కిరాణా సరుకులు #401',
        paymentMethod: null,
        reference: 'రసీదు-99',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-09T11:00:00Z',
        updatedAt: '2026-11-09T11:00:00Z',
      },
      {
        id: 's3',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 7500, // Rs 75
        currency: 'INR',
        occurredAt: '2026-11-09T12:00:00Z',
        dueDate: null,
        description: 'किराना स्टोर सामान',
        paymentMethod: null,
        reference: 'रसीद-12',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-09T12:00:00Z',
        updatedAt: '2026-11-09T12:00:00Z',
      },
      {
        id: 's4',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GOT',
        amountMinor: 10000,
        currency: 'INR',
        occurredAt: '2026-11-09T13:00:00Z',
        dueDate: null,
        description: null,
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-09T13:00:00Z',
        updatedAt: '2026-11-09T13:00:00Z',
      },
    ];

    it('3.1: withstands regex metacharacters without throwing SyntaxError', () => {
      const maliciousQueries = [
        '.*',
        '^(.*)$',
        '[a-z]+',
        '(',
        ')',
        '\\',
        '\\\\',
        '?',
        '+',
        '*',
        '{}',
        '|',
        '[regex]',
      ];

      for (const q of maliciousQueries) {
        assert.doesNotThrow(() => {
          const res = filterReportEntries(
            testEntries,
            { datePreset: 'ALL', entryType: 'ALL', searchQuery: q },
            'CUSTOMER'
          );
          if (q === '[regex]') {
            assert.strictEqual(res.length, 1);
            assert.strictEqual(res[0].id, 's1');
          }
        }, `Query "${q}" threw an error`);
      }
    });

    it('3.2: matches Telugu and Hindi unicode strings accurately', () => {
      const teluguRes = filterReportEntries(
        testEntries,
        { datePreset: 'ALL', entryType: 'ALL', searchQuery: 'కిరాణా' },
        'CUSTOMER'
      );
      assert.strictEqual(teluguRes.length, 1);
      assert.strictEqual(teluguRes[0].id, 's2');

      const teluguRefRes = filterReportEntries(
        testEntries,
        { datePreset: 'ALL', entryType: 'ALL', searchQuery: 'రసీదు' },
        'CUSTOMER'
      );
      assert.strictEqual(teluguRefRes.length, 1);
      assert.strictEqual(teluguRefRes[0].id, 's2');

      const hindiRes = filterReportEntries(
        testEntries,
        { datePreset: 'ALL', entryType: 'ALL', searchQuery: 'किराना' },
        'CUSTOMER'
      );
      assert.strictEqual(hindiRes.length, 1);
      assert.strictEqual(hindiRes[0].id, 's3');
    });

    it('3.3: matches decimal and integer rupee amounts in search query', () => {
      const res12_5 = filterReportEntries(
        testEntries,
        { datePreset: 'ALL', entryType: 'ALL', searchQuery: '12.5' },
        'CUSTOMER'
      );
      assert.strictEqual(res12_5.length, 1);
      assert.strictEqual(res12_5[0].id, 's1');

      const res500 = filterReportEntries(
        testEntries,
        { datePreset: 'ALL', entryType: 'ALL', searchQuery: '500' },
        'CUSTOMER'
      );
      assert.strictEqual(res500.length, 1);
      assert.strictEqual(res500[0].id, 's2');
    });

    it('3.4: handles null description and reference safely without crashing', () => {
      const res = filterReportEntries(
        testEntries,
        { datePreset: 'ALL', entryType: 'ALL', searchQuery: 'nonexistent-item' },
        'CUSTOMER'
      );
      assert.strictEqual(res.length, 0);

      const resAmountOnly = filterReportEntries(
        testEntries,
        { datePreset: 'ALL', entryType: 'ALL', searchQuery: '100' },
        'CUSTOMER'
      );
      assert.strictEqual(resAmountOnly.length, 1);
      assert.strictEqual(resAmountOnly[0].id, 's4');
    });

    it('3.5: whitespace and empty search queries return unfiltered active entries', () => {
      const qSpaces = filterReportEntries(
        testEntries,
        { datePreset: 'ALL', entryType: 'ALL', searchQuery: '    ' },
        'CUSTOMER'
      );
      assert.strictEqual(qSpaces.length, testEntries.length);

      const qEmpty = filterReportEntries(
        testEntries,
        { datePreset: 'ALL', entryType: 'ALL', searchQuery: '' },
        'CUSTOMER'
      );
      assert.strictEqual(qEmpty.length, testEntries.length);
    });
  });

  // =========================================================================
  // Vector 4: Multilingual SMS Generator Stress
  // =========================================================================
  describe('Vector 4: Multilingual SMS Generator Stress', () => {
    it('4.1: generates accurate templates across all 4 languages with localized tokens', () => {
      const data = {
        partyName: 'Narayana Murthy',
        amountMinor: 25000,
        entryType: 'YOU_GAVE' as const,
        entryDate: '2026-11-19T00:00:00Z',
        totalBalanceMinor: 25000,
        businessName: 'Apex Traders',
      };

      // English
      const en = buildEntrySmsMessage({ ...data, language: 'English' });
      assert.match(en, /^Hi\. Entry added for Rs -250 on 19 Nov\. Total dues : Rs \+250\./m);
      assert.match(en, /Apex Traders/);

      // Hindi
      const hi = buildEntrySmsMessage({ ...data, language: 'Hindi' });
      assert.match(hi, /^नमस्ते\. 19 Nov को रु -250 की प्रविष्टि जोड़ी गई। कुल बकाया : रु \+250।/m);
      assert.match(hi, /इतिहास देखें:/);
      assert.match(hi, /Apex Traders/);

      // Hinglish
      const hinglish = buildEntrySmsMessage({ ...data, language: 'Hinglish' });
      assert.match(hinglish, /^Hi\. 19 Nov ko Rs -250 ki entry add hui\. Total dues : Rs \+250\./m);
      assert.match(hinglish, /Apex Traders/);

      // Telugu
      const te = buildEntrySmsMessage({ ...data, language: 'Telugu' });
      assert.match(te, /హాయ్, 19 Novన రూ\. -250కి ఎంట్రీ చేయబడింది\./);
      assert.match(te, /పూర్తి బాకీ: రూ\. \+250\./);
      assert.match(te, /Apex Traders/);
    });

    it('4.2: handles case-insensitive language identifiers and unknown language fallback', () => {
      const base = {
        partyName: 'Suresh',
        amountMinor: 10000,
        entryType: 'YOU_GOT' as const,
        entryDate: '2026-11-19T00:00:00Z',
        totalBalanceMinor: 0,
        businessName: 'My Store',
      };

      assert.match(buildEntrySmsMessage({ ...base, language: 'ENGLISH' }), /^Hi\. Entry added/m);
      assert.match(buildEntrySmsMessage({ ...base, language: 'en' }), /^Hi\. Entry added/m);
      assert.match(buildEntrySmsMessage({ ...base, language: 'HINDI' }), /^नमस्ते\./m);
      assert.match(buildEntrySmsMessage({ ...base, language: 'hi' }), /^नमस्ते\./m);
      assert.match(buildEntrySmsMessage({ ...base, language: 'हिन्दी' }), /^नमस्ते\./m);
      assert.match(buildEntrySmsMessage({ ...base, language: 'HINGLISH' }), /^Hi\. 19 Nov ko Rs/m);
      assert.match(buildEntrySmsMessage({ ...base, language: 'TELUGU' }), /హాయ్, 19 Novన/);
      assert.match(buildEntrySmsMessage({ ...base, language: 'te' }), /హాయ్, 19 Novన/);
      assert.match(buildEntrySmsMessage({ ...base, language: 'తెలుగు' }), /హాయ్, 19 Novన/);

      // Unknown language falls back safely to English
      assert.match(buildEntrySmsMessage({ ...base, language: 'kannada' }), /^Hi\. Entry added/m);
      assert.match(buildEntrySmsMessage({ ...base, language: '' }), /^Hi\. Entry added/m);
    });

    it('4.3: handles zero and negative total balance signs', () => {
      const zeroBalance = buildEntrySmsMessage({
        partyName: 'Vijay',
        amountMinor: 5000,
        entryType: 'YOU_GOT',
        entryDate: '2026-11-19T00:00:00Z',
        totalBalanceMinor: 0,
        businessName: 'Store',
        language: 'English',
      });
      assert.match(zeroBalance, /Total dues : Rs \+0\./);

      const negativeBalance = buildEntrySmsMessage({
        partyName: 'Vijay',
        amountMinor: 5000,
        entryType: 'YOU_GOT',
        entryDate: '2026-11-19T00:00:00Z',
        totalBalanceMinor: -15000,
        businessName: 'Store',
        language: 'English',
      });
      assert.match(negativeBalance, /Total dues : Rs -150\./);
    });

    it('4.4: handles extreme party names (5,000 characters, special characters, unicode)', () => {
      const longName = 'A'.repeat(5000);
      const msgLong = buildEntrySmsMessage({
        partyName: longName,
        amountMinor: 1000,
        entryType: 'YOU_GAVE',
        entryDate: '2026-11-19T00:00:00Z',
        totalBalanceMinor: 1000,
        businessName: 'Store',
      });
      assert.ok(msgLong.includes('https://tallylake.com/t/'));

      // Pure Telugu party name falls back to party slug without crashing URL
      const msgTeluguParty = buildEntrySmsMessage({
        partyName: 'రాముడు మరియు లక్ష్మణుడు',
        amountMinor: 1000,
        entryType: 'YOU_GAVE',
        entryDate: '2026-11-19T00:00:00Z',
        totalBalanceMinor: 1000,
        businessName: 'Store',
      });
      assert.ok(msgTeluguParty.includes('https://tallylake.com/t/party'));

      // Empty party name falls back safely
      const msgEmpty = buildEntrySmsMessage({
        partyName: '    ',
        amountMinor: 1000,
        entryType: 'YOU_GAVE',
        entryDate: '2026-11-19T00:00:00Z',
        totalBalanceMinor: 1000,
        businessName: 'Store',
      });
      assert.ok(msgEmpty.includes('https://tallylake.com/t/party'));
    });

    it('4.5: handles invalid entryDate strings in SMS generator gracefully', () => {
      const msgBadDate = buildEntrySmsMessage({
        partyName: 'Customer',
        amountMinor: 1000,
        entryType: 'YOU_GAVE',
        entryDate: 'invalid-date-string',
        totalBalanceMinor: 1000,
        businessName: 'Store',
      });
      assert.doesNotMatch(msgBadDate, /NaN/);
      assert.doesNotMatch(msgBadDate, /undefined/);
    });
  });

  // =========================================================================
  // Vector 5: PDF Statement Generation & XSS Sanitization
  // =========================================================================
  describe('Vector 5: PDF Statement Generation & XSS Sanitization', () => {
    it('5.1: sanitizes malicious HTML/script tags in party and business fields', () => {
      const html = buildStatementHtml({
        businessName: '<script>alert("hacked")</script>',
        party: {
          name: '<img src=x onerror="steal()">',
          phone: '+919999999999',
          partyType: 'CUSTOMER',
        },
        partyType: 'CUSTOMER',
        entries: [
          {
            id: 'e1',
            occurredAt: '2026-11-19T00:00:00Z',
            entryType: 'YOU_GAVE',
            amountMinor: 10000,
            currency: 'INR',
            description: '<b onmouseover="evil()">Special Sale</b>',
            reference: '"><svg onload=alert(1)>',
            status: 'POSTED',
            createdAt: '2026-11-19T00:00:00Z',
            updatedAt: '2026-11-19T00:00:00Z',
            businessId: 'b1',
            customerId: 'c1',
            dueDate: null,
            paymentMethod: null,
            attachmentUri: null,
            reversalOfId: null,
            reversalReason: null,
            createdByUserId: null,
          },
        ],
      });

      assert.doesNotMatch(html, /<script>/i);
      assert.doesNotMatch(html, /<img src=x/i);
      assert.doesNotMatch(html, /<svg onload/i);
      assert.ok(html.includes('&lt;script&gt;'));
      assert.ok(html.includes('&lt;img src=x'));
    });

    it('5.2: generates valid HTML structure for empty statement', () => {
      const html = buildStatementHtml({
        businessName: 'TallyLake Demo',
        party: {
          name: 'Fresh Customer',
          phone: null,
          partyType: 'CUSTOMER',
        },
        partyType: 'CUSTOMER',
        entries: [],
      });

      assert.ok(html.includes('TallyLake Demo'));
      assert.ok(html.includes('Fresh Customer'));
      assert.ok(html.includes('No entries in this period') || html.includes('No. of Entries: 0'));
      assert.ok(html.includes('₹0.00'));
    });

    it('5.3: handles high volume of entries in statement HTML without memory exhaustion', () => {
      const entriesCount = 600;
      const statementEntries: LedgerEntry[] = [];

      for (let i = 0; i < entriesCount; i++) {
        statementEntries.push({
          id: `row-${i}`,
          businessId: 'b1',
          customerId: 'c1',
          entryType: i % 2 === 0 ? 'YOU_GAVE' : 'YOU_GOT',
          amountMinor: 10000,
          currency: 'INR',
          occurredAt: '2026-11-10T10:00:00Z',
          dueDate: null,
          description: `Entry Item #${i}`,
          paymentMethod: null,
          reference: `REF-${i}`,
          attachmentUri: null,
          status: 'POSTED',
          reversalOfId: null,
          reversalReason: null,
          createdByUserId: null,
          createdAt: '2026-11-10T10:00:00Z',
          updatedAt: '2026-11-10T10:00:00Z',
        });
      }

      const html = buildStatementHtml({
        businessName: 'High Volume Corp',
        party: {
          name: 'Major Wholesaler',
          phone: '9876543210',
          partyType: 'CUSTOMER',
        },
        partyType: 'CUSTOMER',
        entries: statementEntries,
      });

      assert.ok(html.length > 50000);
      assert.ok(html.includes('Entry Item #0'));
      assert.ok(html.includes(`Entry Item #${entriesCount - 1}`));
    });
  });

  // =========================================================================
  // Vector 6: Invariant Preservation Across Customer and Supplier Ledgers
  // =========================================================================
  describe('Vector 6: Invariant Preservation', () => {
    it('6.1: Customer vs Supplier opening balance invariants are strictly preserved', () => {
      // Customer with OPENING_BALANCE YOU_GOT (advance)
      const custEntry: LedgerEntry = {
        id: 'c-op',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GOT',
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00Z',
        dueDate: null,
        description: 'Customer advance opening',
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

      const custSummary = calculateReportSummary([custEntry], 'CUSTOMER');
      assert.strictEqual(custSummary.totalDebitMinor, 0);
      assert.strictEqual(custSummary.totalCreditMinor, 50000);
      assert.strictEqual(custSummary.netBalanceMinor, 50000);
      assert.strictEqual(custSummary.balanceLabel, 'You will give');
      assert.strictEqual(custSummary.balanceColorType, 'CREDIT');

      // Supplier with OPENING_BALANCE YOU_GAVE (advance paid to supplier)
      const suppEntry: SupplierLedgerEntry = {
        id: 's-op',
        businessId: 'b1',
        supplierId: 's1',
        entryType: 'OPENING_BALANCE',
        openingBalanceType: 'YOU_GAVE',
        amountMinor: 75000,
        currency: 'INR',
        occurredAt: '2026-11-01T00:00:00Z',
        dueDate: null,
        description: 'Supplier advance opening',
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

      const suppSummary = calculateReportSummary([suppEntry], 'SUPPLIER');
      assert.strictEqual(suppSummary.totalDebitMinor, 75000);
      assert.strictEqual(suppSummary.totalCreditMinor, 0);
      assert.strictEqual(suppSummary.netBalanceMinor, 75000);
      assert.strictEqual(suppSummary.balanceLabel, 'You will get');
      assert.strictEqual(suppSummary.balanceColorType, 'DEBIT');
    });

    it('6.2: Reversal conservation: REVERSED entries are NEVER counted in summary', () => {
      const entriesWithReversals: LedgerEntry[] = [
        {
          id: 'valid-1',
          businessId: 'b1',
          customerId: 'c1',
          entryType: 'YOU_GAVE',
          amountMinor: 10000,
          currency: 'INR',
          occurredAt: '2026-11-01T00:00:00Z',
          dueDate: null,
          description: 'Valid',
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
          id: 'rev-1',
          businessId: 'b1',
          customerId: 'c1',
          entryType: 'YOU_GAVE',
          amountMinor: 99999999,
          currency: 'INR',
          occurredAt: '2026-11-01T00:00:00Z',
          dueDate: null,
          description: 'Reversed mistake',
          paymentMethod: null,
          reference: null,
          attachmentUri: null,
          status: 'REVERSED',
          reversalOfId: null,
          reversalReason: null,
          createdByUserId: null,
          createdAt: '2026-11-01T00:00:00Z',
          updatedAt: '2026-11-01T00:00:00Z',
        },
      ];

      const summary = calculateReportSummary(entriesWithReversals, 'CUSTOMER');
      assert.strictEqual(summary.totalDebitMinor, 10000);
      assert.strictEqual(summary.totalCreditMinor, 0);
      assert.strictEqual(summary.entryCount, 1);
    });
  });
});
