import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  validateCustomerForm,
  validateTransactionForm,
  validateInvoiceForm,
  isValidDateString,
  normalizeIndianPhoneNumber,
} from '../../apps/mobile/src/utils/validation';
import { colors } from '../../packages/config/src/tokens';

describe('Milestone M4 Adversarial Challenge: Form Validation, Reusable Input & Screen Token Invariants', () => {
  const rootDir = process.cwd();

  // =========================================================================
  // 1. Customer Name Boundary Cases
  // =========================================================================
  describe('1. Customer Name Boundary Cases (validateCustomerForm)', () => {
    it('rejects empty string name', () => {
      const res = validateCustomerForm({ name: '' });
      assert.equal(res.valid, false);
      assert.equal(res.errors.name, 'Customer name is required.');
    });

    it('rejects whitespace-only customer name (spaces, tabs, newlines)', () => {
      const cases = ['   ', '\t', '\n  \t  \n'];
      for (const val of cases) {
        const res = validateCustomerForm({ name: val });
        assert.equal(res.valid, false, `Expected rejection for: ${JSON.stringify(val)}`);
        assert.equal(res.errors.name, 'Customer name is required.');
      }
    });

    it('accepts 1 character name', () => {
      const res = validateCustomerForm({ name: 'A' });
      assert.equal(res.valid, true);
      assert.equal(res.errors.name, undefined);
    });

    it('accepts 2 characters name', () => {
      const res = validateCustomerForm({ name: 'AB' });
      assert.equal(res.valid, true);
      assert.equal(res.errors.name, undefined);
    });

    it('accepts 100 characters name', () => {
      const name100 = 'A'.repeat(100);
      const res = validateCustomerForm({ name: name100 });
      assert.equal(res.valid, true);
      assert.equal(res.errors.name, undefined);
    });

    it('accepts 101 characters name', () => {
      const name101 = 'B'.repeat(101);
      const res = validateCustomerForm({ name: name101 });
      assert.equal(res.valid, true);
      assert.equal(res.errors.name, undefined);
    });

    it('accepts up to 200 characters name (upper boundary)', () => {
      const name200 = 'C'.repeat(200);
      const res = validateCustomerForm({ name: name200 });
      assert.equal(res.valid, true);
      assert.equal(res.errors.name, undefined);
    });

    it('rejects 201 characters name (exceeds boundary)', () => {
      const name201 = 'D'.repeat(201);
      const res = validateCustomerForm({ name: name201 });
      assert.equal(res.valid, false);
      assert.equal(res.errors.name, 'Customer name cannot exceed 200 characters.');
    });

    it('trims leading and trailing whitespace from valid names', () => {
      const res = validateCustomerForm({ name: '   Sita Hardware   ' });
      assert.equal(res.valid, true);
      assert.equal(res.errors.name, undefined);
    });
  });

  // =========================================================================
  // 2. Opening Balance Validation
  // =========================================================================
  describe('2. Opening Balance Validation (validateCustomerForm)', () => {
    it('accepts omitted or empty opening balance as 0 paise', () => {
      const omitted = validateCustomerForm({ name: 'Test Store' });
      assert.equal(omitted.valid, true);
      assert.equal(omitted.openingBalancePaise, 0);

      const empty = validateCustomerForm({ name: 'Test Store', openingBalance: '' });
      assert.equal(empty.valid, true);
      assert.equal(empty.openingBalancePaise, 0);

      const whitespace = validateCustomerForm({ name: 'Test Store', openingBalance: '   ' });
      assert.equal(whitespace.valid, true);
      assert.equal(whitespace.openingBalancePaise, 0);
    });

    it('accepts exact 0 opening balance', () => {
      const res = validateCustomerForm({ name: 'Test Store', openingBalance: '0' });
      assert.equal(res.valid, true);
      assert.equal(res.openingBalancePaise, 0);
      assert.equal(res.errors.openingBalance, undefined);
    });

    it('accepts 0.00 opening balance', () => {
      const res = validateCustomerForm({ name: 'Test Store', openingBalance: '0.00' });
      assert.equal(res.valid, true);
      assert.equal(res.openingBalancePaise, 0);
    });

    it('accepts positive whole and 2-decimal rupee balances', () => {
      const testCases = [
        { input: '1', expectedPaise: 100 },
        { input: '100.5', expectedPaise: 10050 },
        { input: '250.75', expectedPaise: 25075 },
        { input: '999999.99', expectedPaise: 99999999 },
      ];
      for (const tc of testCases) {
        const res = validateCustomerForm({ name: 'Test', openingBalance: tc.input });
        assert.equal(res.valid, true, `Should accept: ${tc.input}`);
        assert.equal(res.openingBalancePaise, tc.expectedPaise);
      }
    });

    it('rejects negative opening balance amounts', () => {
      const negatives = ['-1', '-0.01', '-500', '-0.001'];
      for (const neg of negatives) {
        const res = validateCustomerForm({ name: 'Test', openingBalance: neg });
        assert.equal(res.valid, false, `Should reject negative: ${neg}`);
        assert.equal(
          res.errors.openingBalance,
          'Opening balance must be 0 or greater (up to 2 decimals).'
        );
      }
    });

    it('rejects decimal amounts with > 2 decimal places', () => {
      const overDecimals = ['10.123', '0.001', '100.999', '5.12345'];
      for (const val of overDecimals) {
        const res = validateCustomerForm({ name: 'Test', openingBalance: val });
        assert.equal(res.valid, false, `Should reject > 2 decimals: ${val}`);
        assert.equal(
          res.errors.openingBalance,
          'Opening balance must be 0 or greater (up to 2 decimals).'
        );
      }
    });

    it('rejects invalid numeric strings and formats', () => {
      const invalidStrings = ['abc', '12.3.4', '--5', '10,00', '1e5', 'NaN', 'Infinity', '+100'];
      for (const str of invalidStrings) {
        const res = validateCustomerForm({ name: 'Test', openingBalance: str });
        assert.equal(res.valid, false, `Should reject invalid string: ${str}`);
        assert.equal(
          res.errors.openingBalance,
          'Opening balance must be 0 or greater (up to 2 decimals).'
        );
      }
    });
  });

  // =========================================================================
  // 3. Transaction Amount Boundary & Extremes
  // =========================================================================
  describe('3. Transaction Amount Boundary & Extremes (validateTransactionForm)', () => {
    it('rejects empty or whitespace transaction amount', () => {
      const empty = validateTransactionForm({ amount: '', isGave: true });
      assert.equal(empty.valid, false);
      assert.equal(empty.errors.amount, 'Amount is required.');

      const whitespace = validateTransactionForm({ amount: '   ', isGave: true });
      assert.equal(whitespace.valid, false);
      assert.equal(whitespace.errors.amount, 'Amount is required.');
    });

    it('rejects amount of 0 and 0.00', () => {
      const zeroCases = ['0', '0.0', '0.00'];
      for (const z of zeroCases) {
        const res = validateTransactionForm({ amount: z, isGave: true });
        assert.equal(res.valid, false, `Should reject 0 amount: ${z}`);
        assert.equal(
          res.errors.amount,
          'Please enter a valid amount greater than ₹0 (up to 2 decimals).'
        );
      }
    });

    it('rejects negative transaction amounts', () => {
      const negatives = ['-1', '-0.01', '-500', '-100.50'];
      for (const neg of negatives) {
        const res = validateTransactionForm({ amount: neg, isGave: true });
        assert.equal(res.valid, false, `Should reject negative amount: ${neg}`);
        assert.equal(
          res.errors.amount,
          'Please enter a valid amount greater than ₹0 (up to 2 decimals).'
        );
      }
    });

    it('rejects NaN, letters, symbols, and malformed strings', () => {
      const malformed = ['NaN', 'abc', '$100', '₹500', '12.34.56', '1e6', 'Infinity'];
      for (const str of malformed) {
        const res = validateTransactionForm({ amount: str, isGave: true });
        assert.equal(res.valid, false, `Should reject malformed: ${str}`);
        assert.equal(
          res.errors.amount,
          'Please enter a valid amount greater than ₹0 (up to 2 decimals).'
        );
      }
    });

    it('rejects transaction amounts with > 2 decimal places', () => {
      const decimals = ['10.123', '0.001', '100.999'];
      for (const d of decimals) {
        const res = validateTransactionForm({ amount: d, isGave: true });
        assert.equal(res.valid, false, `Should reject > 2 decimals: ${d}`);
        assert.equal(
          res.errors.amount,
          'Please enter a valid amount greater than ₹0 (up to 2 decimals).'
        );
      }
    });

    it('accepts valid transaction amounts and converts accurately to minor units', () => {
      const validCases = [
        { input: '0.01', expectedPaise: 1 },
        { input: '1', expectedPaise: 100 },
        { input: '250.50', expectedPaise: 25050 },
        { input: '50000', expectedPaise: 5000000 },
      ];
      for (const tc of validCases) {
        const res = validateTransactionForm({ amount: tc.input, isGave: true });
        assert.equal(res.valid, true, `Should accept: ${tc.input}`);
        assert.equal(res.amountMinor, tc.expectedPaise);
      }
    });

    it('handles maximum allowed limit of ₹10,00,00,000 (100 Million INR)', () => {
      const maxAllowed = '100000000'; // 100M
      const res = validateTransactionForm({ amount: maxAllowed, isGave: true });
      assert.equal(res.valid, true);
      assert.equal(res.amountMinor, 10000000000); // 10 Billion paise
    });

    it('rejects huge numbers exceeding ₹10,00,00,000 (> 100M)', () => {
      const hugeCases = ['100000001', '100000000.01', '500000000', '999999999'];
      for (const huge of hugeCases) {
        const res = validateTransactionForm({ amount: huge, isGave: true });
        assert.equal(res.valid, false, `Should reject amount > 100M: ${huge}`);
        assert.equal(res.errors.amount, 'Amount cannot exceed ₹10,00,00,000.');
      }
    });
  });

  // =========================================================================
  // 4. Date Validation (isValidDateString)
  // =========================================================================
  describe('4. Date Validation Calendar Logic & Leap Years (isValidDateString)', () => {
    it('accepts leap year February 29th (2024-02-29, 2000-02-29, 2028-02-29)', () => {
      assert.equal(isValidDateString('2024-02-29'), true);
      assert.equal(isValidDateString('2000-02-29'), true);
      assert.equal(isValidDateString('2028-02-29'), true);
      assert.equal(isValidDateString('2032-02-29'), true);
    });

    it('rejects non-leap year February 29th (2023-02-29, 2025-02-29, 2026-02-29, 1900-02-29, 2100-02-29)', () => {
      assert.equal(isValidDateString('2023-02-29'), false);
      assert.equal(isValidDateString('2025-02-29'), false);
      assert.equal(isValidDateString('2026-02-29'), false);
      assert.equal(isValidDateString('1900-02-29'), false); // Century year not div by 400
      assert.equal(isValidDateString('2100-02-29'), false);
    });

    it('rejects invalid months (e.g. month 00, 13, 99)', () => {
      assert.equal(isValidDateString('2026-13-01'), false);
      assert.equal(isValidDateString('2026-00-15'), false);
      assert.equal(isValidDateString('2026-14-20'), false);
      assert.equal(isValidDateString('2026-99-01'), false);
    });

    it('rejects invalid days for 30-day months (April, June, Sept, Nov 31st)', () => {
      assert.equal(isValidDateString('2026-04-31'), false); // April has 30 days
      assert.equal(isValidDateString('2026-06-31'), false); // June has 30 days
      assert.equal(isValidDateString('2026-09-31'), false); // Sept has 30 days
      assert.equal(isValidDateString('2026-11-31'), false); // Nov has 30 days
    });

    it('rejects day 30 and 31 for February in any year', () => {
      assert.equal(isValidDateString('2024-02-30'), false);
      assert.equal(isValidDateString('2024-02-31'), false);
      assert.equal(isValidDateString('2026-02-30'), false);
      assert.equal(isValidDateString('2026-02-31'), false);
    });

    it('rejects day 00 and day 32+', () => {
      assert.equal(isValidDateString('2026-01-00'), false);
      assert.equal(isValidDateString('2026-01-32'), false);
    });

    it('rejects non-strings, null, undefined, empty, and wrong date formats', () => {
      assert.equal(isValidDateString(null), false);
      assert.equal(isValidDateString(undefined), false);
      assert.equal(isValidDateString(''), false);
      assert.equal(isValidDateString('   '), false);
      assert.equal(isValidDateString('2026/11/20'), false);
      assert.equal(isValidDateString('20-11-2026'), false);
      assert.equal(isValidDateString('2026.11.20'), false);
      assert.equal(isValidDateString('2026-1-1'), false); // Must be zero-padded YYYY-MM-DD
      assert.equal(isValidDateString('not-a-date'), false);
    });

    it('accepts valid 31-day month boundaries', () => {
      assert.equal(isValidDateString('2026-01-31'), true);
      assert.equal(isValidDateString('2026-03-31'), true);
      assert.equal(isValidDateString('2026-05-31'), true);
      assert.equal(isValidDateString('2026-07-31'), true);
      assert.equal(isValidDateString('2026-08-31'), true);
      assert.equal(isValidDateString('2026-10-31'), true);
      assert.equal(isValidDateString('2026-12-31'), true);
    });
  });

  // =========================================================================
  // 5. Invoice Form Validation (validateInvoiceForm)
  // =========================================================================
  describe('5. Invoice Form Validation (validateInvoiceForm)', () => {
    it('validates a complete valid invoice input', () => {
      const res = validateInvoiceForm({
        customerName: 'Kalyan Traders',
        customerPhone: '9848012345',
        items: [
          { description: 'Rice 25kg', quantity: '4', unitPrice: '1200' },
          { description: 'Dal 10kg', quantity: '2', unitPrice: '800' },
        ],
        grandTotalMinor: 640000,
      });
      assert.equal(res.valid, true);
      assert.equal(res.normalizedPhone, '+919848012345');
      assert.equal(Object.keys(res.errors).length, 0);
    });

    it('rejects invoice with empty or whitespace customer name', () => {
      const res = validateInvoiceForm({
        customerName: '   ',
        items: [{ quantity: '1', unitPrice: '50' }],
        grandTotalMinor: 5000,
      });
      assert.equal(res.valid, false);
      assert.equal(res.errors.customerName, 'Customer name is required.');
    });

    it('rejects invoice with customer name > 200 characters', () => {
      const res = validateInvoiceForm({
        customerName: 'X'.repeat(201),
        items: [{ quantity: '1', unitPrice: '50' }],
        grandTotalMinor: 5000,
      });
      assert.equal(res.valid, false);
      assert.equal(res.errors.customerName, 'Customer name cannot exceed 200 characters.');
    });

    it('rejects invoice with empty items list', () => {
      const res = validateInvoiceForm({
        customerName: 'Valid Customer',
        items: [],
        grandTotalMinor: 0,
      });
      assert.equal(res.valid, false);
      assert.equal(res.errors.items, 'At least one line item is required.');
    });

    it('rejects invoice item with quantity <= 0 or NaN', () => {
      const zeroQty = validateInvoiceForm({
        customerName: 'Valid Customer',
        items: [{ quantity: '0', unitPrice: '100' }],
        grandTotalMinor: 0,
      });
      assert.equal(zeroQty.valid, false);
      assert.ok(zeroQty.errors.items);

      const negQty = validateInvoiceForm({
        customerName: 'Valid Customer',
        items: [{ quantity: '-1', unitPrice: '100' }],
        grandTotalMinor: 0,
      });
      assert.equal(negQty.valid, false);
    });

    it('rejects invoice item with empty or negative unit price', () => {
      const emptyPrice = validateInvoiceForm({
        customerName: 'Valid Customer',
        items: [{ quantity: '1', unitPrice: '' }],
        grandTotalMinor: 0,
      });
      assert.equal(emptyPrice.valid, false);

      const negPrice = validateInvoiceForm({
        customerName: 'Valid Customer',
        items: [{ quantity: '1', unitPrice: '-50' }],
        grandTotalMinor: 0,
      });
      assert.equal(negPrice.valid, false);
    });

    it('rejects invoice when grandTotalMinor <= 0', () => {
      const res = validateInvoiceForm({
        customerName: 'Valid Customer',
        items: [{ quantity: '1', unitPrice: '0' }],
        grandTotalMinor: 0,
      });
      assert.equal(res.valid, false);
      assert.equal(res.errors.items, 'Grand total must be greater than ₹0.');
    });
  });

  // =========================================================================
  // 6. Reusable Input Component Contract Verification (Input.tsx)
  // =========================================================================
  describe('6. Reusable Input Component Invariants (apps/mobile/src/components/Input.tsx)', () => {
    const inputPath = resolve(rootDir, 'apps/mobile/src/components/Input.tsx');

    it('verifies Input.tsx file exists on filesystem', () => {
      assert.ok(existsSync(inputPath), 'Input.tsx must exist');
    });

    it('verifies forwardRef is exported with TextInput ref forwarding', () => {
      const content = readFileSync(inputPath, 'utf8');
      assert.match(
        content,
        /export\s+const\s+Input\s*=\s*forwardRef<TextInput,\s*InputProps>/,
        'Input component must use forwardRef<TextInput, InputProps>'
      );
    });

    it('verifies label rendering with optional required asterisk', () => {
      const content = readFileSync(inputPath, 'utf8');
      assert.match(content, /\{label\s*\?/, 'Must conditionally render label');
      assert.match(
        content,
        /\{required\s*&&\s*<Text style=\{styles\.requiredAsterisk\}>\s*\*<\/Text>\}/,
        'Must render required asterisk'
      );
    });

    it('verifies error state highlights border with colors.statusDebit and borderWidth 1.5', () => {
      const content = readFileSync(inputPath, 'utf8');
      assert.match(
        content,
        /else\s+if\s*\(showError\)\s*\{\s*borderColor\s*=\s*colors\.statusDebit;\s*borderWidth\s*=\s*1\.5;/,
        'Error state must use colors.statusDebit border'
      );
    });

    it('verifies focus state highlights border with colors.brandPrimary and borderWidth 1.5', () => {
      const content = readFileSync(inputPath, 'utf8');
      assert.match(
        content,
        /else\s+if\s*\(isFocused\)\s*\{\s*borderColor\s*=\s*colors\.brandPrimary;\s*borderWidth\s*=\s*1\.5;/,
        'Focused state must use colors.brandPrimary border'
      );
    });

    it('verifies resting state uses colors.borderSubtle with borderWidth 1', () => {
      const content = readFileSync(inputPath, 'utf8');
      assert.match(
        content,
        /borderColor:\s*string\s*=\s*colors\.borderSubtle;/,
        'Default border must be colors.borderSubtle'
      );
      assert.match(content, /borderWidth\s*=\s*1;/, 'Default borderWidth must be 1');
    });

    it('verifies error suppresses helperText / hint to avoid visual conflict', () => {
      const content = readFileSync(inputPath, 'utf8');
      assert.match(
        content,
        /const\s+effectiveHelper\s*=\s*error\s*\?\s*null\s*:\s*\(?helperText\s*\|\|\s*hint\s*\|\|\s*null\)?;/,
        'Must suppress helperText when error is displayed'
      );
    });

    it('verifies clear button (X icon) renders conditionally on clearable, editable, and non-empty value', () => {
      const content = readFileSync(inputPath, 'utf8');
      assert.match(
        content,
        /const\s+showClear\s*=\s*Boolean\(clearable\s*&&\s*editable\s*&&\s*value\s*&&\s*value\.length\s*>\s*0\);/,
        'Must conditionally render clear button'
      );
      assert.match(content, /<X\s+size=\{16\}/, 'Must render X icon for clear button');
    });

    it('verifies Input.tsx enforces Segoe UI and 0 sub-12px font sizes', () => {
      const content = readFileSync(inputPath, 'utf8');
      const lines = content.split('\n');

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]!;
        const fontMatch = line.match(/fontSize:\s*(\d+)/);
        if (fontMatch) {
          const sz = parseInt(fontMatch[1]!, 10);
          assert.ok(
            sz >= 12,
            `Input.tsx line ${i + 1} has sub-12px font size (${sz}): "${line.trim()}"`
          );
        }
      }
    });
  });

  // =========================================================================
  // 7. Static Scan: 0 Sub-12px Font Sizes Across All Modified Screens
  // =========================================================================
  describe('7. Static Scan: 0 Sub-12px Font Sizes Across Modified Screens', () => {
    const MODIFIED_SCREENS = [
      'apps/mobile/src/app/(tabs)/customers/create.tsx',
      'apps/mobile/src/app/(tabs)/customers/[id]/transaction.tsx',
      'apps/mobile/src/app/(tabs)/invoices/create.tsx',
      'apps/mobile/src/components/Input.tsx',
      'apps/mobile/src/utils/validation.ts',
    ];

    it('verifies all modified files exist', () => {
      for (const relPath of MODIFIED_SCREENS) {
        const fullPath = resolve(rootDir, relPath);
        assert.ok(existsSync(fullPath), `File must exist: ${relPath}`);
      }
    });

    it('asserts 0 occurrences of sub-12px font sizes across all modified files', () => {
      const sub12Regex = /fontSize:\s*([0-9]|1[0-1])\b/g;
      const violations: { file: string; line: number; text: string }[] = [];

      for (const relPath of MODIFIED_SCREENS) {
        const fullPath = resolve(rootDir, relPath);
        const content = readFileSync(fullPath, 'utf8');
        const lines = content.split('\n');

        lines.forEach((lineText, idx) => {
          sub12Regex.lastIndex = 0;
          const match = sub12Regex.exec(lineText);
          if (match) {
            violations.push({
              file: relPath,
              line: idx + 1,
              text: lineText.trim(),
            });
          }
        });
      }

      assert.deepEqual(
        violations,
        [],
        `Found sub-12px font size violations in modified files: ${JSON.stringify(violations, null, 2)}`
      );
    });

    it('verifies explicit fontFamily is always Segoe UI across all modified files', () => {
      const nonSegoeRegex = /fontFamily:\s*['"](?!Segoe UI['"])[^'"]+['"]/g;
      const violations: { file: string; line: number; text: string }[] = [];

      for (const relPath of MODIFIED_SCREENS) {
        const fullPath = resolve(rootDir, relPath);
        const content = readFileSync(fullPath, 'utf8');
        const lines = content.split('\n');

        lines.forEach((lineText, idx) => {
          nonSegoeRegex.lastIndex = 0;
          const match = nonSegoeRegex.exec(lineText);
          if (match) {
            violations.push({
              file: relPath,
              line: idx + 1,
              text: lineText.trim(),
            });
          }
        });
      }

      assert.deepEqual(
        violations,
        [],
        `Found non-Segoe font family violations in modified files: ${JSON.stringify(violations, null, 2)}`
      );
    });
  });

  // =========================================================================
  // 8. Semantic Color Tokens Preservation Across Modified Screens
  // =========================================================================
  describe('8. Semantic Color Tokens Preservation Across Modified Screens', () => {
    it('verifies invoice creation delete button uses neutral textSecondary, NOT statusDebit', () => {
      const file = resolve(rootDir, 'apps/mobile/src/app/(tabs)/invoices/create.tsx');
      const content = readFileSync(file, 'utf8');
      assert.match(
        content,
        /deleteText:\s*\{[^}]*color:\s*colors\.textSecondary/,
        'Invoice delete button must use colors.textSecondary (neutral slate)'
      );
      assert.doesNotMatch(
        content,
        /deleteText:\s*\{[^}]*color:\s*colors\.statusDebit/,
        'Invoice delete button must NOT use colors.statusDebit'
      );
    });

    it('verifies transaction screen uses colors.statusDebit strictly for debit and colors.statusCredit for credit', () => {
      const file = resolve(rootDir, 'apps/mobile/src/app/(tabs)/customers/[id]/transaction.tsx');
      const content = readFileSync(file, 'utf8');

      // Amount input color must dynamically key off isGave
      assert.match(
        content,
        /color:\s*isGave\s*\?\s*colors\.statusDebit\s*:\s*colors\.statusCredit/,
        'Transaction amount text must use debit red for gave and credit green for got'
      );

      // Type badge color must dynamically key off isGave
      assert.match(
        content,
        /backgroundColor:\s*isGave\s*\?\s*colors\.statusDebitSoft\s*:\s*colors\.statusCreditSoft/,
        'Badge background must use debit soft for gave and credit soft for got'
      );
    });

    it('verifies customer creation form error text uses colors.statusDebit', () => {
      const file = resolve(rootDir, 'apps/mobile/src/app/(tabs)/customers/create.tsx');
      const content = readFileSync(file, 'utf8');
      assert.match(
        content,
        /formErrorText:\s*\{[\s\S]*?color:\s*colors\.statusDebit/,
        'Customer creation form error text must use colors.statusDebit'
      );
    });

    it('verifies customer creation opening balance toggle buttons use debit soft and credit soft', () => {
      const file = resolve(rootDir, 'apps/mobile/src/app/(tabs)/customers/create.tsx');
      const content = readFileSync(file, 'utf8');
      assert.match(
        content,
        /backgroundColor:\s*colors\.statusDebitSoft/,
        'Opening balance toggle must use statusDebitSoft for YOU_GAVE'
      );
      assert.match(
        content,
        /backgroundColor:\s*colors\.statusCreditSoft/,
        'Opening balance toggle must use statusCreditSoft for YOU_GOT'
      );
    });
  });
});
