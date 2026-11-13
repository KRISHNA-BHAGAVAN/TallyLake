import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { colors, radii, spacing } from '../theme/tokens';

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  variant?: 'primary' | 'secondary' | 'brandSoft';
}

export function Card({ children, style, variant = 'primary' }: CardProps) {
  let bgColor: string = colors.bgPrimary;
  let borderColor: string = colors.borderSubtle;

  if (variant === 'secondary') {
    bgColor = colors.bgSecondary;
  } else if (variant === 'brandSoft') {
    bgColor = colors.brandSoft;
    borderColor = '#D4E2FF';
  }

  return (
    <View style={[styles.card, { backgroundColor: bgColor, borderColor }, style]}>{children}</View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
});
