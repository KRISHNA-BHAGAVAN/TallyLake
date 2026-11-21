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
} from '../../apps/mobile/src/services/sms';
import {
  toDateString,
  getDateRangeForPreset,
  filterReportEntries,
  calculateReportSummary,
  buildEntrySmsMessage,
  formatINR,
} from '../../packages/core/src';
import { getLocalDb } from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  saveLocalLedgerEntry,
  getLocalCustomerById,
  updateCustomerProfile,
} from '../../apps/mobile/src/db/local-queries';
import { generateUUID } from '../../apps/mobile/src/utils/uuid';
import type { Customer, LedgerEntry, SupplierLedgerEntry } from '../../packages/contracts/src';

describe('Milestone M11: Feature F43 — Report Options & Filters Engine', () => {
  it('filters customer entries by single date preset and excludes reversed entries', () => {
    const entries: LedgerEntry[] = [
      {
        id: 'e1',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 100000,
        currency: 'INR',
        occurredAt: '2026-11-09T08:00:00Z',
        dueDate: null,
        description: 'Groceries order',
        paymentMethod: null,
        reference: 'BILL-101',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-09T08:00:00Z',
        updatedAt: '2026-11-09T08:00:00Z',
      },
      {
        id: 'e2',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: '2026-11-09T09:00:00Z',
        dueDate: null,
        description: 'Reversed mistake',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'REVERSED',
        reversalOfId: null,
        reversalReason: 'Duplicate',
        createdByUserId: null,
        createdAt: '2026-11-09T09:00:00Z',
        updatedAt: '2026-11-09T09:00:00Z',
      },
      {
        id: 'e3',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GOT',
        amountMinor: 12000,
        currency: 'INR',
        occurredAt: '2026-11-09T15:00:00Z',
        dueDate: null,
        description: 'Cash received',
        paymentMethod: 'CASH',
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-09T15:00:00Z',
        updatedAt: '2026-11-09T15:00:00Z',
      },
      {
        id: 'e4',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 75000,
        currency: 'INR',
        occurredAt: '2026-10-15T12:00:00Z',
        dueDate: null,
        description: 'Old transaction',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-10-15T12:00:00Z',
        updatedAt: '2026-10-15T12:00:00Z',
      },
    ];

    // Filter for 2026-11-09
    const filtered = filterReportEntries(
      entries,
      {
        datePreset: 'SINGLE_DATE',
        startDate: '2026-11-09',
        endDate: '2026-11-09',
        entryType: 'ALL',
      },
      'CUSTOMER'
    );

    assert.equal(filtered.length, 2);
    assert.deepEqual(
      filtered.map((e) => e.id),
      ['e1', 'e3']
    );

    // Summary calculation
    const summary = calculateReportSummary(filtered, 'CUSTOMER');
    assert.equal(summary.totalDebitMinor, 100000);
    assert.equal(summary.totalCreditMinor, 12000);
    assert.equal(summary.netBalanceMinor, 88000);
    assert.equal(summary.entryCount, 2);
    assert.equal(summary.balanceLabel, 'You will get');
    assert.equal(summary.balanceColorType, 'DEBIT');
  });

  it('filters entries by search query matching description and reference', () => {
    const entries: LedgerEntry[] = [
      {
        id: '1',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GAVE',
        amountMinor: 35000,
        currency: 'INR',
        occurredAt: '2026-11-10T10:00:00Z',
        dueDate: null,
        description: 'Rice Bag 25kg',
        paymentMethod: null,
        reference: 'BILL-009',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-10T10:00:00Z',
        updatedAt: '2026-11-10T10:00:00Z',
      },
      {
        id: '2',
        businessId: 'b1',
        customerId: 'c1',
        entryType: 'YOU_GOT',
        amountMinor: 35000,
        currency: 'INR',
        occurredAt: '2026-11-10T11:00:00Z',
        dueDate: null,
        description: 'Wheat Flour',
        paymentMethod: null,
        reference: 'UPI-771',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-11-10T11:00:00Z',
        updatedAt: '2026-11-10T11:00:00Z',
      },
    ];

    const riceResults = filterReportEntries(
      entries,
      { datePreset: 'ALL', entryType: 'ALL', searchQuery: 'rice' },
      'CUSTOMER'
    );
    assert.equal(riceResults.length, 1);
    assert.equal(riceResults[0]?.id, '1');

    const upiResults = filterReportEntries(
      entries,
      { datePreset: 'ALL', entryType: 'ALL', searchQuery: 'UPI-771' },
      'CUSTOMER'
    );
    assert.equal(upiResults.length, 1);
    assert.equal(upiResults[0]?.id, '2');
  });
});

