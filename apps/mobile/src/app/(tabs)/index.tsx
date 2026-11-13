import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/auth-context';
import { getLocalDashboardMetrics } from '../../db/local-queries';
import { SyncBadge } from '../../components/SyncBadge';
import { Card } from '../../components/Card';
import { Button } from '../../components/Button';
import { colors, radii, spacing, typography } from '../../theme/tokens';
import { formatINR } from '@tally-lake/core';

export default function DashboardScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { business, isAuthenticated } = useAuth();

  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [metrics, setMetrics] = useState<any>({
    totalCustomers: 0,
    totalReceivableMinor: 0,
    totalPayableMinor: 0,
    overdueCustomersCount: 0,
    lowStockCount: 0,
    recentTransactions: [],
  });
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const data = await getLocalDashboardMetrics(businessId);
      setMetrics(data);
    } catch (err) {
      console.error('Failed to load dashboard metrics:', err);
    }
  }, [businessId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.businessName}>{business?.name || t('common.appName')}</Text>
          <View style={styles.bookPill}>
            <Text style={styles.bookText}>Book: Primary Khata</Text>
          </View>
        </View>
        <SyncBadge />
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Main Receivables & Payables Grid */}
        <View style={styles.summaryRow}>
          <Card
            style={[
              styles.summaryCard,
              { borderLeftColor: colors.statusCredit, borderLeftWidth: 4 },
            ]}
          >
            <Text style={styles.cardLabel}>{t('dashboard.totalReceivable')}</Text>
            <Text style={[styles.cardAmount, { color: colors.statusCredit }]}>
              {formatINR(metrics.totalReceivableMinor)}
            </Text>
          </Card>

          <Card
            style={[
              styles.summaryCard,
              { borderLeftColor: colors.statusDebit, borderLeftWidth: 4 },
            ]}
          >
            <Text style={styles.cardLabel}>{t('dashboard.totalPayable')}</Text>
            <Text style={[styles.cardAmount, { color: colors.statusDebit }]}>
              {formatINR(metrics.totalPayableMinor)}
            </Text>
          </Card>
        </View>

        {/* Warning / Alerts Badges */}
        {(metrics.overdueCustomersCount > 0 || metrics.lowStockCount > 0) && (
          <View style={styles.alertRow}>
            {metrics.overdueCustomersCount > 0 && (
              <View style={[styles.alertBadge, { backgroundColor: colors.statusDebitSoft }]}>
                <Text style={[styles.alertText, { color: colors.statusDebit }]}>
                  ⚠️ {metrics.overdueCustomersCount} {t('dashboard.overdueCustomers')}
                </Text>
              </View>
            )}
            {metrics.lowStockCount > 0 && (
              <View style={[styles.alertBadge, { backgroundColor: colors.statusWarningSoft }]}>
                <Text style={[styles.alertText, { color: colors.statusWarning }]}>
                  📦 {metrics.lowStockCount} {t('dashboard.lowStockAlert')}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Quick Action Buttons */}
        <View style={styles.quickActions}>
          <Button
            title={t('dashboard.addCustomer')}
            variant="brand"
            onPress={() => router.push('/customers/create')}
            style={styles.actionBtn}
          />
          <Button
            title={t('dashboard.createBill')}
            variant="outline"
            onPress={() => router.push('/invoices/create')}
            style={styles.actionBtn}
          />
        </View>

        {/* Recent Transactions Feed */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t('dashboard.recentTransactions')}</Text>
        </View>

        {metrics.recentTransactions.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>{t('dashboard.noTransactions')}</Text>
          </Card>
        ) : (
          metrics.recentTransactions.map((tx: any) => {
            const isGave = tx.entry_type === 'YOU_GAVE';
            const amountColor = isGave ? colors.statusDebit : colors.statusCredit;
            const sign = isGave ? '+' : '-';

            return (
              <TouchableOpacity
                key={tx.id}
                activeOpacity={0.7}
                onPress={() => router.push(`/customers/${tx.customer_id}`)}
              >
                <Card style={styles.txCard}>
                  <View style={styles.txLeft}>
                    <Text style={styles.txCustomerName}>{tx.customer_name}</Text>
                    <Text style={styles.txDate}>
                      {new Date(tx.occurred_at).toLocaleDateString()} •{' '}
                      {tx.description || tx.entry_type}
                    </Text>
                  </View>
                  <View style={styles.txRight}>
                    <Text style={[styles.txAmount, { color: amountColor }]}>
                      {sign} {formatINR(tx.amount_minor)}
                    </Text>
                  </View>
                </Card>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.md,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  businessName: {
    ...typography.headingMedium,
    color: colors.textPrimary,
  },
  bookPill: {
    backgroundColor: colors.brandSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.full,
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  bookText: {
    ...typography.caption,
    color: colors.brandPrimary,
    fontWeight: '600',
  },
  scroll: {
    padding: spacing.lg,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  summaryCard: {
    flex: 1,
    marginHorizontal: 4,
    padding: spacing.md,
    backgroundColor: colors.bgSecondary,
  },
  cardLabel: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  cardAmount: {
    ...typography.amountMedium,
  },
  alertRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: spacing.md,
  },
  alertBadge: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    marginRight: spacing.sm,
    marginBottom: spacing.sm,
  },
  alertText: {
    ...typography.caption,
    fontWeight: '700',
  },
  quickActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.xl,
  },
  actionBtn: {
    flex: 1,
    marginHorizontal: 4,
  },
  sectionHeader: {
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    ...typography.headingSmall,
    color: colors.textPrimary,
  },
  emptyCard: {
    alignItems: 'center',
    padding: spacing.xl,
  },
  emptyText: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
  },
  txCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
    padding: spacing.md,
  },
  txLeft: {
    flex: 1,
  },
  txCustomerName: {
    ...typography.bodyMedium,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  txDate: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  txRight: {
    alignItems: 'flex-end',
  },
  txAmount: {
    ...typography.bodyLarge,
    fontWeight: '800',
  },
});
