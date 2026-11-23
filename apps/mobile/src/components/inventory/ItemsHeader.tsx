import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { BookOpen } from 'lucide-react-native';
import { colors, spacing, typography } from '../../theme/tokens';

type Kind = 'PRODUCT' | 'SERVICE';

interface Props {
  bookName: string;
  topInset: number;
  kind: Kind;
  onKind: (kind: Kind) => void;
  children?: React.ReactNode;
}

/** Brand header with the book name and the Products / Services tabs. */
export function ItemsHeader({ bookName, topInset, kind, onKind, children }: Props) {
  const tab = (value: Kind, label: string) => {
    const active = kind === value;
    return (
      <TouchableOpacity
        style={styles.tab}
        onPress={() => onKind(value)}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
      >
        <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
        <View style={[styles.indicator, active && styles.indicatorActive]} />
      </TouchableOpacity>
    );
  };
  return (
    <View style={[styles.bar, { paddingTop: Math.max(topInset, spacing.md) + spacing.sm }]}>
      <View style={styles.titleRow}>
        <BookOpen size={22} color={colors.textInverse} />
        <Text style={styles.title} numberOfLines={1}>
          {bookName}
        </Text>
      </View>
      <View style={styles.tabs}>
        {tab('PRODUCT', 'PRODUCTS')}
        {tab('SERVICE', 'SERVICES')}
      </View>
      <View style={styles.overlap}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.brandPrimary, paddingBottom: spacing.lg },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  title: { ...typography.headingMedium, color: colors.textInverse, flex: 1 },
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
    gap: spacing.xxl,
  },
  tab: { paddingTop: spacing.sm },
  tabText: { ...typography.bodyMedium, fontWeight: '700', color: 'rgba(255,255,255,0.75)' },
  tabTextActive: { color: colors.textInverse },
  indicator: { height: 3, marginTop: spacing.sm, borderRadius: 2, backgroundColor: 'transparent' },
  indicatorActive: { backgroundColor: colors.textInverse },
  overlap: { marginTop: spacing.lg },
});
