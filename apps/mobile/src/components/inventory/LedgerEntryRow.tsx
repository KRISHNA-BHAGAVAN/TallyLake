import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ArrowDown, ArrowUp } from 'lucide-react-native';
import { formatINR, formatQuantity, type LedgerRow } from '@tally-lake/core';
import { colors, radii, spacing, typography } from '../../theme/tokens';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "22 Nov 26 · 12:03 AM" in local time. */
export function formatLedgerTime(iso: string): string {
  const d = new Date(iso);
  const h = d.getHours();
  const mm = String(d.getMinutes()).padStart(2, '0');
  const hh = String(((h + 11) % 12) + 1).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(-2)} · ${hh}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
}

const LABELS: Record<string, string> = {
  INVOICE_SALE: 'Sale (bill)',
  INVOICE_RETURN: 'Return',
  ADJUSTMENT: 'Adjustment',
};

/** One stock movement with the running balance; IN on the right (green), OUT in the middle (red). */
export function LedgerEntryRow({ row, unit }: { row: LedgerRow; unit: string }) {
  const m = row.movement;
  const isIn = row.direction === 'IN';
  const tone = isIn ? colors.statusCredit : colors.statusDebit;
  const Arrow = isIn ? ArrowDown : ArrowUp;
  const typed = m.quantity ?? row.quantityPrimary;
  const detail = (
    <View
      style={[
        styles.col,
        { backgroundColor: isIn ? colors.statusCreditSoft : colors.statusDebitSoft },
      ]}
    >
      <View style={styles.dir}>
        <Arrow size={16} color={tone} strokeWidth={2.5} />
        <Text style={[styles.dirText, { color: tone }]}>
          {LABELS[m.movementType] ?? (isIn ? 'In' : 'Out')}
        </Text>
      </View>
      <Text style={styles.qty}>
        {formatQuantity(typed)} {m.unit ?? unit}
      </Text>
      {m.rateMinor != null ? <Text style={styles.rate}>{formatINR(m.rateMinor)}</Text> : null}
    </View>
  );
  return (
    <View style={styles.card}>
      <View style={styles.main}>
        <Text style={styles.time}>{formatLedgerTime(m.occurredAt)}</Text>
        <View style={styles.balance}>
          <Text style={styles.balanceText}>
            Stock Balance {formatQuantity(row.balanceAfter)} {unit}
          </Text>
        </View>
        {m.reason ? (
          <Text style={styles.note} numberOfLines={2}>
            {m.reason}
          </Text>
        ) : null}
      </View>
      {isIn ? <View style={styles.colEmpty} /> : detail}
      {isIn ? detail : <View style={styles.colEmpty} />}
    </View>
  );
}

/** Opening stock line at the bottom of the ledger. */
export function OpeningRow({
  date,
  quantity,
  unit,
}: {
  date: string;
  quantity: number;
  unit: string;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.main}>
        <Text style={styles.time}>{date}</Text>
        <Text style={styles.openingLabel}>Opening balance</Text>
      </View>
      <View style={styles.openingQty}>
        <Text style={styles.qty}>
          {formatQuantity(quantity)} {unit}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    backgroundColor: colors.bgPrimary,
    borderRadius: radii.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  main: { flex: 1.6, padding: spacing.md, gap: spacing.sm },
  time: { ...typography.caption, color: colors.textSecondary },
  balance: {
    alignSelf: 'flex-start',
    backgroundColor: colors.bgSecondary,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  balanceText: { ...typography.caption, color: colors.textSecondary },
  note: { ...typography.caption, color: colors.textMuted },
  col: { flex: 1, padding: spacing.md, gap: 2 },
  colEmpty: { flex: 1 },
  dir: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dirText: { ...typography.caption, fontWeight: '700' },
  qty: { ...typography.bodyMedium, color: colors.textPrimary, fontWeight: '600' },
  rate: { ...typography.caption, color: colors.textSecondary },
  openingLabel: { ...typography.bodyMedium, color: colors.textSecondary },
  openingQty: { flex: 1, padding: spacing.md, alignItems: 'flex-end', justifyContent: 'center' },
});
