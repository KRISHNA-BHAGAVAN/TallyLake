import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Vibration, Platform } from 'react-native';
import { Delete } from 'lucide-react-native';
import { colors, radii, spacing } from '../theme/tokens';

export interface CalculatorKeypadProps {
  onKeyPress: (key: string) => void;
  onClear: () => void;
  onBackspace: () => void;
  onEvaluate?: () => void;
  testID?: string;
}

/**
 * 20-Key Inline Financial Calculator Keypad (4 columns x 5 rows)
 * Matching Missing Screens/You Gave.jpeg & You Got.jpeg:
 * - Row 1: AC, ÷, ×, ⌫
 * - Row 2: 7, 8, 9, -
 * - Row 3: 4, 5, 6, +
 * - Row 4: 1, 2, 3, %
 * - Row 5: 0, 00, ., =
 */
export function CalculatorKeypad({
  onKeyPress,
  onClear,
  onBackspace,
  onEvaluate,
  testID,
}: CalculatorKeypadProps) {
  const triggerHaptic = () => {
    try {
      if (Platform.OS === 'android') {
        Vibration.vibrate(10);
      }
    } catch {}
  };

  const handleKey = (key: string) => {
    triggerHaptic();
    onKeyPress(key);
  };

  const handleClear = () => {
    triggerHaptic();
    onClear();
  };

  const handleBackspace = () => {
    triggerHaptic();
    onBackspace();
  };

  const handleEquals = () => {
    triggerHaptic();
    if (onEvaluate) {
      onEvaluate();
    } else {
      onKeyPress('=');
    }
  };

  return (
    <View style={styles.container} testID={testID}>
      {/* Row 1: AC, ÷, ×, ⌫ */}
      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.key, styles.funcKey]}
          onPress={handleClear}
          activeOpacity={0.7}
          testID="calc-key-ac"
        >
          <Text style={[styles.keyText, styles.funcKeyText]}>AC</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.opKey]}
          onPress={() => handleKey('/')}
          activeOpacity={0.7}
          testID="calc-key-div"
        >
          <Text style={styles.opKeyText}>÷</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.opKey]}
          onPress={() => handleKey('*')}
          activeOpacity={0.7}
          testID="calc-key-mul"
        >
          <Text style={styles.opKeyText}>×</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.funcKey]}
          onPress={handleBackspace}
          activeOpacity={0.7}
          testID="calc-key-backspace"
        >
          <Delete size={22} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* Row 2: 7, 8, 9, - */}
      <View style={styles.row}>
        <TouchableOpacity style={styles.key} onPress={() => handleKey('7')} activeOpacity={0.7}>
          <Text style={styles.keyText}>7</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={() => handleKey('8')} activeOpacity={0.7}>
          <Text style={styles.keyText}>8</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={() => handleKey('9')} activeOpacity={0.7}>
          <Text style={styles.keyText}>9</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.accentKey]}
          onPress={() => handleKey('-')}
          activeOpacity={0.7}
          testID="calc-key-minus"
        >
          <Text style={styles.accentKeyText}>-</Text>
        </TouchableOpacity>
      </View>

      {/* Row 3: 4, 5, 6, + */}
      <View style={styles.row}>
        <TouchableOpacity style={styles.key} onPress={() => handleKey('4')} activeOpacity={0.7}>
          <Text style={styles.keyText}>4</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={() => handleKey('5')} activeOpacity={0.7}>
          <Text style={styles.keyText}>5</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={() => handleKey('6')} activeOpacity={0.7}>
          <Text style={styles.keyText}>6</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.accentKey]}
          onPress={() => handleKey('+')}
          activeOpacity={0.7}
          testID="calc-key-plus"
        >
          <Text style={styles.accentKeyText}>+</Text>
        </TouchableOpacity>
      </View>

      {/* Row 4: 1, 2, 3, % */}
      <View style={styles.row}>
        <TouchableOpacity style={styles.key} onPress={() => handleKey('1')} activeOpacity={0.7}>
          <Text style={styles.keyText}>1</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={() => handleKey('2')} activeOpacity={0.7}>
          <Text style={styles.keyText}>2</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={() => handleKey('3')} activeOpacity={0.7}>
          <Text style={styles.keyText}>3</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.opKey]}
          onPress={() => handleKey('%')}
          activeOpacity={0.7}
          testID="calc-key-percent"
        >
          <Text style={styles.opKeyText}>%</Text>
        </TouchableOpacity>
      </View>

      {/* Row 5: 0, 00, ., = */}
      <View style={styles.row}>
        <TouchableOpacity style={styles.key} onPress={() => handleKey('0')} activeOpacity={0.7}>
          <Text style={styles.keyText}>0</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.key}
          onPress={() => handleKey('00')}
          activeOpacity={0.7}
          testID="calc-key-double-zero"
        >
          <Text style={styles.keyText}>00</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.key}
          onPress={() => handleKey('.')}
          activeOpacity={0.7}
          testID="calc-key-dot"
        >
          <Text style={styles.keyText}>.</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.accentKey]}
          onPress={handleEquals}
          activeOpacity={0.7}
          testID="calc-key-equals"
        >
          <Text style={styles.accentKeyText}>=</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/**
 * @deprecated Legacy linear arithmetic evaluator without operator precedence.
 * Retained strictly for backward compatibility with legacy tests.
 * Production UI code MUST use evaluateCalculator from @tally-lake/core.
 */
