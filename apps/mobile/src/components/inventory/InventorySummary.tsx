import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { formatINR, formatQuantity } from '@tally-lake/core';
import { colors, radii, spacing, typography } from '../../theme/tokens';

function Cell({ value, label, tone }: { value: string; label: string; tone?: 'warn' }) {
  return (
    <View style={styles.cell}>
      <Text
        style={[styles.value, tone === 'warn' && styles.warn]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

/** Products: stock value (at cost), low stock count and a reports link. */
export function ProductSummary(props: {
  stockValueMinor: number;
  lowStockCount: number;
  onReports: () => void;
}) {
  return (
    <View style={styles.card}>
      <Cell value={formatINR(props.stockValueMinor)} label="Total Stock Value" />
      <View style={styles.divider} />
      <Cell
        value={String(props.lowStockCount)}
        label="Low Stock Items"
        tone={props.lowStockCount ? 'warn' : undefined}
      />
      <View style={styles.divider} />
      <TouchableOpacity
        style={[styles.cell, styles.link]}
        onPress={props.onReports}
        accessibilityRole="button"
      >
        <Text style={styles.linkText}>View Reports</Text>
        <ChevronRight size={18} color={colors.brandPrimary} />
      </TouchableOpacity>
    </View>
  );
}

/** Services: units and amount billed this month. */
export function ServiceSummary(props: { count: number; amountMinor: number }) {
  return (
    <View style={styles.card}>
      <Cell value={formatQuantity(props.count)} label="Net Monthly Sales" />
      <View style={styles.divider} />
      <Cell value={formatINR(props.amountMinor)} label="Net Monthly Sales (Rs)" />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    backgroundColor: colors.bgCard,
    borderRadius: radii.lg,
    marginHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs },
  divider: { width: 1, backgroundColor: colors.borderSubtle },
  value: { ...typography.headingSmall, color: colors.textPrimary },
  warn: { color: colors.statusWarning },
  label: { ...typography.caption, color: colors.textSecondary, marginTop: 2, textAlign: 'center' },
  link: { flexDirection: 'row', gap: 2 },
  linkText: { ...typography.caption, color: colors.brandPrimary, fontWeight: '700' },
});
