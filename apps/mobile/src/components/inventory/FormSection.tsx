import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing, typography } from '../../theme/tokens';

/** White card section separated by the canvas background, with optional title. */
export function FormSection({
  title,
  right,
  children,
}: {
  title?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      {title || right ? (
        <View style={styles.head}>
          {title ? <Text style={styles.title}>{title}</Text> : <View />}
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Two equal columns. */
export function Columns({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.columns}>
      {React.Children.map(children, (child) => (
        <View style={styles.column}>{child}</View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    backgroundColor: colors.bgPrimary,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
    marginBottom: spacing.sm,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  title: { ...typography.headingSmall, color: colors.textPrimary },
  columns: { flexDirection: 'row', gap: spacing.md },
  column: { flex: 1 },
});
