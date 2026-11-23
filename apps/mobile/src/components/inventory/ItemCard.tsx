import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react-native';
import { formatINR, formatQuantity } from '@tally-lake/core';
import { ItemThumb } from './ItemThumb';
import type { ItemView } from '../../inventory/inventory-metrics';
import { colors, radii, spacing, typography } from '../../theme/tokens';

interface Props {
  view: ItemView;
  onPress: () => void;
  onStockIn?: () => void;
  onStockOut?: () => void;
}

/** Product row with sale price, current stock and quick IN / OUT actions; services show price per unit. */
export function ItemCard({ view, onPress, onStockIn, onStockOut }: Props) {
  const { item } = view;
  const isProduct = item.kind === 'PRODUCT';
  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
    >
      <View style={styles.top}>
        <ItemThumb uri={item.photoUri} kind={item.kind} />
        <Text style={styles.name} numberOfLines={2}>
          {item.name}
        </Text>
        {view.lowStock ? (
          <View style={styles.lowBadge}>
            <Text style={styles.lowBadgeText}>Low Stock</Text>
          </View>
        ) : null}
      </View>
      {isProduct ? (
        <View style={styles.bottom}>
          <View style={styles.metric}>
            <Text style={styles.metricLabel}>Sale Price</Text>
            <Text style={styles.metricValue}>{formatINR(item.sellingPriceMinor)}</Text>
          </View>
          <View style={styles.metric}>
            <Text style={styles.metricLabel}>Current Stock</Text>
            <Text style={[styles.metricValue, view.lowStock && styles.lowValue]}>
              {formatQuantity(view.stock)} <Text style={styles.unit}>{item.unit}</Text>
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.action, styles.inBtn]}
            onPress={onStockIn}
            accessibilityLabel={`Stock in ${item.name}`}
          >
            <ArrowDownToLine size={16} color={colors.statusCredit} />
            <Text style={[styles.actionText, { color: colors.statusCredit }]}>IN</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.action, styles.outBtn]}
            onPress={onStockOut}
            accessibilityLabel={`Stock out ${item.name}`}
          >
            <ArrowUpFromLine size={16} color={colors.statusDebit} />
            <Text style={[styles.actionText, { color: colors.statusDebit }]}>OUT</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.bottom}>
          <View style={styles.metric}>
            <Text style={styles.metricLabel}>Service Price</Text>
            <Text style={styles.metricValue}>
              {formatINR(item.sellingPriceMinor)}
              <Text style={styles.unit}> / {item.unit}</Text>
            </Text>
          </View>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.bgCard,
    padding: spacing.lg,
    marginBottom: spacing.sm,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  name: { ...typography.headingSmall, color: colors.textPrimary, flex: 1 },
  lowBadge: {
    backgroundColor: colors.statusWarningSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.sm,
  },
  lowBadgeText: { ...typography.caption, color: colors.statusWarning, fontWeight: '700' },
  bottom: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.md, gap: spacing.sm },
  metric: { flex: 1 },
  metricLabel: { ...typography.caption, color: colors.textSecondary },
  metricValue: { ...typography.headingSmall, color: colors.textPrimary, marginTop: 2 },
  lowValue: { color: colors.statusWarning },
  unit: { ...typography.caption, color: colors.textSecondary },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  inBtn: { borderColor: colors.statusCredit, backgroundColor: colors.statusCreditSoft },
  outBtn: { borderColor: colors.statusDebit, backgroundColor: colors.statusDebitSoft },
  actionText: { ...typography.caption, fontWeight: '700' },
});
