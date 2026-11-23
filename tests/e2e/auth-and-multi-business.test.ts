import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import {
  RequestOtpSchema,
  VerifyOtpSchema,
  SignupSchema,
  CreateBusinessSchema,
  SwitchBusinessSchema,
} from '../../packages/contracts/src';
import { initDatabase, resetDbInstance, getLocalDb } from '../../apps/mobile/src/db/sqlite';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import {
  saveLocalBusinessBook,
  getLocalBusinessBooks,
  createLocalBusinessBook,
  getLocalCustomers,
  saveLocalCustomer,
  saveLocalLedgerEntry,
  getLocalLedger,
  getLocalCashTransactions,
  saveLocalCashTransaction,
  getLocalExpenses,
  saveLocalExpense,
} from '../../apps/mobile/src/db/local-queries';
import { generateUUID } from '../../apps/mobile/src/utils/uuid';

import {
  createOtpProvider,
  BrevoEmailOtpProvider,
  MetaWhatsAppOtpProvider,
  DevMockOtpProvider,
} from '../../apps/api-worker/src/services/otp-provider';

describe('Public Signup & Multi-Business Book Architecture', () => {
  before(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  describe('1. Public Signup & Verification Contracts', () => {
    it('allows open public signup OTP request with just an identifier', () => {
      const parsed = RequestOtpSchema.safeParse({ identifier: '9876543210', purpose: 'SIGNUP' });
      assert.equal(parsed.success, true);
      assert.equal(parsed.data?.identifier, '9876543210');
    });

    it('accepts optional businessName in signup contract for automatic initial book setup', () => {
      const parsed = SignupSchema.safeParse({
        verificationToken: 'token-1234567890',
        name: 'Krishna',
        phone: '9876543210',
        password: 'secret123',
        deviceId: generateUUID(),
        deviceName: 'Android Device',
        businessName: 'HTML Constructions',
      });
      assert.equal(parsed.success, true);
      assert.equal(parsed.data?.businessName, 'HTML Constructions');
    });

    it('validates business creation schema with custom currency and language defaults', () => {
      const bizPayload = {
        name: 'Sri Krishna Foods',
        currency: 'INR',
        defaultLanguage: 'en' as const,
      };
      const parsed = CreateBusinessSchema.safeParse(bizPayload);
      assert.equal(parsed.success, true);
      assert.equal(parsed.data?.name, 'Sri Krishna Foods');
      assert.equal(parsed.data?.currency, 'INR');
    });

    it('validates switch business schema requiring valid UUID', () => {
      const validSwitch = { businessId: generateUUID() };
      assert.equal(SwitchBusinessSchema.safeParse(validSwitch).success, true);

      const invalidSwitch = { businessId: 'not-a-uuid' };
      assert.equal(SwitchBusinessSchema.safeParse(invalidSwitch).success, false);
    });
  });

  describe('2. Multi-Business Books Local Persistence & Switcher Queries', () => {
    const book1Id = generateUUID();
    const book2Id = generateUUID();

    it('creates and saves multiple business books locally', async () => {
      const book1 = await createLocalBusinessBook({
        id: book1Id,
        name: 'HTML Constructions',
        currency: 'INR',
        phone: '9876543210',
      });
      assert.equal(book1.id, book1Id);
      assert.equal(book1.name, 'HTML Constructions');

      const book2 = await createLocalBusinessBook({
        id: book2Id,
        name: 'Sri Krishna Foods',
        currency: 'INR',
        phone: '9876543210',
      });
      assert.equal(book2.id, book2Id);
      assert.equal(book2.name, 'Sri Krishna Foods');

      const allBooks = await getLocalBusinessBooks();
      const b1 = allBooks.find((b) => b.id === book1Id);
      const b2 = allBooks.find((b) => b.id === book2Id);

      assert.ok(b1, 'HTML Constructions book exists locally');
      assert.ok(b2, 'Sri Krishna Foods book exists locally');
      assert.equal(b1.name, 'HTML Constructions');
      assert.equal(b2.name, 'Sri Krishna Foods');
    });

    it('accurately computes dynamic customer counts per business book', async () => {
      // Add 2 customers to Book 1 (HTML Constructions)
      await saveLocalCustomer({
        id: generateUUID(),
        businessId: book1Id,
        name: 'Pavan Builder',
        phone: '9876500001',
      });
      await saveLocalCustomer({
        id: generateUUID(),
        businessId: book1Id,
        name: 'Amma Hardware',
        phone: '9876500002',
      });

      // Add 1 customer to Book 2 (Sri Krishna Foods)
      await saveLocalCustomer({
        id: generateUUID(),
        businessId: book2Id,
        name: 'Mithra Grocery Mart',
        phone: '9876500003',
      });

      const books = await getLocalBusinessBooks();
      const b1 = books.find((b) => b.id === book1Id)!;
      const b2 = books.find((b) => b.id === book2Id)!;

      assert.equal(b1.customerCount, 2, 'Book 1 should have exactly 2 customers');
      assert.equal(b2.customerCount, 1, 'Book 2 should have exactly 1 customer');
    });
  });

  describe('3. Multi-Tenant Ledger, Cashbook & Expense Data Isolation', () => {
    const tenantA = generateUUID();
    const tenantB = generateUUID();

    before(async () => {
      await saveLocalBusinessBook({ id: tenantA, name: 'Khata Alpha' });
      await saveLocalBusinessBook({ id: tenantB, name: 'Khata Beta' });
    });

    it('strictly isolates customers between business books', async () => {
      const custAId = generateUUID();
      const custBId = generateUUID();

      await saveLocalCustomer({
        id: custAId,
        businessId: tenantA,
        name: 'Customer In Alpha',
        phone: '9900000001',
      });

      await saveLocalCustomer({
        id: custBId,
        businessId: tenantB,
        name: 'Customer In Beta',
        phone: '9900000002',
      });

      const alphaCustomers = await getLocalCustomers(tenantA);
      const betaCustomers = await getLocalCustomers(tenantB);

      assert.equal(
        alphaCustomers.some((c) => c.id === custAId),
        true
      );
      assert.equal(
        alphaCustomers.some((c) => c.id === custBId),
        false
      );

      assert.equal(
        betaCustomers.some((c) => c.id === custBId),
        true
      );
      assert.equal(
        betaCustomers.some((c) => c.id === custAId),
        false
      );
    });

    it('strictly isolates ledger transactions between business books', async () => {
      const custA = generateUUID();
      await saveLocalCustomer({
        id: custA,
        businessId: tenantA,
        name: 'Alpha Party',
      });

      const entryAId = generateUUID();
      await saveLocalLedgerEntry({
        id: entryAId,
        businessId: tenantA,
        customerId: custA,
        entryType: 'YOU_GAVE',
        amountMinor: 50000,
        description: 'Alpha Cement Supply',
        occurredAt: new Date().toISOString(),
      });

      const alphaEntries = await getLocalLedger(custA, tenantA);
      assert.equal(alphaEntries.length, 1);
      assert.equal(alphaEntries[0]?.id, entryAId);

      // Attempting to query with tenantB should return 0 entries
      const crossTenantEntries = await getLocalLedger(custA, tenantB);
      assert.equal(crossTenantEntries.length, 0);
    });

    it('strictly isolates cashbook transactions between business books', async () => {
      const txAId = generateUUID();
      await saveLocalCashTransaction({
        id: txAId,
        businessId: tenantA,
        type: 'IN',
        amountMinor: 10000,
        category: 'Sales',
        contactName: 'Cash Sale',
        notes: 'Alpha Cash In',
        occurredAt: new Date().toISOString(),
      });

      const txBId = generateUUID();
      await saveLocalCashTransaction({
        id: txBId,
        businessId: tenantB,
        type: 'OUT',
        amountMinor: 3000,
        category: 'Purchase',
        contactName: 'Wholesaler',
        notes: 'Beta Cash Out',
        occurredAt: new Date().toISOString(),
      });

      const alphaCash = await getLocalCashTransactions(tenantA);
      const betaCash = await getLocalCashTransactions(tenantB);

      assert.equal(
        alphaCash.some((c) => c.id === txAId),
        true
      );
      assert.equal(
        alphaCash.some((c) => c.id === txBId),
        false
      );

      assert.equal(
        betaCash.some((c) => c.id === txBId),
        true
      );
      assert.equal(
        betaCash.some((c) => c.id === txAId),
        false
      );
    });

    it('strictly isolates expenses between business books', async () => {
      const expAId = generateUUID();
      await saveLocalExpense({
        id: expAId,
        businessId: tenantA,
        category: 'Logistics',
        amountMinor: 45000,
        description: 'Alpha Truck Fuel',
        paymentMethod: 'CASH',
        expenseDate: new Date().toISOString(),
      });

      const expBId = generateUUID();
      await saveLocalExpense({
        id: expBId,
        businessId: tenantB,
        category: 'Packaging',
        amountMinor: 12000,
        description: 'Beta Food Boxes',
        paymentMethod: 'BANK_TRANSFER',
        expenseDate: new Date().toISOString(),
      });

      const alphaExpenses = await getLocalExpenses(tenantA);
      const betaExpenses = await getLocalExpenses(tenantB);

      assert.equal(
        alphaExpenses.some((e) => e.id === expAId),
        true
      );
      assert.equal(
        alphaExpenses.some((e) => e.id === expBId),
        false
      );

      assert.equal(
        betaExpenses.some((e) => e.id === expBId),
        true
      );
      assert.equal(
        betaExpenses.some((e) => e.id === expAId),
        false
      );
    });
  });

  describe('4. Auth OTP Channel Toggling & Providers', () => {
    it('creates BrevoEmailOtpProvider when AUTH_OTP_CHANNEL is EMAIL and key is present', () => {
      const provider = createOtpProvider({
        AUTH_OTP_CHANNEL: 'EMAIL',
        BREVO_API_KEY: 'test-brevo-key',
        BREVO_SENDER_EMAIL: 'test@tallylake.com',
        BREVO_SENDER_NAME: 'TallyLake',
      });
      assert.equal(provider instanceof BrevoEmailOtpProvider, true);
      assert.equal(provider.channel, 'EMAIL');
    });

    it('defaults to MetaWhatsAppOtpProvider when channel is WHATSAPP and credentials present', () => {
      const provider = createOtpProvider({
        AUTH_OTP_CHANNEL: 'WHATSAPP',
        META_WHATSAPP_PHONE_NUMBER_ID: '12345',
        META_WHATSAPP_ACCESS_TOKEN: 'valid-token',
      });
      assert.equal(provider instanceof MetaWhatsAppOtpProvider, true);
      assert.equal(provider.channel, 'WHATSAPP');
    });

    it('falls back to DevMockOtpProvider when credentials not present', () => {
      const provider = createOtpProvider({});
      assert.equal(provider instanceof DevMockOtpProvider, true);
      assert.equal(provider.channel, 'DEV');
    });

    it('accepts valid email address in RequestOtpSchema', () => {
      const parsed = RequestOtpSchema.safeParse({
        identifier: 'user@example.com',
        purpose: 'RESET_PASSWORD',
      });
      assert.equal(parsed.success, true);
      assert.equal(parsed.data?.identifier, 'user@example.com');
    });

    it('accepts valid email address in VerifyOtpSchema', () => {
      const parsed = VerifyOtpSchema.safeParse({
        identifier: 'user@example.com',
        purpose: 'SIGNUP',
        otp: '654321',
      });
      assert.equal(parsed.success, true);
      assert.equal(parsed.data?.identifier, 'user@example.com');
    });
  });
});
