import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { spacing } from '../../theme/tokens';
import { AUTH_BRAND } from './AuthScreenLayout';

interface Props {
  current: number;
  labels: string[];
}

/** "Step 2 of 3 · Verify" with a segmented progress bar. */
export function StepProgress({ current, labels }: Props) {
  return (
    <View style={styles.wrapper}>
      <View style={styles.bars}>
        {labels.map((label, i) => (
          <View key={label} style={[styles.bar, i < current && styles.barActive]} />
        ))}
      </View>
      <Text style={styles.caption}>
        Step {current} of {labels.length}: {labels[current - 1]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginBottom: spacing.md },
  bars: { flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: '#E5E7EB' },
  barActive: { backgroundColor: AUTH_BRAND },
  caption: { fontSize: 12, color: '#6B7280', marginTop: 6, fontWeight: '600' },
});
