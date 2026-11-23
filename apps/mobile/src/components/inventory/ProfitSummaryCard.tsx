import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ChevronRight, TrendingUp, TrendingDown } from 'lucide-react-native';
import { formatINR, formatQuantity, type ProfitSummary } from '@tally-lake/core';
import { colors, spacing, typography } from '../../theme/tokens';

/** "This week's total profit" with units sold and a link to the profit tracker. */
export function ProfitSummaryCard({
  title,
  summary,
  onMore,
}: {
  title: string;
  summary: ProfitSummary;
  onMore: () => void;
}) {
  const loss = summary.profitMinor < 0;
  const tone = loss ? colors.statusDebit : colors.statusCredit;
  const Trend = loss ? TrendingDown : TrendingUp;
  return (
    <View style={[styles.card, { borderLeftColor: tone }]}>
      <Text style={styles.title}>{title}</Text>
      <View style={styles.row}>
        <View style={styles.metric}>
          <Text style={[styles.amount, { color: tone }]}>{formatINR(summary.profitMinor)}</Text>
          <Text style={styles.label}>{loss ? 'Total Loss Amount' : 'Total Profit Amount'}</Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.amount}>{formatQuantity(summary.unitsSold)}</Text>
          <Text style={styles.label}>Stocks Sold</Text>
        </View>
        <Trend size={36} color={tone} strokeWidth={1.6} />
      </View>
      <TouchableOpacity style={styles.more} onPress={onMore} accessibilityRole="button">
        <Text style={styles.moreText}>VIEW MORE</Text>
        <ChevronRight size={18} color={colors.brandPrimary} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.bgPrimary,
    borderLeftWidth: 4,
    padding: spacing.lg,
    marginTop: spacing.sm,
  },
  title: { ...typography.caption, color: colors.textPrimary, fontWeight: '700', letterSpacing: 1 },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.md },
  metric: { flex: 1 },
  amount: { ...typography.amountMedium, color: colors.textPrimary },
  label: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
    alignSelf: 'flex-start',
  },
  moreText: { ...typography.bodyMedium, color: colors.brandPrimary, fontWeight: '700' },
});
