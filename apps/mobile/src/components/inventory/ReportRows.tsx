import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { formatINR, formatQuantity } from '@tally-lake/core';
import type { ProfitLossRow, StockSummaryRow } from '../../inventory/inventory-reports';
import { colors, spacing, typography } from '../../theme/tokens';

/** Totals strip at the top of a report. */
export function ReportTotals({
  cells,
}: {
  cells: Array<{ label: string; value: string; tone?: string }>;
}) {
  return (
    <View style={styles.totals}>
      {cells.map((c) => (
        <View key={c.label} style={styles.total}>
          <Text
            style={[styles.totalValue, c.tone ? { color: c.tone } : null]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {c.value}
          </Text>
          <Text style={styles.totalLabel}>{c.label}</Text>
        </View>
      ))}
    </View>
  );
}

export function StockReportRow({ row, low }: { row: StockSummaryRow; low?: boolean }) {
  return (
    <View style={styles.row}>
      <View style={styles.main}>
        <Text style={styles.name}>{row.name}</Text>
        <Text style={styles.meta}>
          {low
            ? `Alert at ${formatQuantity(row.threshold ?? 0)} ${row.unit}`
            : `Avg. cost ${formatINR(row.averageCostMinor)} / ${row.unit}`}
        </Text>
      </View>
      <View style={styles.side}>
        <Text style={[styles.value, row.lowStock && styles.warn]}>
          {formatQuantity(row.stock)} {row.unit}
        </Text>
        <Text style={styles.meta}>{formatINR(row.stockValueMinor)}</Text>
      </View>
    </View>
  );
}

export function ProfitReportRow({ row }: { row: ProfitLossRow }) {
  const loss = row.profitMinor < 0;
  return (
    <View style={styles.row}>
      <View style={styles.main}>
        <Text style={styles.name}>{row.name}</Text>
        <Text style={styles.meta}>
          Sold {formatQuantity(row.unitsSold)} {row.unit} | Cost {formatINR(row.totalPurchaseMinor)}{' '}
          | Sale {formatINR(row.totalSaleMinor)}
        </Text>
      </View>
      <View style={styles.side}>
        <Text style={[styles.value, { color: loss ? colors.statusDebit : colors.statusCredit }]}>
          {formatINR(row.profitMinor)}
        </Text>
        <Text style={styles.meta}>{loss ? 'Loss' : 'Profit'}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  totals: {
    flexDirection: 'row',
    backgroundColor: colors.bgPrimary,
    paddingVertical: spacing.lg,
    marginBottom: spacing.sm,
  },
  total: { flex: 1, alignItems: 'center', paddingHorizontal: spacing.xs },
  totalValue: { ...typography.headingSmall, color: colors.textPrimary },
  totalLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgPrimary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  main: { flex: 1, paddingRight: spacing.md },
  side: { alignItems: 'flex-end' },
  name: { ...typography.bodyLarge, color: colors.textPrimary, fontWeight: '600' },
  meta: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  value: { ...typography.bodyLarge, color: colors.textPrimary, fontWeight: '700' },
  warn: { color: colors.statusWarning },
});
