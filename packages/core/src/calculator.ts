/**
 * Financial Arithmetic Calculator Engine
 * Evaluates +, -, ×, ÷, % expressions safely without eval() or Function constructors.
 * Enforces Indian Rupee minor units (paise) integer invariants and precedence rules.
 */

export interface CalculatorResult {
  result: number | null; // Value in rupees (e.g. 150.50)
  amountMinor: number | null; // Value in paise (e.g. 15050)
  displayFormula: string; // e.g. "100 × 2 + 50 = 250"
  isValid: boolean;
  error?: 'DIVISION_BY_ZERO' | 'MAX_BOUND_EXCEEDED' | 'NEGATIVE_AMOUNT' | 'INVALID_SYNTAX';
}

export interface CalculatorOptions {
  allowNegative?: boolean;
  maxBoundRupees?: number;
}

export const MAX_TRANSACTION_RUPEES = 100_000_000; // ₹10 Crore

/**
 * Evaluates an arithmetic expression adhering to standard operator precedence
 * (multiplication/division before addition/subtraction, financial percentage calculations).
 */
export function evaluateCalculator(expr: string, options?: CalculatorOptions): CalculatorResult {
  if (!expr || !expr.trim()) {
    return { result: null, amountMinor: null, displayFormula: '', isValid: false };
  }

  const maxBound = options?.maxBoundRupees ?? MAX_TRANSACTION_RUPEES;
  const allowNegative = options?.allowNegative ?? false;

  // Normalize operators: '×' -> '*', '÷' -> '/'
  const normalized = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');

  // Tokenize numbers (including leading dots like .5), decimals, and operators
  const rawTokens = normalized.match(/(?:\d+\.?\d*|\.\d+|[+\-*/%])/g);
  if (!rawTokens || rawTokens.length === 0) {
    return { result: null, amountMinor: null, displayFormula: '', isValid: false };
  }

  // Reject stray unparseable characters (e.g. "10$5", "10#5")
  if (rawTokens.join('') !== normalized) {
    return {
      result: null,
      amountMinor: null,
      displayFormula: '',
      isValid: false,
      error: 'INVALID_SYNTAX',
    };
  }

  const isOp = (t: string | undefined): boolean => !!t && ['+', '-', '*', '/', '%'].includes(t);
  const isBinaryOp = (t: string | undefined): boolean => !!t && ['+', '-', '*', '/'].includes(t);

  // Expression cannot start with an operator
  if (isOp(rawTokens[0])) {
    return {
      result: null,
      amountMinor: null,
      displayFormula: '',
      isValid: false,
      error: 'INVALID_SYNTAX',
    };
  }

  // Validate token sequence syntax: reject consecutive operators, %%, and consecutive numbers
  for (let k = 0; k < rawTokens.length - 1; k++) {
    const cur = rawTokens[k];
    const next = rawTokens[k + 1];

    // Binary operator cannot be followed by any operator (+ +, + *, + %, etc.)
    if (isBinaryOp(cur) && isOp(next)) {
      return {
        result: null,
        amountMinor: null,
        displayFormula: '',
        isValid: false,
        error: 'INVALID_SYNTAX',
      };
    }
    // Consecutive % % is invalid
    if (cur === '%' && next === '%') {
      return {
        result: null,
        amountMinor: null,
        displayFormula: '',
        isValid: false,
        error: 'INVALID_SYNTAX',
      };
    }
    // Two numbers without operator is invalid (e.g. from "10..5" -> ["10.", ".5"])
    if (!isOp(cur) && !isOp(next)) {
      return {
        result: null,
        amountMinor: null,
        displayFormula: '',
        isValid: false,
        error: 'INVALID_SYNTAX',
      };
    }
  }

  // Filter single trailing binary operator when user is in the middle of live typing (e.g. "100+")
  // Note: Do NOT pop '%' as it is a valid postfix modifier on a completed number
  const tokens = [...rawTokens];
  while (tokens.length > 0 && isBinaryOp(tokens[tokens.length - 1])) {
    if (tokens.length === 1) {
      return {
        result: null,
        amountMinor: null,
        displayFormula: '',
        isValid: false,
        error: 'INVALID_SYNTAX',
      };
    }
    tokens.pop();
  }

  if (tokens.length === 0) {
    return { result: null, amountMinor: null, displayFormula: '', isValid: false };
  }

  try {
    // Parse into structured tokens: NumToken or OpToken
    interface NumToken {
      type: 'num';
      val: number;
      isPercent: boolean;
    }
    interface OpToken {
      type: 'op';
      val: '+' | '-' | '*' | '/' | '%';
    }
    type Token = NumToken | OpToken;

    const structured: Token[] = [];
    let idx = 0;
    while (idx < tokens.length) {
      const tok = tokens[idx]!;
      if (isBinaryOp(tok)) {
        structured.push({ type: 'op', val: tok as '+' | '-' | '*' | '/' });
        idx++;
      } else if (tok === '%') {
        // Infix % between two numbers
        structured.push({ type: 'op', val: '%' });
        idx++;
      } else {
        const numVal = parseFloat(tok);
        if (isNaN(numVal)) {
          return {
            result: null,
            amountMinor: null,
            displayFormula: '',
            isValid: false,
            error: 'INVALID_SYNTAX',
          };
        }
        // Check if followed by postfix %
        if (idx + 1 < tokens.length && tokens[idx + 1] === '%') {
          const afterPercent = tokens[idx + 2];
          const isNextNum = afterPercent !== undefined && !isOp(afterPercent);
          if (isNextNum) {
            // Infix %: push number, next token (%) will be handled as op
            structured.push({ type: 'num', val: numVal, isPercent: false });
            idx++;
          } else {
            // Postfix %: attach isPercent = true, consume %
            structured.push({ type: 'num', val: numVal, isPercent: true });
            idx += 2;
          }
        } else {
          structured.push({ type: 'num', val: numVal, isPercent: false });
          idx++;
        }
      }
    }

    // Step 1: Precedence Pass — Evaluate high precedence (*, /, infix %, and multiplicative postfix %)
    const pass1: Token[] = [];
    let errorDetected: CalculatorResult['error'];
    let i = 0;

    while (i < structured.length) {
      const item = structured[i]!;

      if (item.type === 'num') {
        const nextTokForCheck = structured[i + 1];
        const hasHighPrecedenceOp =
          nextTokForCheck?.type === 'op' && ['*', '/', '%'].includes(nextTokForCheck.val);

        if (hasHighPrecedenceOp) {
          let currentVal = item.isPercent ? item.val / 100 : item.val;

          while (i + 2 < structured.length) {
            const opTok = structured[i + 1];
            if (!opTok || opTok.type !== 'op' || !['*', '/', '%'].includes(opTok.val)) {
              break;
            }
            const op = opTok.val;
            const nextTok = structured[i + 2];
            if (!nextTok || nextTok.type !== 'num') break;

            const nextVal = nextTok.isPercent ? nextTok.val / 100 : nextTok.val;

            if (op === '*') {
              currentVal = currentVal * nextVal;
            } else if (op === '/') {
              if (nextVal === 0) {
                errorDetected = 'DIVISION_BY_ZERO';
                break;
              }
              currentVal = currentVal / nextVal;
            } else if (op === '%') {
              currentVal = (currentVal * nextVal) / 100;
            }
            i += 2;
          }

          if (errorDetected) break;
          pass1.push({ type: 'num', val: currentVal, isPercent: false });
        } else {
          pass1.push(item);
        }
      } else {
        pass1.push(item);
      }
      i++;
    }

    if (errorDetected === 'DIVISION_BY_ZERO') {
      return {
        result: 0,
        amountMinor: 0,
        displayFormula: `${expr} = Error (÷0)`,
        isValid: false,
        error: 'DIVISION_BY_ZERO',
      };
    }

    // Step 2: Low Precedence Pass — Evaluate + and -
    const firstNum = pass1[0];
    if (!firstNum || firstNum.type !== 'num') {
      return {
        result: null,
        amountMinor: null,
        displayFormula: '',
        isValid: false,
        error: 'INVALID_SYNTAX',
      };
    }

    let finalVal = firstNum.isPercent ? firstNum.val / 100 : firstNum.val;
    let j = 1;

    while (j < pass1.length) {
      const opTok = pass1[j];
      const nextTok = pass1[j + 1];

      if (!opTok || opTok.type !== 'op' || !nextTok || nextTok.type !== 'num') {
        return {
          result: null,
          amountMinor: null,
          displayFormula: '',
          isValid: false,
          error: 'INVALID_SYNTAX',
        };
      }

      let delta: number;
      if (nextTok.isPercent) {
        // Contextual financial percentage: Base * Rate / 100
        delta = (finalVal * nextTok.val) / 100;
      } else {
        delta = nextTok.val;
      }

      if (opTok.val === '+') {
        finalVal += delta;
      } else if (opTok.val === '-') {
        finalVal -= delta;
      } else {
        return {
          result: null,
          amountMinor: null,
          displayFormula: '',
          isValid: false,
          error: 'INVALID_SYNTAX',
        };
      }
      j += 2;
    }

    if (j !== pass1.length) {
      return {
        result: null,
        amountMinor: null,
        displayFormula: '',
        isValid: false,
        error: 'INVALID_SYNTAX',
      };
    }

    const rounded = Math.round(finalVal * 100) / 100;
    const amountMinor = Math.round(rounded * 100);

    if (!allowNegative && rounded < 0) {
      return {
        result: rounded,
        amountMinor,
        displayFormula: `${expr} = ${rounded}`,
        isValid: false,
        error: 'NEGATIVE_AMOUNT',
      };
    }

    if (rounded > maxBound) {
      return {
        result: rounded,
        amountMinor,
        displayFormula: `${expr} = ${rounded}`,
        isValid: false,
        error: 'MAX_BOUND_EXCEEDED',
      };
    }

    const formulaDisplay = normalized
      .replace(/\*/g, ' × ')
      .replace(/\//g, ' ÷ ')
      .replace(/\+/g, ' + ')
      .replace(/-/g, ' - ')
      .replace(/%/g, ' % ')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      result: rounded,
      amountMinor,
      displayFormula: `${formulaDisplay} = ${rounded}`,
      isValid: true,
    };
  } catch {
    return {
      result: null,
      amountMinor: null,
      displayFormula: '',
      isValid: false,
      error: 'INVALID_SYNTAX',
    };
  }
}

