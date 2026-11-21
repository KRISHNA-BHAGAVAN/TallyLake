import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import {
  initDatabase,
  resetDbInstance,
  getLocalDb,
  getPendingOutbox,
} from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  getLocalCustomers,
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
  formatRelativeRecency,
  calculateSupplierRunningBalances,
  formatINR,
} from '../../packages/core/src';
import { validateSupplierForm } from '../../apps/mobile/src/utils/validation';
import type { Supplier, SupplierLedgerEntry } from '../../packages/contracts/src';

describe('Milestone M9: Features F35, F36, F37, F38, F39 — Parties View, Dual Navigation & Inside Supplier Screen', () => {
  const rootDir = process.cwd();
  const businessId = '99999999-9999-4999-9999-999999999999';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  // =========================================================================
  // Suite 1: File Existence & Design System Token Invariants
  // =========================================================================
  describe('Suite 1: Static Files & Design System Token Invariants', () => {
    const filesToCheck = [
      'apps/mobile/src/app/(tabs)/customers/index.tsx',
      'apps/mobile/src/components/SupplierCard.tsx',
      'apps/mobile/src/app/(tabs)/suppliers/create.tsx',
      'apps/mobile/src/app/(tabs)/suppliers/[id].tsx',
      'apps/mobile/src/app/(tabs)/suppliers/[id]/transaction.tsx',
      'apps/mobile/src/app/(tabs)/suppliers/[id]/profile.tsx',
    ];

    it('verifies all M9 files exist on filesystem', () => {
      for (const relPath of filesToCheck) {
        const fullPath = path.join(rootDir, relPath);
        assert.ok(fs.existsSync(fullPath), `Expected file to exist: ${relPath}`);
      }
    });

    it('enforces 0 occurrences of sub-12px font sizes in all M9 UI components and screens', () => {
      for (const relPath of filesToCheck) {
        const content = fs.readFileSync(path.join(rootDir, relPath), 'utf8');
        const sub12Matches = content.match(/fontSize:\s*([0-9]|1[01])\b/g);
        assert.strictEqual(
          sub12Matches,
          null,
          `Found sub-12px font sizes in ${relPath}: ${sub12Matches?.join(', ')}`
        );
      }
    });

    it('verifies all M9 screens integrate useSafeAreaInsets for dynamic safe area handling', () => {
      const screens = [
        'apps/mobile/src/app/(tabs)/customers/index.tsx',
        'apps/mobile/src/app/(tabs)/suppliers/create.tsx',
        'apps/mobile/src/app/(tabs)/suppliers/[id].tsx',
        'apps/mobile/src/app/(tabs)/suppliers/[id]/transaction.tsx',
        'apps/mobile/src/app/(tabs)/suppliers/[id]/profile.tsx',
      ];

      for (const relPath of screens) {
        const content = fs.readFileSync(path.join(rootDir, relPath), 'utf8');
        assert.ok(
          content.includes('useSafeAreaInsets'),
          `Screen ${relPath} must utilize useSafeAreaInsets for Android edge-to-edge layout`
        );
      }
    });

    it('verifies tabs layout registers hidden routes for suppliers child views', () => {
      const layoutPath = path.join(rootDir, 'apps/mobile/src/app/(tabs)/_layout.tsx');
      const content = fs.readFileSync(layoutPath, 'utf8');
      assert.ok(
        content.includes('suppliers/create') && content.includes('href: null'),
        '_layout.tsx must register suppliers/create with href: null'
      );
      assert.ok(
        content.includes('suppliers/[id]') && content.includes('href: null'),
        '_layout.tsx must register suppliers/[id] with href: null'
      );
      assert.ok(
        content.includes('suppliers/[id]/transaction') && content.includes('href: null'),
        '_layout.tsx must register suppliers/[id]/transaction with href: null'
      );
      assert.ok(
        content.includes('suppliers/[id]/profile') && content.includes('href: null'),
        '_layout.tsx must register suppliers/[id]/profile with href: null'
      );
    });
  });

  // =========================================================================
  // Suite 2: Feature F35 — Parties View Dual Segmented Navigation
  // =========================================================================
  describe('Suite 2: Feature F35 — Dual Segmented Tab Navigation & FAB', () => {
    it('verifies customers/index.tsx contains tab segments for CUSTOMERS and SUPPLIERS with counts', () => {
      const indexPath = path.join(rootDir, 'apps/mobile/src/app/(tabs)/customers/index.tsx');
      const content = fs.readFileSync(indexPath, 'utf8');

      assert.ok(
        content.includes('activeTab') &&
          content.includes("'CUSTOMERS'") &&
          content.includes("'SUPPLIERS'"),
        'customers/index.tsx must manage activeTab state between CUSTOMERS and SUPPLIERS'
      );
      assert.ok(
        content.includes('customers.length') && content.includes('suppliers.length'),
        'Segment tabs must display party counts for both customers and suppliers'
      );
    });

    it('verifies dynamic sticky FAB switches between "+ ADD CUSTOMER" and "+ ADD SUPPLIER"', () => {
      const indexPath = path.join(rootDir, 'apps/mobile/src/app/(tabs)/customers/index.tsx');
      const content = fs.readFileSync(indexPath, 'utf8');

      assert.ok(
        content.includes('+ ADD CUSTOMER'),
        'customers/index.tsx must have + ADD CUSTOMER button label'
      );
      assert.ok(
        content.includes('+ ADD SUPPLIER'),
        'customers/index.tsx must have + ADD SUPPLIER button label'
      );
      assert.ok(
        content.includes('/suppliers/create'),
        'Adding supplier must navigate to /suppliers/create'
      );
      assert.ok(
        content.includes('/customers/create'),
        'Adding customer must navigate to /customers/create'
      );
    });
  });

  // =========================================================================
  // Suite 3: Feature F36 — Dual Net Balance Aggregate Summary Card
  // =========================================================================
  describe('Suite 3: Feature F36 — Dual Net Balance Aggregate Summary Card', () => {
    it('calculates customer aggregate summary correctly with mixed receivables and advances', () => {
      const customers = [
        { netBalanceMinor: 250000, balanceType: 'RECEIVABLE' as const }, // ₹2,500 You'll Get
        { netBalanceMinor: 150000, balanceType: 'RECEIVABLE' as const }, // ₹1,500 You'll Get
        { netBalanceMinor: -80000, balanceType: 'ADVANCE' as const }, // ₹800 You'll Give
        { netBalanceMinor: 0, balanceType: 'SETTLED' as const },
      ];

      const summary = calculateCustomersAggregateSummary(customers);
      assert.strictEqual(summary.totalYouWillGetMinor, 400000); // ₹4,000
      assert.strictEqual(summary.totalYouWillGiveMinor, 80000); // ₹800
      assert.strictEqual(summary.netReceivableMinor, 320000); // ₹3,200
    });

    it('calculates supplier aggregate summary correctly matching suppliers_view.jpeg', () => {
      const suppliers = [
        { netBalanceMinor: 550000, balanceType: 'PAYABLE' as const }, // ₹5,500 You'll Give
        { netBalanceMinor: 200000, balanceType: 'PAYABLE' as const }, // ₹2,000 You'll Give
        { netBalanceMinor: -100000, balanceType: 'ADVANCE' as const }, // ₹1,000 You'll Get
        { netBalanceMinor: 0, balanceType: 'SETTLED' as const },
      ];

      const summary = calculateSuppliersAggregateSummary(suppliers);
      assert.strictEqual(summary.totalYouWillGiveMinor, 750000); // ₹7,500
      assert.strictEqual(summary.totalYouWillGetMinor, 100000); // ₹1,000
      assert.strictEqual(summary.netPayableMinor, 650000); // ₹6,500
    });

    it('verifies parties view includes "VIEW REPORT >" button navigating to /more/reports', () => {
      const indexPath = path.join(rootDir, 'apps/mobile/src/app/(tabs)/customers/index.tsx');
      const content = fs.readFileSync(indexPath, 'utf8');

      assert.ok(
        content.includes('VIEW REPORT') && content.includes('/more/reports'),
        'Summary card must contain VIEW REPORT link navigating to /more/reports'
      );
    });
  });

  // =========================================================================
  // Suite 4: Feature F37 — Search, Filter Bottom Sheet & Cashbook Shortcut
  // =========================================================================
  describe('Suite 4: Feature F37 — Search, Filter Modal & Cashbook Shortcut', () => {
    it('verifies search bar and filter criteria modal implementation', () => {
      const indexPath = path.join(rootDir, 'apps/mobile/src/app/(tabs)/customers/index.tsx');
      const content = fs.readFileSync(indexPath, 'utf8');

      assert.ok(
        content.includes('search') && content.includes('filterModalVisible'),
        'Parties view must support search and filter modal visibility'
      );
      assert.ok(
        content.includes('RECENT') &&
          content.includes('NAME') &&
          content.includes('HIGHEST_AMOUNT') &&
          content.includes('PENDING_FIRST'),
        'Filter modal must support RECENT, NAME, HIGHEST_AMOUNT, and PENDING_FIRST options'
      );
    });

    it('verifies daily cashbook shortcut card navigates to /more/cashbook', () => {
      const indexPath = path.join(rootDir, 'apps/mobile/src/app/(tabs)/customers/index.tsx');
      const content = fs.readFileSync(indexPath, 'utf8');

      assert.ok(
        content.includes('Track daily cash in/out') || content.includes('/more/cashbook'),
        'Parties view must display cashbook shortcut card navigating to /more/cashbook'
      );
    });

    it('verifies relative recency formatting across various day horizons', () => {
      const now = new Date();
      const formatDaysAgo = (days: number) => {
        const d = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
        return formatRelativeRecency(d.toISOString());
      };

      assert.strictEqual(formatDaysAgo(0), 'Today');
      assert.strictEqual(formatDaysAgo(1), 'Yesterday');
      assert.strictEqual(formatDaysAgo(9), '9 days ago');
      assert.strictEqual(formatDaysAgo(10), '10 days ago');
      assert.strictEqual(formatDaysAgo(12), '12 days ago');
      assert.strictEqual(formatDaysAgo(13), '13 days ago');
      assert.strictEqual(formatDaysAgo(14), '2 weeks ago');
      assert.strictEqual(formatDaysAgo(28), '4 weeks ago');
    });
  });

  // =========================================================================
  // Suite 5: Feature F38 — SupplierCard & Add Supplier Screen
  // =========================================================================
  describe('Suite 5: Feature F38 — SupplierCard & Add Supplier Screen', () => {
    it('validates supplier input form fields with Indian normalization and GSTIN', () => {
      // 1. Valid Supplier
      const validRes = validateSupplierForm({
        name: 'ABC Wholesale Traders',
        phone: '9876543210',
        gstin: '29ABCDE1234F1Z5',
        openingBalance: '5000',
        openingBalanceType: 'YOU_GOT',
      });
      assert.strictEqual(validRes.valid, true);
      assert.strictEqual(validRes.normalizedPhone, '+919876543210');
      assert.strictEqual(validRes.openingBalanceMinor, 500000);

      // 2. Empty Name
      const invalidNameRes = validateSupplierForm({
        name: '   ',
        phone: '9876543210',
      });
      assert.strictEqual(invalidNameRes.valid, false);
      assert.ok(invalidNameRes.errors.name);

      // 3. Invalid GSTIN (not 15 characters)
      const invalidGstinRes = validateSupplierForm({
        name: 'XYZ Mill',
        phone: '9876543210',
        gstin: 'INVALIDGST',
      });
      assert.strictEqual(invalidGstinRes.valid, false);
      assert.ok(invalidGstinRes.errors.gstin);

      // 4. Invalid Phone Number
      const invalidPhoneRes = validateSupplierForm({
        name: 'XYZ Mill',
        phone: '12345',
      });
      assert.strictEqual(invalidPhoneRes.valid, false);
      assert.ok(invalidPhoneRes.errors.phone);
    });

    it('persists supplier and automatically inserts opening balance entry when specified', async () => {
      const supplierId = '11111111-aaaa-4111-8111-111111111111';
      const now = new Date().toISOString();

      const supplier: Supplier = {
        id: supplierId,
        businessId,
        name: 'Sri Lakshmi Fabrics',
        phone: '+919988776655',
        address: 'Main Bazaar, Surat',
        email: null,
        gstin: '24AAAAA0000A1Z5',
        notes: 'Fabric supplier',
        openingBalanceMinor: 450000,
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        createdAt: now,
        updatedAt: now,
      };

      await saveLocalSupplier(supplier, 450000, 'YOU_GOT');

      // Verify supplier was saved
      const saved = await getLocalSupplierById(supplierId);
      assert.ok(saved);
      assert.strictEqual(saved.name, 'Sri Lakshmi Fabrics');
      assert.strictEqual(saved.openingBalanceMinor, 450000);
      assert.strictEqual(saved.openingBalanceType, 'YOU_GOT');

      // Verify ledger entries include opening balance
      const ledgerEntries = await getLocalSupplierLedgerWithRunningBalances(supplierId);
      assert.strictEqual(ledgerEntries.length, 1);
      assert.strictEqual(ledgerEntries[0].entryType, 'OPENING_BALANCE');
      assert.strictEqual(ledgerEntries[0].amountMinor, 450000);
      const balance = calculateSupplierBalance(ledgerEntries);
      assert.strictEqual(balance.netBalanceMinor, 450000);
      assert.strictEqual(balance.balanceType, 'PAYABLE');

      // Verify Outbox has insertion queued
      const outbox = await getPendingOutbox();
      assert.ok(
        outbox.some((o) => o.entity_type === 'SUPPLIER' && o.entity_id === supplierId),
        'Supplier creation must be enqueued into outbox'
      );
    });

    it('verifies SupplierCard visual elements match suppliers_view.jpeg', () => {
      const cardPath = path.join(rootDir, 'apps/mobile/src/components/SupplierCard.tsx');
      const content = fs.readFileSync(cardPath, 'utf8');

      assert.ok(content.includes('SupplierCardProps'), 'Must export SupplierCardProps');
      assert.ok(
        content.includes('formatRelativeRecency'),
        'Must display formatted recency timestamp'
      );
      assert.ok(
        content.includes('colors.statusDebit') && content.includes('colors.statusCredit'),
        'Must color amount Red for payable and Green for advance'
      );
      assert.ok(content.includes('onPress'), 'SupplierCard must accept onPress handler');

      const partiesPath = path.join(rootDir, 'apps/mobile/src/app/(tabs)/customers/index.tsx');
      const partiesContent = fs.readFileSync(partiesPath, 'utf8');
      assert.ok(
        partiesContent.includes('/suppliers/') || partiesContent.includes('SupplierCard'),
        'Parties view must render SupplierCard and link to /suppliers/[id]'
      );
    });
  });

  // =========================================================================
  // Suite 6: Feature F39 — Inside Supplier Screen, Actions & Reversals
  // =========================================================================
  describe('Suite 6: Feature F39 — Inside Supplier Ledger Screen & Operations', () => {
    it('reproduces Inside_Supplier.jpeg double-entry flow and running balance calculation', async () => {
      const supplierId = '22222222-bbbb-4222-8222-222222222222';
      const now = new Date().toISOString();

      const supplier: Supplier = {
        id: supplierId,
        businessId,
        name: 'Venkateswara Agencies',
        phone: '+919123456789',
        address: 'Shop 14, APMC Yard',
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 0,
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        createdAt: now,
        updatedAt: now,
      };

      await saveLocalSupplier(supplier);

      // Entry 1: Paid advance of ₹10,000 (YOU_GAVE) on 10 Oct 2026
      const entry1Id = 'entry-1111-1111-1111-111111111111';
      const entry1: SupplierLedgerEntry = {
        id: entry1Id,
        businessId,
        supplierId,
        entryType: 'YOU_GAVE',
        openingBalanceType: null,
        amountMinor: 1000000, // ₹10,000.00
        currency: 'INR',
        occurredAt: '2026-10-10T10:00:00.000Z',
        dueDate: null,
        description: 'Advance payment',
        paymentMethod: 'UPI',
        reference: 'UPI/123456',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-10-10T10:00:00.000Z',
        updatedAt: '2026-10-10T10:00:00.000Z',
      };
      await saveLocalSupplierTransaction(entry1);

      // Entry 2: Goods received ₹4,500 (YOU_GOT) on 15 Oct 2026
      const entry2Id = 'entry-2222-2222-2222-222222222222';
      const entry2: SupplierLedgerEntry = {
        id: entry2Id,
        businessId,
        supplierId,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 450000, // ₹4,500.00
        currency: 'INR',
        occurredAt: '2026-10-15T14:30:00.000Z',
        dueDate: null,
        description: 'Invoice #1042',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-10-15T14:30:00.000Z',
        updatedAt: '2026-10-15T14:30:00.000Z',
      };
      await saveLocalSupplierTransaction(entry2);

      // Retrieve ledger with running balance
      const ledger = await getLocalSupplierLedgerWithRunningBalances(supplierId);
      assert.strictEqual(ledger.length, 2);

      // Running balance after entry 1 (Advance ₹10,000): net = -₹10,000 (ADVANCE)
      assert.strictEqual(ledger[0].entryType, 'YOU_GAVE');
      assert.strictEqual(ledger[0].runningBalanceMinor, -1000000);

      // Running balance after entry 2 (Bill ₹4,500): net = -₹5,500 (ADVANCE / You will get)
      assert.strictEqual(ledger[1].entryType, 'YOU_GOT');
      assert.strictEqual(ledger[1].runningBalanceMinor, -550000);

      // Net Balance Banner summary matches: -₹5,500 ADVANCE ("You will get")
      const finalBal = calculateSupplierBalance(ledger);
      assert.strictEqual(finalBal.netBalanceMinor, -550000);
      assert.strictEqual(finalBal.balanceType, 'ADVANCE');
      assert.strictEqual(formatINR(Math.abs(finalBal.netBalanceMinor)), '₹5,500.00');
    });

    it('correctly handles ledger reversal and recomputes running balances non-destructively', async () => {
      const supplierId = '33333333-cccc-4333-8333-333333333333';
      const now = new Date().toISOString();

      const supplier: Supplier = {
        id: supplierId,
        businessId,
        name: 'Modern Machinery Co',
        phone: '+919876543211',
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 0,
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        createdAt: now,
        updatedAt: now,
      };

      await saveLocalSupplier(supplier);

      // Entry 1: Goods purchase ₹8,000
      const entry1Id = 'entry-3333-3333-3333-333333333333';
      await saveLocalSupplierTransaction({
        id: entry1Id,
        businessId,
        supplierId,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 800000,
        currency: 'INR',
        occurredAt: '2026-10-01T10:00:00.000Z',
        dueDate: null,
        description: 'Machine parts',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-10-01T10:00:00.000Z',
        updatedAt: '2026-10-01T10:00:00.000Z',
      });

      // Entry 2: Erroneous duplicate entry ₹8,000
      const entry2Id = 'entry-4444-4444-4444-444444444444';
      await saveLocalSupplierTransaction({
        id: entry2Id,
        businessId,
        supplierId,
        entryType: 'YOU_GOT',
        openingBalanceType: null,
        amountMinor: 800000,
        currency: 'INR',
        occurredAt: '2026-10-02T10:00:00.000Z',
        dueDate: null,
        description: 'Duplicate entry',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: '2026-10-02T10:00:00.000Z',
        updatedAt: '2026-10-02T10:00:00.000Z',
      });

      // Pre-reversal balance: ₹16,000 PAYABLE
      const preLedger = await getLocalSupplierLedgerWithRunningBalances(supplierId);
      const preBalance = calculateSupplierBalance(preLedger);
      assert.strictEqual(preBalance.netBalanceMinor, 1600000);

      // Reverse Entry 2
      await reverseLocalSupplierLedgerEntry(entry2Id, 'Entered by mistake');

      // Post-reversal balance: ₹8,000 PAYABLE
      const postLedger = await getLocalSupplierLedgerWithRunningBalances(supplierId);
      const postBalance = calculateSupplierBalance(postLedger);
      assert.strictEqual(postBalance.netBalanceMinor, 800000);
      assert.strictEqual(postBalance.balanceType, 'PAYABLE');

      // Reversed entry is still recorded with status REVERSED and excluded from active running balance
      const reversed = postLedger.find((e) => e.id === entry2Id);
      assert.ok(reversed);
      assert.strictEqual(reversed.status, 'REVERSED');
      assert.strictEqual(reversed.reversalReason, 'Entered by mistake');

      // Outbox verification
      const outbox = await getPendingOutbox();
      assert.ok(
        outbox.some((o) => o.entity_type === 'SUPPLIER_LEDGER_ENTRY' && o.entity_id === entry2Id),
        'Reversal operation must be enqueued into outbox'
      );
    });

    it('soft deletes supplier via deleteSupplier and excludes them from active queries', async () => {
      const supplierId = '44444444-dddd-4444-8444-444444444444';
      const now = new Date().toISOString();

      const supplier: Supplier = {
        id: supplierId,
        businessId,
        name: 'Old Packaging Mart',
        phone: '+919555544444',
        address: null,
        email: null,
        gstin: null,
        notes: null,
        openingBalanceMinor: 0,
        openingBalanceType: 'YOU_GOT',
        isArchived: false,
        shippingSameAsBilling: true,
        smsLanguage: 'English',
        smsEnabled: true,
        createdAt: now,
        updatedAt: now,
      };

      await saveLocalSupplier(supplier);

      // Verify present in active list
      let activeSuppliers = await getLocalSuppliers(businessId);
      assert.ok(activeSuppliers.some((s) => s.id === supplierId));

      // Perform soft delete
      await deleteSupplier(supplierId);

      // Verify excluded from active list
      activeSuppliers = await getLocalSuppliers(businessId);
      assert.strictEqual(
        activeSuppliers.some((s) => s.id === supplierId),
        false,
        'Soft deleted supplier must not appear in active getLocalSuppliers list'
      );

      // Verify row still exists in DB with is_archived = 1
      const db = await getLocalDb();
      const rawRow = await db.getFirstAsync<{ is_archived: number }>(
        'SELECT is_archived FROM suppliers WHERE id = ?;',
        supplierId
      );
      assert.strictEqual(rawRow?.is_archived, 1);

      // Verify outbox has soft delete mutation
      const deleteOutbox = await getPendingOutbox();
      assert.ok(
        deleteOutbox.some((o) => {
          if (o.entity_type !== 'SUPPLIER' || o.entity_id !== supplierId) return false;
          const payload = typeof o.payload === 'string' ? JSON.parse(o.payload) : o.payload;
          return payload?.isArchived === true;
        }),
        'Delete operation must be queued in outbox'
      );
    });

    it('verifies Inside Supplier UI adheres to Missing Screens/Inside_Supplier.jpeg specification', () => {
      const insideScreenPath = path.join(rootDir, 'apps/mobile/src/app/(tabs)/suppliers/[id].tsx');
      const content = fs.readFileSync(insideScreenPath, 'utf8');

      // 1. Header deep links
      assert.ok(
        content.includes('Linking.openURL') && content.includes('tel:'),
        'Inside supplier screen must support direct phone calling'
      );
      assert.ok(
        content.includes('whatsapp://send') || content.includes('api.whatsapp.com'),
        'Inside supplier screen must support WhatsApp direct messaging'
      );
      assert.ok(
        content.includes('Share.share'),
        'Inside supplier screen must support sharing business card'
      );

      // 2. Summary Card: Single "Report" button (no payment reminder buttons)
      assert.ok(content.includes('Report'), 'Summary card must include Report button');
      assert.strictEqual(
        content.includes('SEND REMINDER') || content.includes('Send Reminder'),
        false,
        'Inside supplier screen must NOT contain customer-style reminder buttons'
      );

      // 3. Double-entry ledger columns
      assert.ok(
        content.includes('ENTRIES') && content.includes('YOU GAVE') && content.includes('YOU GOT'),
        'Ledger table header must display ENTRIES, YOU GAVE, and YOU GOT columns'
      );
      assert.ok(
        content.includes('formatEntryTime') || content.includes('dateHeaderText'),
        'Ledger entries must display timestamps'
      );

      // 4. Sticky Bottom Action Buttons
      assert.ok(content.includes('+ YOU GAVE'), 'Sticky bottom must include + YOU GAVE CTA');
      assert.ok(content.includes('+ YOU GOT'), 'Sticky bottom must include + YOU GOT CTA');
      assert.ok(
        content.includes('/suppliers/') && content.includes('/transaction'),
        'Sticky bottom CTAs must route to transaction form'
      );
    });
  });
});
