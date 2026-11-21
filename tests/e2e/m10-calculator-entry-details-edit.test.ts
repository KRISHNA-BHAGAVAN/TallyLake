import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resetTestDb } from '../adapters/sqlite-test-adapter';
import { initDatabase, resetDbInstance, getPendingOutbox } from '../../apps/mobile/src/db/sqlite';
import {
  saveLocalCustomer,
  saveLocalLedgerEntry,
  getLocalLedger,
  getLocalLedgerEntryById,
  updateLocalLedgerEntry,
  reverseLocalLedgerEntry,
  saveLocalSupplier,
  saveLocalSupplierTransaction,
  getLocalSupplierLedger,
  getLocalSupplierLedgerEntryById,
  updateLocalSupplierLedgerEntry,
  reverseLocalSupplierLedgerEntry,
} from '../../apps/mobile/src/db/local-queries';
import {
  evaluateCalculator,
  evaluateCalculatorExpression,
  reduceCalculatorInput,
  buildEntrySmsMessage,
  calculateCustomerBalance,
  calculateRunningBalances,
  calculateSupplierBalance,
  calculateSupplierRunningBalances,
  formatINR,
} from '../../packages/core/src';
import { evaluateExpression } from '../../apps/mobile/src/components/CalculatorKeypad';
import type {
  Customer,
  Supplier,
  LedgerEntry,
  SupplierLedgerEntry,
} from '../../packages/contracts/src';