/**
 * Primary calculator expression evaluator.
 * Returns CalculatorResult with evaluated rupees, paise integer, and display formula.
 */
export function evaluateCalculatorExpression(
  expr: string,
  options?: CalculatorOptions
): CalculatorResult {
  return evaluateCalculator(expr, options);
}

/**
 * Pure state transition reducer for calculator input strings.
 * Supports both reduceCalculatorInput(expr, key) and reduceCalculatorInput(state, action).
 */
export function reduceCalculatorInput(
  stateOrExpr: string | { expr: string },
  actionOrKey: string | { type?: string; key?: string }
): any {
  const isObjectState = typeof stateOrExpr === 'object' && stateOrExpr !== null;
  const currentExpr = isObjectState ? stateOrExpr.expr || '' : (stateOrExpr as string) || '';

  let key = '';
  if (typeof actionOrKey === 'string') {
    key = actionOrKey;
  } else if (typeof actionOrKey === 'object' && actionOrKey !== null) {
    key = actionOrKey.key || actionOrKey.type || '';
  }

  let nextExpr = currentExpr;

  if (key === 'AC' || key === 'C' || key === 'CLEAR') {
    nextExpr = '';
  } else if (key === 'BACKSPACE' || key === '⌫' || key === 'DELETE') {
    nextExpr = currentExpr.slice(0, -1);
  } else if (key === '=') {
    const evalRes = evaluateCalculator(currentExpr);
    if (evalRes.isValid && evalRes.result !== null) {
      nextExpr = String(evalRes.result);
    }
  } else if (key === '%') {
    if (!currentExpr) {
      nextExpr = '';
    } else {
      const lastChar = currentExpr.slice(-1);
      // Can only append % directly after a digit
      if (/\d/.test(lastChar)) {
        nextExpr = currentExpr + '%';
      }
    }
  } else {
    const isBinaryOp = (ch: string) => ['+', '-', '*', '/', '×', '÷'].includes(ch);
    const normalizedKey = key === '×' ? '*' : key === '÷' ? '/' : key;

    if (isBinaryOp(normalizedKey)) {
      if (!currentExpr) {
        nextExpr = '';
      } else {
        const lastChar = currentExpr.slice(-1);
        if (isBinaryOp(lastChar)) {
          nextExpr = currentExpr.slice(0, -1) + normalizedKey;
        } else {
          // Append operator (valid after digit or %)
          nextExpr = currentExpr + normalizedKey;
        }
      }
    } else if (key === '.') {
      const parts = currentExpr.split(/[+\-*/%×÷]/);
      const lastPart = parts[parts.length - 1] ?? '';
      if (!lastPart.includes('.')) {
        if (!lastPart) {
          nextExpr = currentExpr + '0.';
        } else {
          nextExpr = currentExpr + '.';
        }
      }
    } else if (key === '00') {
      const parts = currentExpr.split(/[+\-*/%×÷]/);
      const lastPart = parts[parts.length - 1] ?? '';
      if (lastPart && lastPart !== '0') {
        if (!lastPart.includes('.')) {
          nextExpr = currentExpr + '00';
        } else {
          const decimalPart = lastPart.split('.')[1] ?? '';
          if (decimalPart.length === 0) {
            nextExpr = currentExpr + '00';
          } else if (decimalPart.length === 1) {
            nextExpr = currentExpr + '0';
          }
          // If decimalPart.length >= 2, already at 2-decimal limit; do not append
        }
      } else if (!currentExpr || !lastPart) {
        nextExpr = currentExpr ? currentExpr + '0' : '0';
      }
    } else if (/^\d+$/.test(key)) {
      const parts = currentExpr.split(/[+\-*/%×÷]/);
      const lastPart = parts[parts.length - 1] ?? '';
      if (!lastPart.includes('.') || lastPart.split('.')[1]!.length < 2) {
        nextExpr = currentExpr + key;
      }
    }
  }

  if (isObjectState) {
    return { ...stateOrExpr, expr: nextExpr };
  }
  return nextExpr;
}