export function evaluateExpression(expr: string): {
  result: number | null;
  displayFormula: string;
} {
  if (!expr || !expr.trim()) {
    return { result: null, displayFormula: '' };
  }

  const cleaned = expr.replace(/\s+/g, '');
  // Match numbers (including leading dots like .5) and operators
  const tokens = cleaned.match(/(?:\d+\.?\d*|\.\d+|[+\-*/%])/g);
  if (!tokens || tokens.length === 0) {
    return { result: null, displayFormula: '' };
  }

  try {
    let currentVal = parseFloat(tokens[0]!);
    if (isNaN(currentVal)) return { result: null, displayFormula: '' };

    let i = 1;
    while (i < tokens.length) {
      const op = tokens[i];
      const nextToken = tokens[i + 1];
      if (!nextToken) break;
      const nextVal = parseFloat(nextToken);
      if (isNaN(nextVal)) break;

      switch (op) {
        case '+':
          currentVal += nextVal;
          break;
        case '-':
          currentVal -= nextVal;
          break;
        case '*':
          currentVal *= nextVal;
          break;
        case '/':
          if (nextVal !== 0) currentVal /= nextVal;
          break;
        case '%':
          currentVal = (currentVal * nextVal) / 100;
          break;
      }
      i += 2;
    }

    const rounded = Math.round(currentVal * 100) / 100;
    const formulaDisplay = cleaned
      .replace(/\*/g, ' × ')
      .replace(/\//g, ' ÷ ')
      .replace(/\+/g, ' + ')
      .replace(/-/g, ' - ')
      .replace(/%/g, ' % ');

    return {
      result: rounded,
      displayFormula: `${formulaDisplay} = ${rounded}`,
    };
  } catch {
    return { result: null, displayFormula: '' };
  }
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#EEF2F6',
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: '#CBD5E1',
  },
  row: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginVertical: 3,
  },
  key: {
    flex: 1,
    height: 50,
    backgroundColor: '#FFFFFF',
    borderRadius: radii.sm,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
  },
  keyText: {
    fontFamily: 'Segoe UI',
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
  },
  funcKey: {
    backgroundColor: '#DCE7F5',
  },
  funcKeyText: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    color: '#1E293B',
    fontWeight: '700',
  },
  opKey: {
    backgroundColor: '#DCE7F5',
  },
  opKeyText: {
    fontFamily: 'Segoe UI',
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
  },
  accentKey: {
    backgroundColor: '#0052CC',
  },
  accentKeyText: {
    fontFamily: 'Segoe UI',
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
