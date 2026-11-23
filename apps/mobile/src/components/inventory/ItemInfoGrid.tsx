import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { gstLabel } from '@tally-lake/contracts';
import { formatINR, formatQuantity } from '@tally-lake/core';
import type { ItemView } from '../../inventory/inventory-metrics';
import { colors, spacing, typography } from '../../theme/tokens';

function Cell({ label, value, suffix }: { label: string; value: string; suffix?: string }) {
  return (
    <View style={styles.cell}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
        {value}
        {suffix ? <Text style={styles.suffix}> {suffix}</Text> : null}
      </Text>
    </View>
  );
}

/** Key facts about an item in a 3-column grid. */
export function ItemInfoGrid({ view }: { view: ItemView }) {
  const { item } = view;
  const isProduct = item.kind === 'PRODUCT';
  const cells: Array<{ label: string; value: string; suffix?: string }> = isProduct
    ? [
        { label: 'Sale Price', value: formatINR(item.sellingPriceMinor) },
        { label: 'Purchase Price', value: formatINR(item.purchasePriceMinor) },
        { label: 'Stock Quantity', value: formatQuantity(view.stock), suffix: item.unit },
        { label: 'Stock Value', value: formatINR(view.stockValueMinor) },
        { label: 'Primary Unit', value: item.unit },
        { label: 'Secondary Unit', value: item.secondaryUnit ? `${item.secondaryUnit}` : 'None' },
        {
          label: 'Conversion',
          value: item.secondaryUnit ? `1 : ${formatQuantity(item.conversionRate ?? 0)}` : 'None',
        },
        {
          label: 'Low Stock',
          value:
            item.lowStockThreshold == null ? 'Not set' : formatQuantity(item.lowStockThreshold),
          suffix: item.lowStockThreshold == null ? undefined : item.unit,
        },
        { label: 'Avg. Cost', value: formatINR(view.ledger.averageCostMinor) },
        { label: 'HSN Code', value: item.hsnCode || 'None' },
        { label: 'GST%', value: gstLabel(item) ?? 'None' },
        { label: 'Tax', value: item.taxIncluded ? 'Included' : 'Excluded' },
      ]
    : [
        { label: 'Price', value: formatINR(item.sellingPriceMinor), suffix: `/ ${item.unit}` },
        { label: 'Unit', value: item.unit },
        { label: 'Tax', value: item.taxIncluded ? 'Included' : 'Excluded' },
        { label: 'SAC Code', value: item.hsnCode || 'None' },
        { label: 'GST%', value: gstLabel(item) ?? 'None' },
      ];
  return (
    <View style={styles.grid}>
      {cells.map((c) => (
        <Cell key={c.label} {...c} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: colors.bgPrimary,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  cell: {
    width: '33.33%',
    paddingVertical: spacing.md,
    paddingRight: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  label: { ...typography.caption, color: colors.textSecondary },
  value: { ...typography.headingSmall, color: colors.textPrimary, marginTop: 2 },
  suffix: { ...typography.caption, color: colors.textSecondary },
});
