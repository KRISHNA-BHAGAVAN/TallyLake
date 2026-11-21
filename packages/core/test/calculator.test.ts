import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateCalculator,
  evaluateCalculatorExpression,
  reduceCalculatorInput,
  MAX_TRANSACTION_RUPEES,
} from '../src/calculator';
import { buildEntrySmsMessage } from '../src/reminders';

describe('Calculator Engine — Milestone M10 Feature F40', () => {
  describe('1. Arithmetic Parsing & Precedence Rules', () => {
    it('evaluates single integer and decimal numbers', () => {
      const res1 = evaluateCalculator('500');
      assert.strictEqual(res1.isValid, true);
      assert.strictEqual(res1.result, 500);
      assert.strictEqual(res1.amountMinor, 50000);

      const res2 = evaluateCalculator('12.50');
      assert.strictEqual(res2.isValid, true);
      assert.strictEqual(res2.result, 12.5);
      assert.strictEqual(res2.amountMinor, 1250);
    });

    it('evaluates addition and subtraction', () => {
      const res = evaluateCalculator('100 + 50 - 25');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 125);
      assert.strictEqual(res.amountMinor, 12500);
    });

    it('enforces precedence: multiplication before addition (100 + 50 * 2 = 200)', () => {
      const res = evaluateCalculator('100 + 50 * 2');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 200);
      assert.strictEqual(res.amountMinor, 20000);
    });

    it('enforces precedence: division before subtraction (200 - 100 / 2 = 150)', () => {
      const res = evaluateCalculator('200 - 100 / 2');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 150);
      assert.strictEqual(res.amountMinor, 15000);
    });

    it('handles localized operator symbols (× and ÷)', () => {
      const res = evaluateCalculator('150 × 2 ÷ 3');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 100);
      assert.strictEqual(res.amountMinor, 10000);
    });

    it('handles binary and postfix percentage calculations', () => {
      // Infix binary percentage
      const resInfix = evaluateCalculator('500 % 10');
      assert.strictEqual(resInfix.isValid, true);
      assert.strictEqual(resInfix.result, 50);
      assert.strictEqual(resInfix.amountMinor, 5000);

      // Multiplicative postfix percentage: A * B% = (A * B) / 100
      const resMul = evaluateCalculator('500 * 10%');
      assert.strictEqual(resMul.isValid, true);
      assert.strictEqual(resMul.result, 50);
      assert.strictEqual(resMul.amountMinor, 5000);

      // Postfix percentage as leading factor: B% * A = (B / 100) * A
      const resLead = evaluateCalculator('50% * 200');
      assert.strictEqual(resLead.isValid, true);
      assert.strictEqual(resLead.result, 100);
      assert.strictEqual(resLead.amountMinor, 10000);

      // Division with percentage: A / B% = A / (B / 100)
      const resDiv = evaluateCalculator('100 / 50%');
      assert.strictEqual(resDiv.isValid, true);
      assert.strictEqual(resDiv.result, 200);

      // Standalone percentages
      assert.strictEqual(evaluateCalculator('50%').result, 0.5);
      assert.strictEqual(evaluateCalculator('10%').result, 0.1);
    });

    it('evaluates contextual addition and subtraction percentages (markup & discount)', () => {
      // Contextual addition (GST / Tax markup): A + B% = A + (A * B) / 100
      const resAdd = evaluateCalculator('200 + 18%');
      assert.strictEqual(resAdd.isValid, true);
      assert.strictEqual(resAdd.result, 236);
      assert.strictEqual(resAdd.amountMinor, 23600);

      // Contextual subtraction (Discount): A - B% = A - (A * B) / 100
      const resSub = evaluateCalculator('200 - 10%');
      assert.strictEqual(resSub.isValid, true);
      assert.strictEqual(resSub.result, 180);
      assert.strictEqual(resSub.amountMinor, 18000);

      // Multi-step addition with percentage
      const resMultiAdd = evaluateCalculator('100 + 200 + 18%');
      assert.strictEqual(resMultiAdd.isValid, true);
      assert.strictEqual(resMultiAdd.result, 354);

      // Multi-step mixed operators with percentage
      const resMixed1 = evaluateCalculator('100 + 50 * 10%');
      assert.strictEqual(resMixed1.isValid, true);
      assert.strictEqual(resMixed1.result, 105);

      const resMixed2 = evaluateCalculator('100 * 2 + 18%');
      assert.strictEqual(resMixed2.isValid, true);
      assert.strictEqual(resMixed2.result, 236);
    });

    it('tokenizes numbers with leading decimal dots (.5, 10+.5, .5*2)', () => {
      const resLeadingDot = evaluateCalculator('.5');
      assert.strictEqual(resLeadingDot.isValid, true);
      assert.strictEqual(resLeadingDot.result, 0.5);
      assert.strictEqual(resLeadingDot.amountMinor, 50);

      const resAddDot = evaluateCalculator('10 + .5');
      assert.strictEqual(resAddDot.isValid, true);
      assert.strictEqual(resAddDot.result, 10.5);
      assert.strictEqual(resAddDot.amountMinor, 1050);

      const resMulDot = evaluateCalculator('.5 * 2');
      assert.strictEqual(resMulDot.isValid, true);
      assert.strictEqual(resMulDot.result, 1);
      assert.strictEqual(resMulDot.amountMinor, 100);
    });

    it('evaluates expression prefix when trailing operator is present during live typing', () => {
      const res = evaluateCalculator('100 +');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 100);
    });
  });

  describe('2. Invariants: Bounds, Division by Zero, Negative Amounts', () => {
    it('detects division by zero and returns error / 0 without crashing', () => {
      const res = evaluateCalculator('100 / 0');
      assert.strictEqual(res.isValid, false);
      assert.strictEqual(res.error, 'DIVISION_BY_ZERO');
      assert.strictEqual(res.result, 0);
      assert.strictEqual(res.amountMinor, 0);
    });

    it('rejects negative results by default for ledger entries', () => {
      const res = evaluateCalculator('100 - 200');
      assert.strictEqual(res.isValid, false);
      assert.strictEqual(res.error, 'NEGATIVE_AMOUNT');
      assert.strictEqual(res.result, -100);
    });

    it('allows negative results when explicitly enabled', () => {
      const res = evaluateCalculator('100 - 200', { allowNegative: true });
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, -100);
      assert.strictEqual(res.amountMinor, -10000);
    });

    it('enforces maximum minor units bounds (₹10 Crore)', () => {
      const res = evaluateCalculator('100000001'); // ₹10,00,00,001
      assert.strictEqual(res.isValid, false);
      assert.strictEqual(res.error, 'MAX_BOUND_EXCEEDED');

      const validBoundary = evaluateCalculator(String(MAX_TRANSACTION_RUPEES));
      assert.strictEqual(validBoundary.isValid, true);
      assert.strictEqual(validBoundary.result, 100000000);
      assert.strictEqual(validBoundary.amountMinor, 10000000000);
    });

    it('always outputs pure integer paise', () => {
      const res = evaluateCalculator('10 / 3');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(Number.isInteger(res.amountMinor), true);
      assert.strictEqual(res.amountMinor, 333); // 3.3333... rounded to 333 paise
    });

    it('rejects malformed syntax: consecutive binary operators, %%, unconsumed tokens, and leading operators', () => {
      const invalidExpressions = [
        '100++50',
        '100*/50',
        '100+-50',
        '100//50',
        '100**50',
        '100+*50',
        '100%%50',
        '100++',
        '10..5',
        '+100',
        '*50',
        '%50',
        '10$5',
      ];

      for (const expr of invalidExpressions) {
        const res = evaluateCalculator(expr);
        assert.strictEqual(res.isValid, false, `Expected isValid: false for expression "${expr}"`);
        assert.strictEqual(
          res.error,
          'INVALID_SYNTAX',
          `Expected error: 'INVALID_SYNTAX' for expression "${expr}"`
        );
      }
    });
  });

  describe('3. State Reducer: reduceCalculatorInput', () => {
    it('handles digit appending and 2-decimal limit', () => {
      let expr = '';
      expr = reduceCalculatorInput(expr, '1');
      expr = reduceCalculatorInput(expr, '2');
      expr = reduceCalculatorInput(expr, '.');
      expr = reduceCalculatorInput(expr, '5');
      expr = reduceCalculatorInput(expr, '0');
      // Attempting 3rd decimal digit should be rejected
      expr = reduceCalculatorInput(expr, '9');
      assert.strictEqual(expr, '12.50');
    });

    it('handles decimal point (.) on empty or trailing operator', () => {
      assert.strictEqual(reduceCalculatorInput('', '.'), '0.');
      assert.strictEqual(reduceCalculatorInput('10+', '.'), '10+0.');
      assert.strictEqual(reduceCalculatorInput('10', '.'), '10.');
      assert.strictEqual(reduceCalculatorInput('10.5', '.'), '10.5'); // Prevent multiple dots
    });

    it('replaces consecutive operators', () => {
      let expr = '100+';
      expr = reduceCalculatorInput(expr, '-');
      assert.strictEqual(expr, '100-');
      expr = reduceCalculatorInput(expr, '×');
      assert.strictEqual(expr, '100*');
    });

    it('handles double zero key (00) and enforces 2-decimal paise boundary', () => {
      let expr = '5';
      expr = reduceCalculatorInput(expr, '00');
      assert.strictEqual(expr, '500');

      // 00 on empty segment produces single 0
      assert.strictEqual(reduceCalculatorInput('', '00'), '0');

      // 00 after operator produces single 0
      assert.strictEqual(reduceCalculatorInput('100+', '00'), '100+0');

      // If 1 decimal place exists, append single '0' to satisfy 2-decimal paise boundary
      assert.strictEqual(reduceCalculatorInput('10.5', '00'), '10.50');

      // If already at 2 decimal places, ignore 00
      assert.strictEqual(reduceCalculatorInput('10.50', '00'), '10.50');

      // If decimal point with 0 decimal places, append '00'
      assert.strictEqual(reduceCalculatorInput('10.', '00'), '10.00');
    });

    it('handles percentage key (%) and allows appending binary operators after %', () => {
      // Append % after digits
      assert.strictEqual(reduceCalculatorInput('50', '%'), '50%');

      // Duplicate % is rejected
      assert.strictEqual(reduceCalculatorInput('50%', '%'), '50%');

      // Binary operator can be appended after % (e.g. 50% * 200)
      assert.strictEqual(reduceCalculatorInput('50%', '*'), '50%*');

      // Replacing binary operator after %
      assert.strictEqual(reduceCalculatorInput('50%*', '+'), '50%+');

      // Completing expression and evaluating
      assert.strictEqual(reduceCalculatorInput('50%*', '2'), '50%*2');
      assert.strictEqual(reduceCalculatorInput('50%*2', '='), '1');
    });

    it('handles AC and Backspace', () => {
      assert.strictEqual(reduceCalculatorInput('12345', '⌫'), '1234');
      assert.strictEqual(reduceCalculatorInput('12345', 'AC'), '');
      assert.strictEqual(reduceCalculatorInput('12345', 'C'), '');
    });

    it('handles object-based state and action payloads', () => {
      const state = { expr: '100+' };
      const next = reduceCalculatorInput(state, { type: 'KEY', key: '50' });
      assert.strictEqual(next.expr, '100+50');
    });

    it('evaluates expression on equals key (=)', () => {
      const res = reduceCalculatorInput('100+50', '=');
      assert.strictEqual(res, '150');
    });
  });

  describe('4. SMS Reminder Alert Builder (Missing Screens parity)', () => {
    it('builds standard SMS transaction alert for YOU_GAVE', () => {
      const sms = buildEntrySmsMessage({
        partyName: 'Amma',
        amountMinor: 10000,
        entryType: 'YOU_GAVE',
        entryDate: '2026-10-25T13:27:00Z',
        totalBalanceMinor: 10000,
        businessName: 'Sri Krishna Foods',
      });

      assert.match(sms, /Hi\. Entry added for Rs -100 on 25 Oct\. Total dues : Rs \+100\./);
      assert.match(sms, /Check history: https:\/\/tallylake\.com\/t\/amma/);
      assert.match(sms, /Thank you/);
      assert.match(sms, /Sri Krishna Foods/);
    });

    it('builds standard SMS transaction alert for YOU_GOT', () => {
      const sms = buildEntrySmsMessage({
        partyName: 'Rajesh Kumar',
        amountMinor: 50000,
        entryType: 'YOU_GOT',
        entryDate: '2026-11-16T10:00:00Z',
        totalBalanceMinor: 0,
        businessName: 'Sri Krishna Foods',
      });

      assert.match(sms, /Hi\. Entry added for Rs \+500 on 16 Nov\. Total dues : Rs \+0\./);
      assert.match(sms, /Check history: https:\/\/tallylake\.com\/t\/rajesh-kumar/);
    });
  });
});