describe('Milestone M11: Feature F44 — Enhanced Printable PDF Statement', () => {
  afterEach(() => {
    resetMockPdfService();
  });

  it('generates HTML structure matching PDF_report.jpeg with 4 summary metric boxes', () => {
    const html = buildStatementHtml({
      businessName: 'Sri Krishna Foods',
      business: {
        name: 'Sri Krishna Foods',
        phone: '+91-9606800800',
      },
      party: {
        id: 'p1',
        name: 'Akhilesh',
        phone: '+91 98765 43210',
        partyType: 'SUPPLIER',
      },
      partyType: 'SUPPLIER',
      dateRangeLabel: '(09 Nov 2026 - 09 Nov 2026)',
      entries: [
        {
          id: '1',
          date: '2026-11-09T08:00:00Z',
          formattedDate: '09 Nov',
          details: 'Advance Payment',
          debitMinor: 100000, // ₹1,000.00
          creditMinor: 0,
          runningBalanceMinor: 100000,
          balanceSuffix: 'Dr',
        },
        {
          id: '2',
          date: '2026-11-09T14:00:00Z',
          formattedDate: '09 Nov',
          details: 'Goods Received',
          debitMinor: 0,
          creditMinor: 12000, // ₹120.00
          runningBalanceMinor: 88000,
          balanceSuffix: 'Dr',
        },
      ],
      summary: {
        totalDebitMinor: 100000,
        totalCreditMinor: 12000,
        netBalanceMinor: 88000,
        entryCount: 2,
        balanceLabel: 'Akhilesh will give',
        balanceColorType: 'DEBIT',
      },
    });

    // 1. Check Top Navy Banner & App Branding
    assert.match(html, /class="top-banner"/);
    assert.match(html, /Sri Krishna Foods/);
    assert.match(html, /TallyLake/);

    // 2. Check Statement Header & Date Range
    assert.match(html, /Akhilesh Statement/);
    assert.match(html, /Phone Number: \+91 98765 43210/);
    assert.match(html, /\(09 Nov 2026 - 09 Nov 2026\)/);

    // 3. Check 4 Summary Metric Cells
    assert.match(html, /class="summary-card-container/);
    assert.match(html, /Opening Balance/);
    assert.match(html, /Total Debit\(-\)/);
    assert.match(html, /Total Credit\(\+\)/);
    assert.match(html, /Net Balance/);
    assert.match(html, /1,000\.00/);
    assert.match(html, /120\.00/);
    assert.match(html, /880\.00 Dr/);

    // 4. Check Table Headers & Entries
    assert.match(html, /No\. of Entries: 2/);
    assert.match(html, /class="col-debit align-right">Debit\(-\)/);
    assert.match(html, /class="col-credit align-right">Credit\(\+\)/);
    assert.match(html, /Advance Payment/);
    assert.match(html, /Goods Received/);

    // 5. Check Grand Total Row
    assert.match(html, /class="grand-total-row"/);
    assert.match(html, /Grand Total/);

    // 6. Check Page indicator & Bottom Footer Banner
    assert.match(html, /Page 1 of 1/);
    assert.match(html, /class="bottom-banner"/);
    assert.match(html, /Help: \+91-9606800800/);
  });

  it('generates simulated PDF in headless Node.js test environment safely', async () => {
    const uri = await generatePartyStatementPdf({
      party: { name: 'Ramesh', phone: '9876543210', partyType: 'CUSTOMER' },
      partyType: 'CUSTOMER',
      entries: [],
    });

    assert.ok(uri.startsWith('file:///simulated/statements/statement_'));
    assert.ok(uri.endsWith('.pdf'));
  });

  it('supports mock PDF generator injection and custom sharing', async () => {
    let mockCalled = false;
    setMockPdfGenerator(async ({ html }) => {
      mockCalled = true;
      assert.match(html, /Gita Enterprises/);
      return { uri: 'file:///custom/test.pdf', numberOfPages: 1 };
    });

    let sharedUri = '';
    setMockSharingFunction(async (uri) => {
      sharedUri = uri;
      return true;
    });

    const uri = await generatePartyStatementPdf({
      party: { name: 'Gita Enterprises', partyType: 'CUSTOMER' },
      partyType: 'CUSTOMER',
      entries: [],
    });

    assert.equal(mockCalled, true);
    assert.equal(uri, 'file:///custom/test.pdf');

    const shared = await sharePartyStatementPdf(uri, 'Gita Statement');
    assert.equal(shared, true);
    assert.equal(sharedUri, 'file:///custom/test.pdf');
  });

  it('escapes HTML characters safely in statement generation', () => {
    assert.equal(
      escapeHtml('<script>alert("xss")</script>'),
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
    );
    assert.equal(escapeHtml('Tom & Jerry'), 'Tom &amp; Jerry');
  });

  it('formats minor paise to standard Indian rupee currency strings', () => {
    assert.equal(formatAmount(100000), '1,000.00');
    assert.equal(formatAmount(12000), '120.00');
    assert.equal(formatAmount(0), '0.00');
  });
});

describe('Milestone M11: Feature F45 & F46 — Free SIM SMS Service & Settings Persistence', () => {
  beforeEach(async () => {
    resetMockSmsService();
  });

  afterEach(() => {
    resetMockSmsService();
  });

  it('validates Indian party phone numbers correctly', () => {
    const valid = validatePartyPhone('+919876543210');
    assert.equal(valid.valid, true);
    assert.equal(valid.normalized, '+919876543210');

    const validRaw = validatePartyPhone('9876543210');
    assert.equal(validRaw.valid, true);
    assert.equal(validRaw.normalized, '+919876543210');

    const missing = validatePartyPhone('');
    assert.equal(missing.valid, false);

    const invalid = validatePartyPhone('12345');
    assert.equal(invalid.valid, false);
  });

  it('persists and retrieves global SMS settings in local_settings SQLite table', async () => {
    const db = await getLocalDb();

    // Save custom settings
    await saveSmsSettings(
      {
        globalFreeSmsEnabled: true,
        preferredSimSlot: 2,
        defaultLanguage: 'Telugu',
        autoPromptEnabled: false,
        sim1Carrier: 'Sim 1 (JIO 4G)',
        sim2Carrier: 'Sim 2 (Airtel 4G)',
      },
      db
    );

    const retrieved = await getSmsSettings(db);
    assert.equal(retrieved.globalFreeSmsEnabled, true);
    assert.equal(retrieved.preferredSimSlot, 2);
    assert.equal(retrieved.defaultLanguage, 'Telugu');
    assert.equal(retrieved.autoPromptEnabled, false);
    assert.equal(retrieved.sim2Carrier, 'Sim 2 (Airtel 4G)');

    // Toggle SIM slot to 1
    await saveSmsSettings({ preferredSimSlot: 1 }, db);
    const updated = await getSmsSettings(db);
    assert.equal(updated.preferredSimSlot, 1);
  });

  it('builds transaction SMS URL with encoded body', () => {
    const url = buildTransactionSmsUrl('+919876543210', 'Entry added: Rs 500');
    assert.equal(url, 'sms:+919876543210?body=Entry%20added%3A%20Rs%20500');
  });

  it('dispatches transaction SMS via mock dispatcher and captures payload', async () => {
    let captured: any = null;
    setMockSmsDispatcher(async (params) => {
      captured = params;
      return { success: true };
    });

    const res = await dispatchTransactionSms({
      phone: '9876543210',
      message: 'Test message for Ramesh',
      simSlot: 1,
    });

    assert.equal(res.success, true);
    assert.equal(captured.phone, '+919876543210');
    assert.equal(captured.message, 'Test message for Ramesh');
    assert.equal(captured.simSlot, 1);
  });

  it('promptAndDispatchEntrySms respects customer smsEnabled preference', async () => {
    let dispatched = false;
    setMockSmsDispatcher(async () => {
      dispatched = true;
      return { success: true };
    });

    // Customer with SMS disabled
    const resultDisabled = await promptAndDispatchEntrySms({
      customer: {
        id: 'c1',
        name: 'Ramesh',
        phone: '9876543210',
        smsEnabled: false,
      },
      entryType: 'YOU_GAVE',
      amountMinor: 10000,
      entryDate: '2026-11-19T10:00:00Z',
      totalBalanceMinor: 10000,
      businessName: 'Sri Krishna Foods',
    });

    assert.equal(resultDisabled, false);
    assert.equal(dispatched, false);
  });

  it('promptAndDispatchEntrySms triggers dispatch when confirmed by user prompt', async () => {
    let dispatchedPayload: any = null;
    setMockSmsDispatcher(async (p) => {
      dispatchedPayload = p;
      return { success: true };
    });

    setMockPromptResolver(async () => true);

    const result = await promptAndDispatchEntrySms({
      customer: {
        id: 'c2',
        name: 'Suresh',
        phone: '9876543210',
        smsEnabled: true,
        smsLanguage: 'Hindi',
      },
      entryType: 'YOU_GAVE',
      amountMinor: 25000, // 250 INR
      entryDate: '2026-11-19T10:00:00Z',
      totalBalanceMinor: 25000,
      businessName: 'Sri Krishna Foods',
    });

    assert.equal(result, true);
    assert.ok(dispatchedPayload !== null);
    assert.equal(dispatchedPayload.phone, '+919876543210');
    assert.match(dispatchedPayload.message, /नमस्ते/);
  });
});

describe('Milestone M11: Feature F47 — Customer Profile SMS Settings SQLite Mutation', () => {
  it('updates and persists customer smsEnabled and smsLanguage in SQLite', async () => {
    const db = await getLocalDb();
    const customerId = generateUUID();

    const customer: Customer = {
      id: customerId,
      businessId: '00000000-0000-0000-0000-000000000001',
      name: 'Priya Sharma',
      phone: '9876543210',
      address: null,
      email: null,
      notes: null,
      parentCustomerId: null,
      openingBalanceType: 'YOU_GAVE',
      buildingNumber: null,
      areaLocality: null,
      pincode: null,
      city: null,
      state: null,
      shippingSameAsBilling: true,
      shippingAddress: null,
      gstin: null,
      photoUri: null,
      smsLanguage: 'English',
      smsEnabled: true,
      isArchived: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await saveLocalCustomer(db, customer);

    // Initial check
    const fetched = await getLocalCustomerById(db, customerId);
    assert.equal(fetched?.smsEnabled, true);
    assert.equal(fetched?.smsLanguage, 'English');

    // Mutate to Telugu and disable SMS
    await updateCustomerProfile(db, customerId, {
      smsEnabled: false,
      smsLanguage: 'Telugu',
    });

    const updated = await getLocalCustomerById(db, customerId);
    assert.equal(updated?.smsEnabled, false);
    assert.equal(updated?.smsLanguage, 'Telugu');

    // Re-enable SMS and switch to Hindi
    await updateCustomerProfile(db, customerId, {
      smsEnabled: true,
      smsLanguage: 'Hindi',
    });

    const finalCust = await getLocalCustomerById(db, customerId);
    assert.equal(finalCust?.smsEnabled, true);
    assert.equal(finalCust?.smsLanguage, 'Hindi');
  });
});
