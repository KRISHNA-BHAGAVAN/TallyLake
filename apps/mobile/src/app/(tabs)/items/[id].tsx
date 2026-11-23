import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Pencil } from 'lucide-react-native';
import { periodRange } from '@tally-lake/core';
import { useAuth } from '../../../auth/auth-context';
import { useItem, useSyncSoon } from '../../../inventory/use-inventory';
import { profitFor } from '../../../inventory/inventory-metrics';
import { ItemThumb } from '../../../components/inventory/ItemThumb';
import { ItemInfoGrid } from '../../../components/inventory/ItemInfoGrid';
import { ProfitSummaryCard } from '../../../components/inventory/ProfitSummaryCard';
import {
  LedgerEntryRow,
  OpeningRow,
  formatLedgerTime,
} from '../../../components/inventory/LedgerEntryRow';
import { StockMovementSheet } from '../../../components/inventory/StockMovementSheet';
import { Button } from '../../../components/Button';
import { colors, spacing, typography } from '../../../theme/tokens';

export default function ItemDetailsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { item, movements, view, loading, reload } = useItem(id);
  const syncSoon = useSyncSoon();
  const [sheet, setSheet] = useState<'STOCK_IN' | 'STOCK_OUT' | null>(null);

  const week = useMemo(() => {
    if (!view) return null;
    const { from, to } = periodRange('THIS_WEEK');
    return profitFor(view, from, to);
  }, [view]);
  const rows = useMemo(() => (view ? [...view.ledger.rows].reverse() : []), [view]);

  const header = (
    <View style={[styles.topBar, { paddingTop: Math.max(insets.top, spacing.md) + spacing.sm }]}>
      <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Go back" hitSlop={12}>
        <ArrowLeft size={24} color={colors.textPrimary} />
      </TouchableOpacity>
      {item ? (
        <TouchableOpacity
          style={styles.edit}
          onPress={() => router.push({ pathname: '/items/[id]/edit', params: { id: item.id } })}
          accessibilityRole="button"
        >
          <Pencil size={18} color={colors.brandPrimary} />
          <Text style={styles.editText}>
            {item.kind === 'SERVICE' ? 'EDIT SERVICE' : 'EDIT PRODUCT'}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );

  if (loading || !item || !view) {
    return (
      <View style={styles.container}>
        {header}
        {loading ? (
          <ActivityIndicator style={styles.loader} color={colors.brandPrimary} />
        ) : (
          <Text style={styles.missing}>This item was deleted.</Text>
        )}
      </View>
    );
  }

  const isProduct = item.kind === 'PRODUCT';
  const openingDate = item.openingStockDate
    ? formatLedgerTime(`${item.openingStockDate}T00:00:00`).split(' · ')[0]!
    : formatLedgerTime(item.createdAt);

  return (
    <View style={styles.container}>
      {header}
      <FlatList
        data={isProduct ? rows : []}
        keyExtractor={(r) => r.movement.id}
        contentContainerStyle={{ paddingBottom: spacing.xl }}
        ListHeaderComponent={
          <View>
            <View style={styles.nameRow}>
              <View style={styles.flex}>
                <Text style={styles.nameLabel}>{isProduct ? 'Item Name' : 'Service Name'}</Text>
                <Text style={styles.name}>{item.name}</Text>
              </View>
              <ItemThumb uri={item.photoUri} kind={item.kind} size={72} />
            </View>
            <ItemInfoGrid view={view} />
            {isProduct && week ? (
              <ProfitSummaryCard
                title="THIS WEEK'S TOTAL PROFIT"
                summary={week}
                onMore={() =>
                  router.push({ pathname: '/items/[id]/profit', params: { id: item.id } })
                }
              />
            ) : null}
            {isProduct ? (
              <View style={styles.ledgerHead}>
                <Text style={[styles.ledgerLabel, styles.flex16]}>STOCKS</Text>
                <Text style={[styles.ledgerLabel, styles.flex]}>STOCK OUT</Text>
                <Text style={[styles.ledgerLabel, styles.flex]}>STOCK IN</Text>
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item: row }) => <LedgerEntryRow row={row} unit={item.unit} />}
        ListFooterComponent={
          isProduct ? (
            <OpeningRow date={openingDate} quantity={item.openingStock} unit={item.unit} />
          ) : null
        }
      />
      {isProduct ? (
        <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          <Button
            title="STOCK IN"
            variant="got"
            onPress={() => setSheet('STOCK_IN')}
            style={styles.flex}
          />
          <Button
            title="STOCK OUT"
            variant="gave"
            onPress={() => setSheet('STOCK_OUT')}
            style={styles.flex}
          />
        </View>
      ) : null}
      {sheet ? (
        <StockMovementSheet
          visible
          type={sheet}
          item={item}
          movements={movements}
          currentStock={view.stock}
          userId={user?.id}
          onClose={() => setSheet(null)}
          onSaved={() => {
            void reload();
            syncSoon();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgCanvas },
  flex: { flex: 1 },
  flex16: { flex: 1.6 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    backgroundColor: colors.bgPrimary,
  },
  edit: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  editText: { ...typography.bodyMedium, color: colors.brandPrimary, fontWeight: '700' },
  loader: { marginTop: spacing.xxxl },
  missing: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xxxl,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgPrimary,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  nameLabel: { ...typography.caption, color: colors.textSecondary },
  name: { ...typography.headingMedium, color: colors.textPrimary, marginTop: 2 },
  ledgerHead: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg + spacing.md,
    paddingVertical: spacing.md,
  },
  ledgerLabel: { ...typography.caption, color: colors.textSecondary, fontWeight: '700' },
  bottom: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.bgPrimary,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
});
