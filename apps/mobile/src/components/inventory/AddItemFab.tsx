import React from 'react';
import { Text, TouchableOpacity, StyleSheet } from 'react-native';
import { PackagePlus, Wrench } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../../theme/tokens';

/** Floating "Add Product" / "Add Service" button. */
export function AddItemFab({
  kind,
  onPress,
  bottom,
}: {
  kind: 'PRODUCT' | 'SERVICE';
  onPress: () => void;
  bottom: number;
}) {
  const Icon = kind === 'SERVICE' ? Wrench : PackagePlus;
  return (
    <TouchableOpacity
      style={[styles.fab, { bottom }]}
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
    >
      <Icon size={20} color={colors.textInverse} />
      <Text style={styles.text}>{kind === 'SERVICE' ? 'ADD SERVICE' : 'ADD PRODUCT'}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md + 2,
    borderRadius: radii.full,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  text: {
    ...typography.bodyMedium,
    color: colors.textInverse,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
});
