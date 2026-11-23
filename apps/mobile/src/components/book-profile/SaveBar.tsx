import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Button } from '../Button';
import { colors, spacing } from '../../theme/tokens';

interface Props {
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  bottomInset: number;
  title?: string;
}

/** Full-width primary action pinned to the bottom of edit screens. */
export function SaveBar({ onPress, loading, disabled, bottomInset, title = 'Save' }: Props) {
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(bottomInset, spacing.lg) }]}>
      <Button title={title} onPress={onPress} loading={loading} disabled={disabled} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.bgPrimary,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
});
