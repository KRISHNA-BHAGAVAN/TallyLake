import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Delete } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/tokens';

interface CalculatorKeypadProps {
  onKeyPress: (key: string) => void;
  onClear: () => void;
  onBackspace: () => void;
  onEvaluate: () => void;
}

export function CalculatorKeypad({
  onKeyPress,
  onClear,
  onBackspace,
  onEvaluate,
}: CalculatorKeypadProps) {
  return (
    <View style={styles.container}>
      {/* Row 1: Special Memory & Clear & Backspace */}
      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.key, styles.funcKey]}
          onPress={onClear}
          activeOpacity={0.7}
        >
          <Text style={[styles.keyText, styles.funcKeyText]}>C</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.funcKey]}
          onPress={() => onKeyPress('M+')}
          activeOpacity={0.7}
        >
          <Text style={[styles.keyText, styles.funcKeyText]}>M+</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.funcKey]}
          onPress={() => onKeyPress('M-')}
          activeOpacity={0.7}
        >
          <Text style={[styles.keyText, styles.funcKeyText]}>M-</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.funcKey]}
          onPress={onBackspace}
          activeOpacity={0.7}
        >
          <Delete size={20} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* Row 2: 7, 8, 9, ÷, % */}
      <View style={styles.row}>
        <TouchableOpacity style={styles.key} onPress={() => onKeyPress('7')} activeOpacity={0.7}>
          <Text style={styles.keyText}>7</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={() => onKeyPress('8')} activeOpacity={0.7}>
          <Text style={styles.keyText}>8</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={() => onKeyPress('9')} activeOpacity={0.7}>
          <Text style={styles.keyText}>9</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.opKey]}
          onPress={() => onKeyPress('/')}
          activeOpacity={0.7}
        >
          <Text style={styles.opKeyText}>÷</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.opKey]}
          onPress={() => onKeyPress('%')}
          activeOpacity={0.7}
        >
          <Text style={styles.opKeyText}>%</Text>
        </TouchableOpacity>
      </View>

      {/* Row 3: 4, 5, 6, × */}
      <View style={styles.row}>
        <TouchableOpacity style={styles.key} onPress={() => onKeyPress('4')} activeOpacity={0.7}>
          <Text style={styles.keyText}>4</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={() => onKeyPress('5')} activeOpacity={0.7}>
          <Text style={styles.keyText}>5</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={() => onKeyPress('6')} activeOpacity={0.7}>
          <Text style={styles.keyText}>6</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.opKey, { flex: 2 }]}
          onPress={() => onKeyPress('*')}
          activeOpacity={0.7}
        >
          <Text style={styles.opKeyText}>×</Text>
        </TouchableOpacity>
      </View>

      {/* Row 4: 1, 2, 3, - */}
      <View style={styles.row}>
        <TouchableOpacity style={styles.key} onPress={() => onKeyPress('1')} activeOpacity={0.7}>
          <Text style={styles.keyText}>1</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={() => onKeyPress('2')} activeOpacity={0.7}>
          <Text style={styles.keyText}>2</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={() => onKeyPress('3')} activeOpacity={0.7}>
          <Text style={styles.keyText}>3</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.accentKey, { flex: 2 }]}
          onPress={() => onKeyPress('-')}
          activeOpacity={0.7}
        >
          <Text style={styles.accentKeyText}>-</Text>
        </TouchableOpacity>
      </View>

      {/* Row 5: 0, ., =, + */}
      <View style={styles.row}>
        <TouchableOpacity style={styles.key} onPress={() => onKeyPress('0')} activeOpacity={0.7}>
          <Text style={styles.keyText}>0</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={() => onKeyPress('.')} activeOpacity={0.7}>
          <Text style={styles.keyText}>.</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.key} onPress={onEvaluate} activeOpacity={0.7}>
          <Text style={styles.keyText}>=</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.key, styles.accentKey, { flex: 2 }]}
          onPress={() => onKeyPress('+')}
          activeOpacity={0.7}
        >
          <Text style={styles.accentKeyText}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/**
 * Safely evaluates basic financial arithmetic expressions (e.g. "100 * 2 + 50")
 * without using dangerous eval() or Function constructors.
 */
export function evaluateExpression(expr: string): {
  result: number | null;
  displayFormula: string;
} {
  if (!expr || !expr.trim()) {
    return { result: null, displayFormula: '' };
  }

  const cleaned = expr.replace(/\s+/g, '');
  // Match numbers and operators
  const tokens = cleaned.match(/(\d+\.?\d*|[+\-*/%])/g);
  if (!tokens || tokens.length === 0) {
    return { result: null, displayFormula: '' };
  }

  try {
    // Convert tokens to numbers & operators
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
    height: 48,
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
