import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  evaluateCalculator,
  evaluateCalculatorExpression,
  reduceCalculatorInput,
  MAX_TRANSACTION_RUPEES,
} from '../../packages/core/src/calculator';

describe('Milestone M10 Adversarial Challenger 1: Calculator Remediation Verification Suite', () => {
  const rootDir = process.cwd();

  // =========================================================================
  // Scope 1: Percentage Math Stress Test
  // =========================================================================
  describe('Scope 1: Percentage Math Stress Test', () => {
    it('1.1: evaluates standard percentage multiplication: 500*10% = 50', () => {
      const res = evaluateCalculator('500*10%');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 50);
      assert.strictEqual(res.amountMinor, 5000);
      assert.strictEqual(res.displayFormula, '500 × 10 % = 50');
    });

    it('1.2: evaluates contextual markup (addition): 200+18% = 236', () => {
      const res = evaluateCalculator('200+18%');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 236);
      assert.strictEqual(res.amountMinor, 23600);
      assert.strictEqual(res.displayFormula, '200 + 18 % = 236');
    });

    it('1.3: evaluates contextual discount (subtraction): 200-10% = 180', () => {
      const res = evaluateCalculator('200-10%');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 180);
      assert.strictEqual(res.amountMinor, 18000);
      assert.strictEqual(res.displayFormula, '200 - 10 % = 180');
    });

    it('1.4: evaluates percentage as leading factor: 50%*200 = 100', () => {
      const res = evaluateCalculator('50%*200');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 100);
      assert.strictEqual(res.amountMinor, 10000);
      assert.strictEqual(res.displayFormula, '50 % × 200 = 100');
    });

    it('1.5: evaluates division by percentage: 100/50% = 200', () => {
      const res = evaluateCalculator('100/50%');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 200);
      assert.strictEqual(res.amountMinor, 20000);
      assert.strictEqual(res.displayFormula, '100 ÷ 50 % = 200');
    });

    it('1.6: evaluates standalone percentage: 50% = 0.5', () => {
      const res = evaluateCalculator('50%');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 0.5);
      assert.strictEqual(res.amountMinor, 50);
      assert.strictEqual(res.displayFormula, '50 % = 0.5');
    });

    it('1.7: evaluates mixed precedence with percentage: 100+50*10% = 105', () => {
      // 50 * 10% = 5; 100 + 5 = 105
      const res = evaluateCalculator('100+50*10%');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 105);
      assert.strictEqual(res.amountMinor, 10500);
      assert.strictEqual(res.displayFormula, '100 + 50 × 10 % = 105');
    });

    it('1.8: evaluates chained addition with percentage: 100+200+18% = 354', () => {
      // (100 + 200) = 300; 300 + 18% = 300 + 54 = 354
      const res = evaluateCalculator('100+200+18%');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 354);
      assert.strictEqual(res.amountMinor, 35400);
      assert.strictEqual(res.displayFormula, '100 + 200 + 18 % = 354');
    });

    it('1.9: evaluates complex percentage combinations across multiple operators', () => {
      // Multiplication before addition markup: 100 * 2 + 18% = 200 + 36 = 236
      const c1 = evaluateCalculator('100 * 2 + 18%');
      assert.strictEqual(c1.isValid, true);
      assert.strictEqual(c1.result, 236);

      // Percentage factor then addition: 500 * 10% + 50 = 50 + 50 = 100
      const c2 = evaluateCalculator('500 * 10% + 50');
      assert.strictEqual(c2.isValid, true);
      assert.strictEqual(c2.result, 100);

      // Discount: 500 - 50% = 250
      const c3 = evaluateCalculator('500 - 50%');
      assert.strictEqual(c3.isValid, true);
      assert.strictEqual(c3.result, 250);

      // Chained percentage multiplication: 100 * 50% * 20% = 100 * 0.5 * 0.2 = 10
      const c4 = evaluateCalculator('100 * 50% * 20%');
      assert.strictEqual(c4.isValid, true);
      assert.strictEqual(c4.result, 10);

      // Infix binary percentage: 500 % 10 = 50
      const c5 = evaluateCalculator('500 % 10');
      assert.strictEqual(c5.isValid, true);
      assert.strictEqual(c5.result, 50);

      // Infix percentage mixed with addition: 500 % 10 + 20 = 70
      const c6 = evaluateCalculator('500 % 10 + 20');
      assert.strictEqual(c6.isValid, true);
      assert.strictEqual(c6.result, 70);

      // Infix percentage after addition: 100 + 500 % 10 = 150
      const c7 = evaluateCalculator('100 + 500 % 10');
      assert.strictEqual(c7.isValid, true);
      assert.strictEqual(c7.result, 150);

      // Zero percentage: 0% = 0, 100 + 0% = 100, 100 * 0% = 0
      assert.strictEqual(evaluateCalculator('0%').result, 0);
      assert.strictEqual(evaluateCalculator('100 + 0%').result, 100);
      assert.strictEqual(evaluateCalculator('100 * 0%').result, 0);

      // Sequential markup & discount: 100 + 20% - 10%
      // 100 + 20% = 120; 120 - 10% = 108
      const c8 = evaluateCalculator('100 + 20% - 10%');
      assert.strictEqual(c8.isValid, true);
      assert.strictEqual(c8.result, 108);

      // Sequential tax application: 200 + 18% + 18%
      // 200 + 18% = 236; 236 + 18% = 278.48
      const c9 = evaluateCalculator('200 + 18% + 18%');
      assert.strictEqual(c9.isValid, true);
      assert.strictEqual(c9.result, 278.48);
      assert.strictEqual(c9.amountMinor, 27848);

      // High precision decimal percentage: 100 + 2.5% = 102.5
      const c10 = evaluateCalculator('100 + 2.5%');
      assert.strictEqual(c10.isValid, true);
      assert.strictEqual(c10.result, 102.5);
      assert.strictEqual(c10.amountMinor, 10250);
    });
  });

  // =========================================================================
  // Scope 2: Leading Dots (.5, 10+.5, .5*2, .5+.5, .5/2)
  // =========================================================================
  describe('Scope 2: Leading Dots Tokenizer & Parsing', () => {
    it('2.1: evaluates standalone leading dot: .5 = 0.5 (₹0.50 / 50 paise)', () => {
      const res = evaluateCalculator('.5');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 0.5);
      assert.strictEqual(res.amountMinor, 50);
      assert.strictEqual(res.displayFormula, '.5 = 0.5');
    });

    it('2.2: evaluates addition with leading dot: 10+.5 = 10.5 (₹10.50 / 1050 paise)', () => {
      const res = evaluateCalculator('10+.5');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 10.5);
      assert.strictEqual(res.amountMinor, 1050);
      assert.strictEqual(res.displayFormula, '10 + .5 = 10.5');
    });

    it('2.3: evaluates multiplication with leading dot: .5*2 = 1 (₹1.00 / 100 paise)', () => {
      const res = evaluateCalculator('.5*2');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 1);
      assert.strictEqual(res.amountMinor, 100);
      assert.strictEqual(res.displayFormula, '.5 × 2 = 1');
    });

    it('2.4: evaluates addition of two leading dot numbers: .5+.5 = 1 (₹1.00 / 100 paise)', () => {
      const res = evaluateCalculator('.5+.5');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 1);
      assert.strictEqual(res.amountMinor, 100);
      assert.strictEqual(res.displayFormula, '.5 + .5 = 1');
    });

    it('2.5: evaluates division of leading dot number: .5/2 = 0.25 (₹0.25 / 25 paise)', () => {
      const res = evaluateCalculator('.5/2');
      assert.strictEqual(res.isValid, true);
      assert.strictEqual(res.result, 0.25);
      assert.strictEqual(res.amountMinor, 25);
      assert.strictEqual(res.displayFormula, '.5 ÷ 2 = 0.25');
    });

    it('2.6: evaluates edge cases of leading dots with percentages and decimals', () => {
      // .05 = ₹0.05 / 5 paise
      const res1 = evaluateCalculator('.05');
      assert.strictEqual(res1.isValid, true);
      assert.strictEqual(res1.result, 0.05);
      assert.strictEqual(res1.amountMinor, 5);

      // .5 + .25 = 0.75
      const res2 = evaluateCalculator('.5 + .25');
      assert.strictEqual(res2.isValid, true);
      assert.strictEqual(res2.result, 0.75);
      assert.strictEqual(res2.amountMinor, 75);

      // Trailing dot in live typing: 10. = 10
      const res3 = evaluateCalculator('10.');
      assert.strictEqual(res3.isValid, true);
      assert.strictEqual(res3.result, 10);
      assert.strictEqual(res3.amountMinor, 1000);

      // .5% * 200 = 1
      const res4 = evaluateCalculator('.5% * 200');
      assert.strictEqual(res4.isValid, true);
      assert.strictEqual(res4.result, 1);
      assert.strictEqual(res4.amountMinor, 100);
    });
  });

  // =========================================================================
  // Scope 3: Reducer 00 Key & 2-Decimal Limit
  // =========================================================================
  describe('Scope 3: Reducer 00 Key & 2-Decimal Limit', () => {
    it('3.1: reduceCalculatorInput("10.5", "00") appends single "0" to yield "10.50"', () => {
      const res = reduceCalculatorInput('10.5', '00');
      assert.strictEqual(res, '10.50');
    });

    it('3.2: reduceCalculatorInput("10.50", "00") does not append and preserves "10.50"', () => {
      const res = reduceCalculatorInput('10.50', '00');
      assert.strictEqual(res, '10.50');
    });

    it('3.3: reduceCalculatorInput("10.", "00") appends "00" to yield "10.00"', () => {
      const res = reduceCalculatorInput('10.', '00');
      assert.strictEqual(res, '10.00');
    });

    it('3.4: reduceCalculatorInput("10", "00") appends "00" to yield "1000"', () => {
      const res = reduceCalculatorInput('10', '00');
      assert.strictEqual(res, '1000');
    });

    it('3.5: reduceCalculatorInput("100+", "00") appends single "0" to yield "100+0"', () => {
      const res = reduceCalculatorInput('100+', '00');
      assert.strictEqual(res, '100+0');
    });

    it('3.6: verify 2-decimal limit is strictly invariant across repeated operations', () => {
      let expr = '10.5';
      expr = reduceCalculatorInput(expr, '00');
      assert.strictEqual(expr, '10.50');

      // Subsequent 00 key press is ignored
      expr = reduceCalculatorInput(expr, '00');
      assert.strictEqual(expr, '10.50');

      // Subsequent digit key press (e.g. '5') is ignored
      expr = reduceCalculatorInput(expr, '5');
      assert.strictEqual(expr, '10.50');

      // Subsequent dot key press ('.') is ignored
      expr = reduceCalculatorInput(expr, '.');
      assert.strictEqual(expr, '10.50');

      // Backspace removes one decimal
      expr = reduceCalculatorInput(expr, '⌫');
      assert.strictEqual(expr, '10.5');

      // Now adding digit '7' works -> 10.57
      expr = reduceCalculatorInput(expr, '7');
      assert.strictEqual(expr, '10.57');

      // Now adding 00 is blocked
      expr = reduceCalculatorInput(expr, '00');
      assert.strictEqual(expr, '10.57');
    });
  });

  // =========================================================================
  // Scope 4: Malformed Syntax Rejection
  // =========================================================================
  describe('Scope 4: Malformed Syntax Rejection', () => {
    const requiredInvalid = [
      '100++50',
      '100*/50',
      '100+-50',
      '100//50',
      '100**50',
      '100%%50',
      '100++',
    ];

    for (const expr of requiredInvalid) {
      it(`4.1: rejects malformed expression "${expr}" with INVALID_SYNTAX`, () => {
        const res = evaluateCalculator(expr);
        assert.strictEqual(res.isValid, false, `Expected isValid=false for "${expr}"`);
        assert.strictEqual(
          res.error,
          'INVALID_SYNTAX',
          `Expected error='INVALID_SYNTAX' for "${expr}"`
        );
      });
    }

    it('4.2: rejects consecutive operators, operator starts, stray characters, and double dots', () => {
      const additionalInvalid = [
        '100+*50',
        '100/*50',
        '100-%50',
        '100+%50',
        '100*%50',
        '100/%50',
        '+100',
        '*50',
        '/50',
        '%50',
        '10..5',
        '..5',
        '10.5.5',
        '100%%%50',
        '++100',
        '--100',
        '100$50',
        '100#50',
        '100@50',
      ];

      for (const expr of additionalInvalid) {
        const res = evaluateCalculator(expr);
        assert.strictEqual(res.isValid, false, `Expected isValid=false for "${expr}"`);
        assert.strictEqual(
          res.error,
          'INVALID_SYNTAX',
          `Expected error='INVALID_SYNTAX' for "${expr}"`
        );
      }
    });
  });

  // =========================================================================
  // Scope 5: Keystroke Fuzzing (1,500 random keystroke streams)
  // =========================================================================
  describe('Scope 5: Keystroke Fuzzing (1,500 Random Streams)', () => {
    it('executes 1,500 random keystroke streams without unhandled crashes or >2 decimals', () => {
      const allowedKeys = [
        '0',
        '1',
        '2',
        '3',
        '4',
        '5',
        '6',
        '7',
        '8',
        '9',
        '00',
        '.',
        '+',
        '-',
        '*',
        '/',
        '%',
        '⌫',
        'AC',
        '=',
        '×',
        '÷',
      ];

      const iterations = 1500;
      let totalKeysPressed = 0;

      for (let streamIdx = 0; streamIdx < iterations; streamIdx++) {
        const streamLength = 5 + Math.floor(Math.random() * 30);
        let expr = '';

        for (let k = 0; k < streamLength; k++) {
          const randomKey = allowedKeys[Math.floor(Math.random() * allowedKeys.length)]!;
          totalKeysPressed++;

          // 1. Reducer execution must not throw
          assert.doesNotThrow(() => {
            expr = reduceCalculatorInput(expr, randomKey);
          }, `reduceCalculatorInput threw on key "${randomKey}" with expr "${expr}"`);

          // 2. Invariant: No numeric token in expr can ever exceed 2 decimals
          const numericSegments = expr.split(/[+\-*/%×÷]/);
          for (const segment of numericSegments) {
            if (segment.includes('.')) {
              const decimals = segment.split('.')[1] ?? '';
              assert.ok(
                decimals.length <= 2,
                `Invariant violated: segment "${segment}" has ${decimals.length} decimals (exceeds 2) in expr "${expr}"`
              );
            }
          }
        }

        // 3. Evaluator execution must never throw uncaught exceptions
        assert.doesNotThrow(() => {
          const evalRes = evaluateCalculator(expr);
          if (evalRes.isValid) {
            assert.strictEqual(
              typeof evalRes.result,
              'number',
              `Valid result must be number for expr "${expr}"`
            );
            assert.strictEqual(
              Number.isInteger(evalRes.amountMinor),
              true,
              `amountMinor must be integer paise for expr "${expr}"`
            );
          } else if (evalRes.error) {
            assert.ok(
              [
                'DIVISION_BY_ZERO',
                'MAX_BOUND_EXCEEDED',
                'NEGATIVE_AMOUNT',
                'INVALID_SYNTAX',
              ].includes(evalRes.error),
              `Unexpected error "${evalRes.error}" for expr "${expr}"`
            );
          }
        }, `evaluateCalculator threw uncaught exception on fuzzed expr "${expr}"`);
      }

      assert.ok(
        totalKeysPressed >= 10000,
        `Tested ${totalKeysPressed} keys across ${iterations} streams`
      );
    });
  });

  // =========================================================================
  // Scope 6: Division by Zero & Financial Bounds
  // =========================================================================
  describe('Scope 6: Division by Zero & Bounds Invariants', () => {
    it('detects division by zero across multiple operator forms', () => {
      // 100 / 0
      const div0 = evaluateCalculator('100 / 0');
      assert.strictEqual(div0.isValid, false);
      assert.strictEqual(div0.error, 'DIVISION_BY_ZERO');

      // 100 ÷ 0
      const div0Loc = evaluateCalculator('100 ÷ 0');
      assert.strictEqual(div0Loc.isValid, false);
      assert.strictEqual(div0Loc.error, 'DIVISION_BY_ZERO');

      // 100 / 0%
      const div0Percent = evaluateCalculator('100 / 0%');
      assert.strictEqual(div0Percent.isValid, false);
      assert.strictEqual(div0Percent.error, 'DIVISION_BY_ZERO');
    });

    it('enforces maximum ₹10 Crore boundary strictly', () => {
      // Exactly 10 Crore
      const maxOk = evaluateCalculator(String(MAX_TRANSACTION_RUPEES));
      assert.strictEqual(maxOk.isValid, true);
      assert.strictEqual(maxOk.result, 100000000);
      assert.strictEqual(maxOk.amountMinor, 10000000000);

      // 10 Crore + 1 Paisa
      const maxExceeded = evaluateCalculator('100000000.01');
      assert.strictEqual(maxExceeded.isValid, false);
      assert.strictEqual(maxExceeded.error, 'MAX_BOUND_EXCEEDED');
    });

    it('rejects negative amounts unless explicitly permitted', () => {
      const neg = evaluateCalculator('100 - 250');
      assert.strictEqual(neg.isValid, false);
      assert.strictEqual(neg.error, 'NEGATIVE_AMOUNT');

      const negAllowed = evaluateCalculator('100 - 250', { allowNegative: true });
      assert.strictEqual(negAllowed.isValid, true);
      assert.strictEqual(negAllowed.result, -150);
      assert.strictEqual(negAllowed.amountMinor, -15000);
    });
  });

  // =========================================================================
  // Scope 7: Mobile Transaction Screen Parity & Validation Wiring
  // =========================================================================
  describe('Scope 7: Mobile Transaction Screen Parity & Validation Wiring', () => {
    const custScreenPath = path.join(
      rootDir,
      'apps/mobile/src/app/(tabs)/customers/[id]/transaction.tsx'
    );
    const suppScreenPath = path.join(
      rootDir,
      'apps/mobile/src/app/(tabs)/suppliers/[id]/transaction.tsx'
    );

    it('verifies neither customer nor supplier screen imports legacy evaluateExpression', () => {
      const custContent = fs.readFileSync(custScreenPath, 'utf8');
      const suppContent = fs.readFileSync(suppScreenPath, 'utf8');

      assert.strictEqual(
        custContent.includes('evaluateExpression'),
        false,
        'customers/[id]/transaction.tsx must not use evaluateExpression'
      );
      assert.strictEqual(
        suppContent.includes('evaluateExpression'),
        false,
        'suppliers/[id]/transaction.tsx must not use evaluateExpression'
      );
    });

    it('verifies both screens import evaluateCalculator and condition display on hasOperator', () => {
      const custContent = fs.readFileSync(custScreenPath, 'utf8');
      const suppContent = fs.readFileSync(suppScreenPath, 'utf8');

      assert.ok(custContent.includes('evaluateCalculator'));
      assert.ok(suppContent.includes('evaluateCalculator'));
      assert.ok(custContent.includes('hasOperator = /[+\\-*/%×÷]/.test(amountExpr)'));
      assert.ok(suppContent.includes('hasOperator = /[+\\-*/%×÷]/.test(amountExpr)'));
    });

    it('verifies both screens block save on invalid expressions in handleSave', () => {
      const custContent = fs.readFileSync(custScreenPath, 'utf8');
      const suppContent = fs.readFileSync(suppScreenPath, 'utf8');

      assert.ok(custContent.includes("calc.error === 'DIVISION_BY_ZERO'"));
      assert.ok(suppContent.includes("calc.error === 'DIVISION_BY_ZERO'"));
    });
  });
});