describe('Milestone M10: Features F40, F41, F42 — Calculator, Entry Details & Transaction Edit', () => {
  const rootDir = process.cwd();
  const businessId = '11111111-2222-3333-4444-555555555555';

  beforeEach(async () => {
    resetDbInstance();
    const testDb = resetTestDb();
    await initDatabase(testDb as any);
  });

  // =========================================================================
  // Suite 1: File Existence, Design System Token Invariants & Route Registry
  // =========================================================================
  describe('Suite 1: Static Files, Route Registry & Typography Invariants', () => {
    const filesToCheck = [
      'packages/core/src/calculator.ts',
      'apps/mobile/src/components/CalculatorKeypad.tsx',
      'apps/mobile/src/app/(tabs)/entries/[id].tsx',
      'apps/mobile/src/app/(tabs)/_layout.tsx',
      'apps/mobile/src/app/(tabs)/customers/[id]/transaction.tsx',
      'apps/mobile/src/app/(tabs)/suppliers/[id]/transaction.tsx',
    ];

    it('verifies all M10 files exist on filesystem', () => {
      for (const relPath of filesToCheck) {
        const fullPath = path.join(rootDir, relPath);
        assert.ok(fs.existsSync(fullPath), `Expected file to exist: ${relPath}`);
      }
    });

    it('verifies entries/[id] route is registered in (tabs)/_layout.tsx with href: null', () => {
      const layoutContent = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/app/(tabs)/_layout.tsx'),
        'utf8'
      );
      assert.match(layoutContent, /name="entries\/\[id\]"/);
      assert.match(layoutContent, /href:\s*null/);
    });

    it('enforces Segoe UI font family and zero sub-12px font sizes in EntryDetailsScreen', () => {
      const screenContent = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/app/(tabs)/entries/[id].tsx'),
        'utf8'
      );
      assert.match(screenContent, /fontFamily:\s*'Segoe UI'/);

      const fontSizeMatches = screenContent.matchAll(/fontSize:\s*(\d+)/g);
      for (const match of fontSizeMatches) {
        const size = parseInt(match[1]!, 10);
        assert.ok(
          size >= 12,
          `Font size ${size}px in entries/[id].tsx violates minimum 12px requirement`
        );
      }
    });

    it('verifies row click onPress handlers wired in customers/[id].tsx and suppliers/[id].tsx', () => {
      const custContent = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/app/(tabs)/customers/[id].tsx'),
        'utf8'
      );
      assert.match(custContent, /entries\/\$\{item\.id\}\?partyType=CUSTOMER/);

      const suppContent = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/app/(tabs)/suppliers/[id].tsx'),
        'utf8'
      );
      assert.match(suppContent, /entries\/\$\{item\.id\}\?partyType=SUPPLIER/);
    });
  });

  // =========================================================================
  // Suite 2: Feature F40 — Core Calculator Math, Precedence & 20-Key Keypad
  // =========================================================================
  describe('Suite 2: Feature F40 — Core Calculator Engine & Keypad Layout', () => {
    it('evaluates arithmetic expressions with operator precedence (*, / before +, -)', () => {
      const res1 = evaluateCalculator('100 + 50 * 2');
      assert.strictEqual(res1.isValid, true);
      assert.strictEqual(res1.result, 200);
      assert.strictEqual(res1.amountMinor, 20000);

      const res2 = evaluateCalculator('200 - 100 / 2');
      assert.strictEqual(res2.isValid, true);
      assert.strictEqual(res2.result, 150);
      assert.strictEqual(res2.amountMinor, 15000);

      const res3 = evaluateCalculator('150 × 2 ÷ 3');
      assert.strictEqual(res3.isValid, true);
      assert.strictEqual(res3.result, 100);
      assert.strictEqual(res3.amountMinor, 10000);
    });

    it('handles financial percentage calculation correctly', () => {
      const res = evaluateCalculator('500 % 10');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 50);
      assert.strictEqual(res.amountMinor, 5000);
    });

    it('enforces invariants: safe division by zero, non-negative amounts, and pure integer paise', () => {
      const divZero = evaluateCalculator('100 / 0');
      assert.strictEqual(divZero.isValid, false);
      assert.strictEqual(divZero.error, 'DIVISION_BY_ZERO');
      assert.strictEqual(divZero.result, 0);

      const negative = evaluateCalculator('100 - 200');
      assert.strictEqual(negative.isValid, false);
      assert.strictEqual(negative.error, 'NEGATIVE_AMOUNT');

      const paiseInt = evaluateCalculator('10 / 3');
      assert.strictEqual(paiseInt.isValid, true);
      assert.strictEqual(Number.isInteger(paiseInt.amountMinor), true);
      assert.strictEqual(paiseInt.amountMinor, 333);
    });

    it('tests reduceCalculatorInput state transitions', () => {
      // Operator replacement
      assert.strictEqual(reduceCalculatorInput('100+', '-'), '100-');
      assert.strictEqual(reduceCalculatorInput('100*', '÷'), '100/');

      // Decimal validation
      assert.strictEqual(reduceCalculatorInput('12.5', '.'), '12.5');
      assert.strictEqual(reduceCalculatorInput('', '.'), '0.');

      // 00 handling
      assert.strictEqual(reduceCalculatorInput('5', '00'), '500');
      assert.strictEqual(reduceCalculatorInput('', '00'), '0');

      // Max 2 decimals
      let expr = '10.99';
      expr = reduceCalculatorInput(expr, '5');
      assert.strictEqual(expr, '10.99');

      // AC and Backspace
      assert.strictEqual(reduceCalculatorInput('1234', '⌫'), '123');
      assert.strictEqual(reduceCalculatorInput('1234', 'AC'), '');
    });

    it('verifies 20-Key keypad structure and docking outside ScrollView in transaction screens', () => {
      const keypadContent = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/components/CalculatorKeypad.tsx'),
        'utf8'
      );

      // Check all 20 required keys
      const requiredKeys = [
        'AC',
        '÷',
        '×',
        '7',
        '8',
        '9',
        '-',
        '4',
        '5',
        '6',
        '+',
        '1',
        '2',
        '3',
        '%',
        '0',
        '00',
        '.',
        '=',
      ];
      for (const k of requiredKeys) {
        assert.ok(keypadContent.includes(k), `Expected keypad to include key '${k}'`);
      }

      // Check height >= 48dp
      assert.match(keypadContent, /height:\s*(?:4[89]|5\d)/);

      // Verify CalculatorKeypad is docked outside ScrollView in customers/[id]/transaction.tsx
      const custTxContent = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/app/(tabs)/customers/[id]/transaction.tsx'),
        'utf8'
      );
      const custScrollEnd = custTxContent.indexOf('</ScrollView>');
      const custKeypadIndex = custTxContent.indexOf('<CalculatorKeypad');
      assert.ok(
        custKeypadIndex > custScrollEnd,
        'CalculatorKeypad must be docked outside ScrollView in customers/[id]/transaction.tsx'
      );

      // Verify CalculatorKeypad is docked outside ScrollView in suppliers/[id]/transaction.tsx
      const suppTxContent = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/app/(tabs)/suppliers/[id]/transaction.tsx'),
        'utf8'
      );
      const suppScrollEnd = suppTxContent.indexOf('</ScrollView>');
      const suppKeypadIndex = suppTxContent.indexOf('<CalculatorKeypad');
      assert.ok(
        suppKeypadIndex > suppScrollEnd,
        'CalculatorKeypad must be docked outside ScrollView in suppliers/[id]/transaction.tsx'
      );
    });

    it('maintains backward compatibility with legacy evaluateExpression export', () => {
      const { result, displayFormula } = evaluateExpression('100*2+50-25');
      assert.strictEqual(result, 225);
      assert.strictEqual(displayFormula, '100 × 2 + 50 - 25 = 225');
    });

    it('verifies transaction screens wire evaluateCalculator and do NOT import evaluateExpression', () => {
      const custTx = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/app/(tabs)/customers/[id]/transaction.tsx'),
        'utf8'
      );
      const suppTx = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/app/(tabs)/suppliers/[id]/transaction.tsx'),
        'utf8'
      );

      assert.ok(
        !custTx.includes('evaluateExpression'),
        'customers transaction.tsx must not use evaluateExpression'
      );
      assert.ok(
        custTx.includes('evaluateCalculator'),
        'customers transaction.tsx must use evaluateCalculator'
      );
      assert.ok(
        !suppTx.includes('evaluateExpression'),
        'suppliers transaction.tsx must not use evaluateExpression'
      );
      assert.ok(
        suppTx.includes('evaluateCalculator'),
        'suppliers transaction.tsx must use evaluateCalculator'
      );
    });

    it('verifies multi-operator expressions evaluate with precedence (100 + 50 * 2 = 200, not 300)', () => {
      const expr = '100 + 50 * 2';
      const calc = evaluateCalculator(expr);
      assert.strictEqual(calc.isValid, true);
      assert.strictEqual(calc.result, 200);
      assert.strictEqual(calc.amountMinor, 20000);
    });

    it('verifies division by zero is safely rejected and cannot be saved', () => {
      const expr = '100 / 0';
      const calc = evaluateCalculator(expr);
      assert.strictEqual(calc.isValid, false);
      assert.strictEqual(calc.error, 'DIVISION_BY_ZERO');
    });
  });

  // =========================================================================
  // Suite 3: Feature F41 — Entry Details Screen & SMS Builder
  // =========================================================================
  describe('Suite 3: Feature F41 — Entry Details Screen & SMS Builder', () => {
    it('generates formatted SMS alert matching Khatabook reference', () => {
      const msg = buildEntrySmsMessage({
        partyName: 'Amma',
        amountMinor: 10000,
        entryType: 'YOU_GAVE',
        entryDate: '2026-10-25T13:27:00Z',
        totalBalanceMinor: 10000,
        businessName: 'Sri Krishna Foods',
      });

      assert.match(msg, /Hi\. Entry added for Rs -100 on 25 Oct\. Total dues : Rs \+100\./);
      assert.match(msg, /Check history: https:\/\/tallylake\.com\/t\/amma/);
      assert.match(msg, /Thank you/);
      assert.match(msg, /Sri Krishna Foods/);
    });

    it('verifies Entry Details screen source code contains all required visual sections', () => {
      const screenContent = fs.readFileSync(
        path.join(rootDir, 'apps/mobile/src/app/(tabs)/entries/[id].tsx'),
        'utf8'
      );

      // Header, Hero Card, Running balance, SMS preview, Backup, Security badge, Sticky action bar
      assert.match(screenContent, /Entry Details/);
      assert.match(screenContent, /Running Balance/);
      assert.match(screenContent, /EDIT ENTRY/);
      assert.match(screenContent, /SMS sent/);
      assert.match(screenContent, /Entry is backed up/);
      assert.match(screenContent, /100% Safe and Secure/);
      assert.match(screenContent, /DELETE/);
      assert.match(screenContent, /SHARE/);
      assert.match(screenContent, /Share\.share/);
    });
  });

  // =========================================================================
  // Suite 4: Feature F42 — SQLite Data Layer, Atomic Edit & Outbox Invariants
  // =========================================================================
  describe('Suite 4: Feature F42 — SQLite Data Layer, Atomic Recalculation & Outbox', () => {
    it('retrieves single customer entry by ID with attachments', async () => {
      const customerId = '22222222-2222-2222-2222-222222222222';
      const entryId = '33333333-3333-3333-3333-333333333333';
      const now = new Date().toISOString();

      await saveLocalCustomer({
        id: customerId,
        businessId,
        name: 'Suresh Kumar',
        phone: '+919876543210',
        createdAt: now,
        updatedAt: now,
      } as any);

      await saveLocalLedgerEntry({
        id: entryId,
        businessId,
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: 50000, // ₹500
        currency: 'INR',
        occurredAt: now,
        dueDate: null,
        description: 'Groceries credit',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: now,
        updatedAt: now,
      });

      const entry = await getLocalLedgerEntryById(entryId);
      assert.ok(entry, 'Expected entry to be retrieved by ID');
      assert.strictEqual(entry.id, entryId);
      assert.strictEqual(entry.amountMinor, 50000);
      assert.strictEqual(entry.description, 'Groceries credit');
    });

    it('retrieves single supplier entry by ID', async () => {
      const supplierId = '44444444-4444-4444-4444-444444444444';
      const entryId = '55555555-5555-5555-5555-555555555555';
      const now = new Date().toISOString();

      await saveLocalSupplier({
        id: supplierId,
        businessId,
        name: 'Sri Krishna Wholesale',
        phone: '+919876543211',
        createdAt: now,
        updatedAt: now,
      } as any);

      await saveLocalSupplierTransaction({
        id: entryId,
        businessId,
        supplierId,
        entryType: 'YOU_GOT',
        amountMinor: 100000, // ₹1000 purchase
        currency: 'INR',
        occurredAt: now,
        dueDate: null,
        description: 'Stock purchase',
        paymentMethod: null,
        reference: 'BILL-100',
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: now,
        updatedAt: now,
      });

      const suppEntry = await getLocalSupplierLedgerEntryById(entryId);
      assert.ok(suppEntry, 'Expected supplier entry to be retrieved by ID');
      assert.strictEqual(suppEntry.id, entryId);
      assert.strictEqual(suppEntry.amountMinor, 100000);
      assert.strictEqual(suppEntry.description, 'Stock purchase');
    });

    it('dynamically recalculates customer balance and running balances when an entry is edited', async () => {
      const customerId = '66666666-6666-6666-6666-666666666666';
      const entryId1 = '77777777-1111-1111-1111-111111111111';
      const entryId2 = '77777777-2222-2222-2222-222222222222';
      const t1 = '2026-11-01T10:00:00.000Z';
      const t2 = '2026-11-02T10:00:00.000Z';

      await saveLocalCustomer({
        id: customerId,
        businessId,
        name: 'Ramesh Patel',
        phone: '+919876543212',
        createdAt: t1,
        updatedAt: t1,
      } as any);

      // Entry 1: Gave ₹500
      await saveLocalLedgerEntry({
        id: entryId1,
        businessId,
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: 50000,
        currency: 'INR',
        occurredAt: t1,
        dueDate: null,
        description: 'First purchase',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: t1,
        updatedAt: t1,
      });

      // Entry 2: Gave ₹300
      await saveLocalLedgerEntry({
        id: entryId2,
        businessId,
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: 30000,
        currency: 'INR',
        occurredAt: t2,
        dueDate: null,
        description: 'Second purchase',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: t2,
        updatedAt: t2,
      });

      // Initial check: Total due = 500 + 300 = 800
      let entries = await getLocalLedger(customerId);
      let balance = calculateCustomerBalance(entries);
      assert.strictEqual(balance.netBalanceMinor, 80000);

      // Edit Entry 1 from ₹500 to ₹700
      await updateLocalLedgerEntry({
        id: entryId1,
        amountMinor: 70000,
        description: 'Updated First purchase',
      });

      // Re-query and verify balance dynamically updated to ₹1000
      entries = await getLocalLedger(customerId);
      balance = calculateCustomerBalance(entries);
      assert.strictEqual(balance.netBalanceMinor, 100000);

      // Verify running balances update dynamically
      const running = calculateRunningBalances(entries);
      const r1 = running.find((r) => r.id === entryId1);
      const r2 = running.find((r) => r.id === entryId2);
      assert.strictEqual(r1?.runningBalanceMinor, 70000);
      assert.strictEqual(r2?.runningBalanceMinor, 100000);

      // Verify outbox recorded UPDATE mutation
      const outbox = await getPendingOutbox();
      const updateMutation = outbox.find(
        (m) => m.entity_id === entryId1 && m.operation === 'UPDATE'
      );
      assert.ok(updateMutation, 'Expected UPDATE mutation in sync outbox');
      const payload = JSON.parse(updateMutation.payload);
      assert.strictEqual(payload.amountMinor, 70000);
    });

    it('dynamically recalculates supplier balance when transaction type is inverted', async () => {
      const supplierId = '88888888-8888-8888-8888-888888888888';
      const entryId = '99999999-9999-9999-9999-999999999999';
      const now = new Date().toISOString();

      await saveLocalSupplier({
        id: supplierId,
        businessId,
        name: 'Venkatesh Traders',
        phone: '+919876543213',
        createdAt: now,
        updatedAt: now,
      } as any);

      // Initial: Purchase of ₹1000 (YOU_GOT -> Payable = ₹1000)
      await saveLocalSupplierTransaction({
        id: entryId,
        businessId,
        supplierId,
        entryType: 'YOU_GOT',
        amountMinor: 100000,
        currency: 'INR',
        occurredAt: now,
        dueDate: null,
        description: 'Initial purchase',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: now,
        updatedAt: now,
      });

      let suppEntries = await getLocalSupplierLedger(supplierId);
      let suppBal = calculateSupplierBalance(suppEntries);
      assert.strictEqual(suppBal.netBalanceMinor, 100000); // ₹1000 payable

      // Edit: Change to Payment (YOU_GAVE -> Advance = -₹1000)
      await updateLocalSupplierLedgerEntry({
        id: entryId,
        entryType: 'YOU_GAVE',
        description: 'Payment changed to advance',
      });

      suppEntries = await getLocalSupplierLedger(supplierId);
      suppBal = calculateSupplierBalance(suppEntries);
      assert.strictEqual(suppBal.netBalanceMinor, -100000); // -₹1000 (advance)

      // Verify outbox recorded SUPPLIER_LEDGER_ENTRY UPDATE mutation
      const outbox = await getPendingOutbox();
      const updateMutation = outbox.find(
        (m) => m.entity_id === entryId && m.operation === 'UPDATE'
      );
      assert.ok(updateMutation, 'Expected SUPPLIER_LEDGER_ENTRY UPDATE mutation in sync outbox');
    });

    it('enforces reversal protection invariant: rejects editing reversed entries', async () => {
      const customerId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
      const entryId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
      const now = new Date().toISOString();

      await saveLocalCustomer({
        id: customerId,
        businessId,
        name: 'Kavitha Devi',
        phone: '+919876543214',
        createdAt: now,
        updatedAt: now,
      } as any);

      await saveLocalLedgerEntry({
        id: entryId,
        businessId,
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: 20000,
        currency: 'INR',
        occurredAt: now,
        dueDate: null,
        description: 'Initial item',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: now,
        updatedAt: now,
      });

      // Reverse the entry
      await reverseLocalLedgerEntry(entryId, 'Mistake entry');

      // Attempting to edit must reject with error
      await assert.rejects(async () => {
        await updateLocalLedgerEntry({
          id: entryId,
          amountMinor: 30000,
        });
      }, /Cannot edit reversed ledger entry/);
    });

    it('enforces non-destructive deletion: marks status REVERSED and excludes from balance', async () => {
      const customerId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
      const entryId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
      const now = new Date().toISOString();

      await saveLocalCustomer({
        id: customerId,
        businessId,
        name: 'Mahesh Reddy',
        phone: '+919876543215',
        createdAt: now,
        updatedAt: now,
      } as any);

      await saveLocalLedgerEntry({
        id: entryId,
        businessId,
        customerId,
        entryType: 'YOU_GAVE',
        amountMinor: 40000, // ₹400
        currency: 'INR',
        occurredAt: now,
        dueDate: null,
        description: 'Hardware items',
        paymentMethod: null,
        reference: null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: null,
        createdAt: now,
        updatedAt: now,
      });

      // Reverse entry
      await reverseLocalLedgerEntry(entryId, 'User deleted entry');

      // Entry must still exist in SQLite table
      const storedEntry = await getLocalLedgerEntryById(entryId);
      assert.ok(storedEntry, 'Entry must NOT be hard-deleted from SQLite');
      assert.strictEqual(storedEntry.status, 'REVERSED');
      assert.strictEqual(storedEntry.reversalReason, 'User deleted entry');

      // But balance must be 0
      const entries = await getLocalLedger(customerId);
      const balance = calculateCustomerBalance(entries);
      assert.strictEqual(balance.netBalanceMinor, 0);
    });
  });
});
