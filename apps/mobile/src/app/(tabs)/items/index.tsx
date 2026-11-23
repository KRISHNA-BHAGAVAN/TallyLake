import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PackageOpen } from 'lucide-react-native';
import { periodRange, toLocalDate } from '@tally-lake/core';
import { useAuth } from '../../../auth/auth-context';
import { useInventory, useSyncSoon } from '../../../inventory/use-inventory';
import {
  filterAndSortItems,
  inventoryTotals,
  type ItemSort,
  type ItemView,
} from '../../../inventory/inventory-metrics';
import { getServiceSales, listMovements } from '../../../db/inventory-queries';
import { ItemsHeader } from '../../../components/inventory/ItemsHeader';
import { ProductSummary, ServiceSummary } from '../../../components/inventory/InventorySummary';
import { ItemsToolbar, StockFilterChips } from '../../../components/inventory/ItemsToolbar';
import { ItemCard } from '../../../components/inventory/ItemCard';
import { AddItemFab } from '../../../components/inventory/AddItemFab';
import { StockMovementSheet } from '../../../components/inventory/StockMovementSheet';
import type { StockMovement } from '@tally-lake/contracts';
import { colors, spacing, typography } from '../../../theme/tokens';

type Kind = 'PRODUCT' | 'SERVICE';
const PRODUCT_SORTS: ItemSort[] = [
  'NAME_ASC',
  'NAME_DESC',
  'STOCK_LOW',
  'STOCK_HIGH',
  'PRICE_HIGH',
  'PRICE_LOW',
  'RECENT',
];
const SERVICE_SORTS: ItemSort[] = ['NAME_ASC', 'NAME_DESC', 'PRICE_HIGH', 'PRICE_LOW', 'RECENT'];

export default function ItemsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { business, user } = useAuth();
  const [kind, setKind] = useState<Kind>('PRODUCT');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ItemSort>('NAME_ASC');
  const [lowOnly, setLowOnly] = useState(false);
  const [sales, setSales] = useState({ count: 0, amountMinor: 0 });
  const [movement, setMovement] = useState<{
    view: ItemView;
    type: 'STOCK_IN' | 'STOCK_OUT';
    moves: StockMovement[];
  } | null>(null);
  const { views, loading, reload, businessId } = useInventory(kind);
  const syncSoon = useSyncSoon();

  useFocusEffect(
    useCallback(() => {
      if (kind !== 'SERVICE' || !businessId) return;
      const { from } = periodRange('THIS_MONTH');
      void getServiceSales(businessId, toLocalDate(from), toLocalDate()).then(setSales);
    }, [kind, businessId])
  );

  const totals = useMemo(() => inventoryTotals(views), [views]);
  const shown = useMemo(
    () => filterAndSortItems(views, { query, sort, lowStockOnly: kind === 'PRODUCT' && lowOnly }),
    [views, query, sort, lowOnly, kind]
  );

  const openMovement = async (view: ItemView, type: 'STOCK_IN' | 'STOCK_OUT') => {
    setMovement({ view, type, moves: await listMovements(view.item.id) });
  };

  const changeKind = (k: Kind) => {
    setKind(k);
    setQuery('');
    setLowOnly(false);
    if (k === 'SERVICE' && !SERVICE_SORTS.includes(sort)) setSort('NAME_ASC');
  };

  const isProduct = kind === 'PRODUCT';
  const noun = isProduct ? 'items' : 'services';
  const empty = loading ? (
    <ActivityIndicator style={styles.loader} color={colors.brandPrimary} />
  ) : (
    <View style={styles.empty}>
      <PackageOpen size={48} color={colors.textMuted} strokeWidth={1.4} />
      <Text style={styles.emptyTitle}>
        {views.length === 0
          ? `No ${noun} yet`
          : lowOnly
            ? 'No low stock items'
            : `No ${noun} match "${query}"`}
      </Text>
      {views.length === 0 ? (
        <Text style={styles.emptyText}>
          {isProduct
            ? 'Add your products to track stock, purchases, sales and profit.'
            : 'Add the services you offer with their price and unit.'}
        </Text>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container}>
      <ItemsHeader
        bookName={business?.name ?? 'My Business'}
        topInset={insets.top}
        kind={kind}
        onKind={changeKind}
      >
        {isProduct ? (
          <ProductSummary
            stockValueMinor={totals.totalStockValueMinor}
            lowStockCount={totals.lowStockCount}
            onReports={() => router.push('/items/reports')}
          />
        ) : (
          <ServiceSummary count={sales.count} amountMinor={sales.amountMinor} />
        )}
      </ItemsHeader>
      <FlatList
        data={shown}
        keyExtractor={(v) => v.item.id}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={() => {
              void reload();
              syncSoon(0);
            }}
          />
        }
        ListHeaderComponent={
          <View style={styles.listHead}>
            <ItemsToolbar
              query={query}
              onQuery={setQuery}
              placeholder={isProduct ? 'Search Items' : 'Search Services'}
              sort={sort}
              onSort={setSort}
              sortOptions={isProduct ? PRODUCT_SORTS : SERVICE_SORTS}
            />
            {isProduct ? (
              <StockFilterChips
                lowOnly={lowOnly}
                onChange={setLowOnly}
                lowCount={totals.lowStockCount}
              />
            ) : null}
            <View style={styles.countRow}>
              <Text style={styles.countLabel}>{isProduct ? 'MY ITEMS' : 'MY SERVICES'}</Text>
              <Text style={styles.countLabel}>
                {views.length} {isProduct ? 'ITEMS ADDED' : 'TOTAL'}
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={empty}
        contentContainerStyle={{ paddingBottom: 96 + insets.bottom }}
        renderItem={({ item: view }) => (
          <ItemCard
            view={view}
            onPress={() => router.push({ pathname: '/items/[id]', params: { id: view.item.id } })}
            onStockIn={() => openMovement(view, 'STOCK_IN')}
            onStockOut={() => openMovement(view, 'STOCK_OUT')}
          />
        )}
      />
      <AddItemFab
        kind={kind}
        bottom={spacing.lg}
        onPress={() => router.push({ pathname: '/items/create', params: { kind } })}
      />
      {movement ? (
        <StockMovementSheet
          visible
          type={movement.type}
          item={movement.view.item}
          movements={movement.moves}
          currentStock={movement.view.stock}
          userId={user?.id}
          onClose={() => setMovement(null)}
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
  listHead: { paddingTop: spacing.lg },
  countRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.bgSecondary,
    marginBottom: spacing.sm,
  },
  countLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  loader: { marginTop: spacing.xxxl },
  empty: {
    alignItems: 'center',
    paddingHorizontal: spacing.xxl,
    paddingTop: spacing.xxxl,
    gap: spacing.sm,
  },
  emptyTitle: { ...typography.headingSmall, color: colors.textPrimary, textAlign: 'center' },
  emptyText: { ...typography.bodyMedium, color: colors.textSecondary, textAlign: 'center' },
});
