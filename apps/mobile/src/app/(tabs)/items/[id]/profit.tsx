import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Info } from 'lucide-react-native';
import { formatINR, formatQuantity } from '@tally-lake/core';
import { totalTaxPercent } from '@tally-lake/contracts';
import { useItem } from '../../../../inventory/use-inventory';
import { profitFor } from '../../../../inventory/inventory-metrics';
import {
  CustomDateButton,
  PeriodChips,
  type PeriodValue,
} from '../../../../components/inventory/PeriodFilter';
import { resolvePeriod } from '../../../../components/inventory/period-range';
import { colors, radii, spacing, typography } from '../../../../theme/tokens';

/** Profit, units sold, total purchase cost vs total sale value for a period. */
export default function ProfitTrackerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { item, view, loading } = useItem(id);
  const [period, setPeriod] = useState<PeriodValue>({ type: 'THIS_WEEK' });

  const range = useMemo(() => resolvePeriod(period), [period]);
  const summary = useMemo(
    () => (view ? profitFor(view, range.from, range.to) : null),
    [view, range]
  );

  if (loading || !item || !summary) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <ActivityIndicator style={styles.loader} color={colors.brandPrimary} />
      </View>
    );
  }

  const loss = summary.profitMinor < 0;
  const tone = loss ? colors.statusDebit : colors.statusCredit;
  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, spacing.md) + spacing.sm }]}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Go back" hitSlop={12}>
          <ArrowLeft size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <View style={styles.titleRow}>
          <View style={styles.flex}>
            <Text style={styles.title}>Profit Tracker</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {item.name}
            </Text>
          </View>
          <CustomDateButton value={period} onChange={setPeriod} />
        </View>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}>
        <PeriodChips value={period} onChange={setPeriod} />
        <View style={styles.card}>
          <Text style={[styles.big, { color: tone }]}>{formatINR(summary.profitMinor)}</Text>
          <Text style={styles.caption}>
            {loss ? 'Total loss on this item' : 'Total profit on this item'}
          </Text>
          <View style={styles.divider} />
          <Text style={styles.sold}>
            {range.label}: You sold{' '}
            <Text style={styles.bold}>
              {formatQuantity(summary.unitsSold)} {item.unit}
            </Text>{' '}
            of this item
          </Text>
        </View>
        <View style={[styles.card, styles.split]}>
          <View style={styles.half}>
            <Text style={styles.amount}>{formatINR(summary.totalPurchaseMinor)}</Text>
            <Text style={styles.caption}>Total Purchase Price</Text>
          </View>
          <View style={styles.vDivider} />
          <View style={styles.half}>
            <Text style={[styles.amount, { color: colors.brandPrimary }]}>
              {formatINR(summary.totalSaleMinor)}
            </Text>
            <Text style={styles.caption}>Total Sale Price</Text>
          </View>
        </View>
        <View style={styles.note}>
          <Info size={16} color={colors.textSecondary} />
          <Text style={styles.noteText}>
            Profit = sale value minus the average purchase cost of the units sold
            {summary.excludesTax ? ` (amounts exclude ${totalTaxPercent(item)}% tax)` : ''}.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgCanvas },
  flex: { flex: 1 },
  loader: { marginTop: spacing.xxxl },
  header: {
    backgroundColor: colors.bgPrimary,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: spacing.lg,
    gap: spacing.md,
  },
  title: { ...typography.headingLarge, color: colors.textPrimary },
  subtitle: { ...typography.bodyLarge, color: colors.textSecondary },
  card: {
    backgroundColor: colors.bgPrimary,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    padding: spacing.lg,
    alignItems: 'center',
  },
  big: { ...typography.amountLarge },
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  divider: {
    alignSelf: 'stretch',
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginVertical: spacing.md,
  },
  sold: { ...typography.bodyMedium, color: colors.textPrimary, textAlign: 'center' },
  bold: { fontWeight: '700' },
  split: { flexDirection: 'row', paddingHorizontal: 0 },
  half: { flex: 1, alignItems: 'center' },
  vDivider: { width: 1, alignSelf: 'stretch', backgroundColor: colors.borderSubtle },
  amount: { ...typography.amountMedium, color: colors.textPrimary },
  note: { flexDirection: 'row', gap: spacing.sm, marginHorizontal: spacing.lg },
  noteText: { ...typography.caption, color: colors.textSecondary, flex: 1 },
});
