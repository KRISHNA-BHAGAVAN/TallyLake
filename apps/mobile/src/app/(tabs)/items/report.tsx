import React, { useMemo, useState } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatINR } from '@tally-lake/core';
import { useAuth } from '../../../auth/auth-context';
import { useInventory } from '../../../inventory/use-inventory';
import {
  REPORT_TITLES,
  buildLowStockReport,
  buildProfitLossReport,
  buildReportHtml,
  buildStockSummary,
  type InventoryReportType,
} from '../../../inventory/inventory-reports';
import { renderHtmlToPdf, sharePartyStatementPdf } from '../../../services/pdf-statement';
import { ProfileHeader } from '../../../components/book-profile/ProfileHeader';
import { SaveBar } from '../../../components/book-profile/SaveBar';
import {
  CustomDateButton,
  PeriodChips,
  type PeriodValue,
} from '../../../components/inventory/PeriodFilter';
import { resolvePeriod } from '../../../components/inventory/period-range';
import {
  ProfitReportRow,
  ReportTotals,
  StockReportRow,
} from '../../../components/inventory/ReportRows';
import { colors, spacing, typography } from '../../../theme/tokens';

const TYPES: InventoryReportType[] = ['STOCK_SUMMARY', 'LOW_STOCK', 'PROFIT_LOSS'];

export default function InventoryReportScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { type: raw } = useLocalSearchParams<{ type?: string }>();
  const type: InventoryReportType = TYPES.includes(raw as InventoryReportType)
    ? (raw as InventoryReportType)
    : 'STOCK_SUMMARY';
  const { business } = useAuth();
  const { views, loading } = useInventory('PRODUCT');
  const [period, setPeriod] = useState<PeriodValue>({ type: 'THIS_MONTH' });
  const [sharing, setSharing] = useState(false);
  const range = useMemo(() => resolvePeriod(period), [period]);

  const stock = useMemo(() => buildStockSummary(views), [views]);
  const low = useMemo(() => buildLowStockReport(views), [views]);
  const pl = useMemo(() => buildProfitLossReport(views, range.from, range.to), [views, range]);

  const share = async () => {
    setSharing(true);
    try {
      const html = buildReportHtml(type, views, {
        bookName: business?.name ?? 'My Business',
        period: type === 'PROFIT_LOSS' ? range.label : undefined,
        from: range.from,
        to: range.to,
      });
      const uri = await renderHtmlToPdf(html);
      await sharePartyStatementPdf(uri, REPORT_TITLES[type]);
    } catch (err) {
      Alert.alert('Could not create PDF', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setSharing(false);
    }
  };

  const isPL = type === 'PROFIT_LOSS';
  const totals = isPL
    ? [
        { label: 'Total Purchase', value: formatINR(pl.totalPurchaseMinor) },
        { label: 'Total Sale', value: formatINR(pl.totalSaleMinor) },
        {
          label: pl.profitMinor < 0 ? 'Net Loss' : 'Net Profit',
          value: formatINR(pl.profitMinor),
          tone: pl.profitMinor < 0 ? colors.statusDebit : colors.statusCredit,
        },
      ]
    : type === 'LOW_STOCK'
      ? [{ label: 'Low Stock Items', value: String(low.rows.length), tone: colors.statusWarning }]
      : [
          { label: 'Items', value: String(stock.rows.length) },
          { label: 'Stock Value (cost)', value: formatINR(stock.totalStockValueMinor) },
          { label: 'Stock Value (sale)', value: formatINR(stock.totalSaleValueMinor) },
        ];
  const data: any[] = isPL ? pl.rows : type === 'LOW_STOCK' ? low.rows : stock.rows;

  return (
    <View style={styles.container}>
      <ProfileHeader
        title={REPORT_TITLES[type]}
        topInset={insets.top}
        onBack={() => router.back()}
      />
      {loading ? (
        <ActivityIndicator style={styles.loader} color={colors.brandPrimary} />
      ) : (
        <FlatList
          data={data}
          keyExtractor={(r) => r.id}
          ListHeaderComponent={
            <View>
              {isPL ? (
                <View style={styles.periodRow}>
                  <View style={styles.flex}>
                    <PeriodChips value={period} onChange={setPeriod} />
                  </View>
                </View>
              ) : null}
              {isPL ? (
                <View style={styles.customRow}>
                  <Text style={styles.period}>{range.label}</Text>
                  <CustomDateButton value={period} onChange={setPeriod} />
                </View>
              ) : null}
              <ReportTotals cells={totals} />
            </View>
          }
          renderItem={({ item }) =>
            isPL ? (
              <ProfitReportRow row={item} />
            ) : (
              <StockReportRow row={item} low={type === 'LOW_STOCK'} />
            )
          }
          ListEmptyComponent={
            <Text style={styles.empty}>
              {isPL
                ? 'No sales in this period.'
                : type === 'LOW_STOCK'
                  ? 'No items are low on stock.'
                  : 'No products added yet.'}
            </Text>
          }
          ListFooterComponent={
            isPL || type === 'STOCK_SUMMARY' ? (
              <Text style={styles.footnote}>
                Stock value and cost use the average purchase price. Amounts exclude GST for items
                whose prices include tax.
              </Text>
            ) : null
          }
        />
      )}
      <SaveBar
        title="Share PDF"
        onPress={share}
        loading={sharing}
        disabled={loading}
        bottomInset={insets.bottom}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgCanvas },
  flex: { flex: 1 },
  loader: { marginTop: spacing.xxxl },
  periodRow: { flexDirection: 'row', alignItems: 'center' },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  period: { ...typography.bodyMedium, color: colors.textSecondary },
  empty: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    textAlign: 'center',
    padding: spacing.xxl,
  },
  footnote: { ...typography.caption, color: colors.textMuted, padding: spacing.lg },
});
