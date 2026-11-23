import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { colors, spacing, typography } from '../../theme/tokens';

interface Props {
  title: string;
  topInset: number;
  onBack: () => void;
}

/** Brand-colored app bar with back arrow, used by all book-profile screens. */
export function ProfileHeader({ title, topInset, onBack }: Props) {
  return (
    <View style={[styles.bar, { paddingTop: Math.max(topInset, spacing.md) + spacing.sm }]}>
      <TouchableOpacity
        onPress={onBack}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityRole="button"
        accessibilityLabel="Go back"
      >
        <ArrowLeft size={24} color={colors.textInverse} />
      </TouchableOpacity>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.brandPrimary,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  title: {
    ...typography.headingMedium,
    color: colors.textInverse,
    marginLeft: spacing.lg,
    flex: 1,
  },
});
