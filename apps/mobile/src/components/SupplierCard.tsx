import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { ArrowDownLeft } from 'lucide-react-native';
import { colors, radii, typography } from '../theme/tokens';
import { formatINR, formatRelativeRecency } from '@tally-lake/core';
import { Supplier } from '@tally-lake/contracts';
import type { SupplierBalanceSummary } from '@tally-lake/core';

export interface SupplierCardProps {
  supplier: Supplier & {
    balance: SupplierBalanceSummary;
    lastActivityAt?: string | null;
    entryCount?: number;
  };
  onPress: () => void;
  onRequestPress?: () => void;
  testID?: string;
}

export function SupplierCard({ supplier, onPress, onRequestPress, testID }: SupplierCardProps) {
  const { balance, lastActivityAt, photoUri } = supplier;
  const isPayable = balance.netBalanceMinor > 0; // Merchant owes supplier ("You will give")
  const isAdvance = balance.netBalanceMinor < 0; // Supplier owes merchant ("You will get")

  const amountColor = isPayable
    ? colors.statusDebit
    : isAdvance
      ? colors.statusCredit
      : colors.textMuted;

  const initials =
    supplier.name
      .split(' ')
      .map((w) => w[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'S';

  const recency = formatRelativeRecency(lastActivityAt || supplier.createdAt) || 'No entries';

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={onPress}
      style={styles.card}
      testID={testID || `supplier-card-${supplier.id}`}
      accessibilityRole="button"
      accessibilityLabel={`Supplier ${supplier.name}, balance ${formatINR(Math.abs(balance.netBalanceMinor))}`}
    >
      {/* Avatar */}
      {photoUri ? (
        <Image
          source={{ uri: photoUri }}
          style={styles.avatarImage}
          testID={`supplier-avatar-img-${supplier.id}`}
        />
      ) : (
        <View style={styles.avatar} testID={`supplier-avatar-${supplier.id}`}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
      )}

      {/* Info */}
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {supplier.name}
        </Text>
        <Text style={styles.recency}>{recency}</Text>
      </View>

      {/* Balance Column */}
      <View style={styles.balanceCol}>
        <Text
          style={[styles.amount, { color: amountColor }]}
          testID={`supplier-amount-${supplier.id}`}
        >
          {formatINR(Math.abs(balance.netBalanceMinor))}
        </Text>
        <View
          style={[
            styles.pill,
            {
              backgroundColor: isPayable
                ? colors.statusDebitSoft
                : isAdvance
                  ? colors.statusCreditSoft
                  : colors.bgSecondary,
            },
          ]}
        >
          <Text style={[styles.pillText, { color: amountColor }]}>
            {isPayable ? 'Due' : isAdvance ? 'Advance' : 'Settled'}
          </Text>
        </View>
        {onRequestPress && isAdvance && (
          <TouchableOpacity
            style={styles.requestRow}
            onPress={onRequestPress}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            testID={`supplier-request-btn-${supplier.id}`}
          >
            <ArrowDownLeft size={12} color={colors.brandPrimary} strokeWidth={2.5} />
            <Text style={styles.requestText}>REQUEST</Text>
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgPrimary,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: 8,
    minHeight: 64,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: radii.full,
    backgroundColor: colors.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarImage: {
    width: 42,
    height: 42,
    borderRadius: radii.full,
    marginRight: 12,
  },
  avatarText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  info: {
    flex: 1,
    marginRight: 12,
  },
  name: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 3,
  },
  recency: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textMuted,
  },
  balanceCol: {
    alignItems: 'flex-end',
  },
  amount: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: 3,
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.xs,
  },
  pillText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
  },
  requestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 4,
  },
  requestText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
});
