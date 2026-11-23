import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FileText, ChevronRight } from 'lucide-react-native';
import { ProfileHeader } from '../../../components/book-profile/ProfileHeader';
import type { InventoryReportType } from '../../../inventory/inventory-reports';
import { colors, radii, spacing, typography } from '../../../theme/tokens';

const REPORTS: Array<{ type: InventoryReportType; title: string; subtitle: string }> = [
  { type: 'STOCK_SUMMARY', title: 'Stock Summary', subtitle: 'Summary of all items' },
  {
    type: 'LOW_STOCK',
    title: 'Low Stock Summary Report',
    subtitle: 'Summary of all low stock items',
  },
  {
    type: 'PROFIT_LOSS',
    title: 'Profit & Loss Report',
    subtitle: 'Summary of item level profit & loss',
  },
];

export default function InventoryReportsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.container}>
      <ProfileHeader title="View Reports" topInset={insets.top} onBack={() => router.back()} />
      <View style={styles.card}>
        <Text style={styles.heading}>Inventory Reports</Text>
        {REPORTS.map((r, i) => (
          <TouchableOpacity
            key={r.type}
            style={[styles.row, i < REPORTS.length - 1 && styles.rowBorder]}
            onPress={() => router.push({ pathname: '/items/report', params: { type: r.type } })}
            accessibilityRole="button"
          >
            <FileText size={28} color={colors.brandPrimary} strokeWidth={1.6} />
            <View style={styles.text}>
              <Text style={styles.title}>{r.title}</Text>
              <Text style={styles.subtitle}>{r.subtitle}</Text>
            </View>
            <ChevronRight size={20} color={colors.textPrimary} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgCanvas },
  card: {
    backgroundColor: colors.bgPrimary,
    margin: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  heading: { ...typography.headingSmall, color: colors.textPrimary, marginBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.lg },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  text: { flex: 1 },
  title: { ...typography.bodyLarge, color: colors.textPrimary, fontWeight: '600' },
  subtitle: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
});
