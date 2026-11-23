import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, TouchableOpacity } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  UserPlus,
  FilePlus2,
  ArrowDownLeft,
  ArrowUpRight,
  AlertCircle,
  Package,
  BookOpen,
  Receipt,
  ChevronDown,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../auth/auth-context';
import { getLocalDashboardMetrics } from '../../db/local-queries';
import { SyncBadge } from '../../components/SyncBadge';
import { Card } from '../../components/Card';
import { colors, radii, spacing, typography } from '../../theme/tokens';
import { formatINR } from '@tally-lake/core';
import { BusinessBookModal } from '../../components/BusinessBookModal';

export default function DashboardScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { business } = useAuth();
  const insets = useSafeAreaInsets();

  const businessId = business?.id ?? '';

  const [metrics, setMetrics] = useState<any>({
    totalCustomers: 0,
    totalReceivableMinor: 0,
    totalPayableMinor: 0,
    overdueCustomersCount: 0,
    lowStockCount: 0,
    recentTransactions: [],
  });
  const [refreshing, setRefreshing] = useState(false);
  const [businessModalVisible, setBusinessModalVisible] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const data = await getLocalDashboardMetrics(businessId);
      setMetrics(data);
    } catch (err) {
      console.error('Failed to load dashboard metrics:', err);
    }
  }, [businessId]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 10 }]}>
        <TouchableOpacity
          style={styles.headerLeft}
          activeOpacity={0.7}
          onPress={() => setBusinessModalVisible(true)}
          testID="dashboard-business-switcher-trigger"
        >
          <View style={styles.businessTitleRow}>
            <Text style={styles.businessName} numberOfLines={1}>
              {business?.name || t('common.appName')}
            </Text>
            <ChevronDown size={18} color={colors.textPrimary} style={styles.headerChevron} />
          </View>
          <View style={styles.bookPill}>
            <BookOpen
              size={11}
              color={colors.brandPrimary}
              strokeWidth={2.2}
              style={styles.bookIcon}
            />
            <Text style={styles.bookText}>Switch Business Book</Text>
          </View>
        </TouchableOpacity>
        <SyncBadge />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: 32 + insets.bottom }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        {/* Main Receivables & Payables Grid */}
        <View style={styles.summaryRow}>
          <View style={[styles.summaryCard, styles.receivableCard]}>
            <View style={styles.cardHeader}>
              <View style={[styles.iconBadge, { backgroundColor: colors.statusDebitSoft }]}>
                <ArrowUpRight size={16} color={colors.statusDebit} strokeWidth={2.5} />
              </View>
              <Text style={styles.cardLabel}>{t('dashboard.totalReceivable')}</Text>
            </View>
            <Text style={[styles.cardAmount, { color: colors.statusDebit }]}>
              {formatINR(metrics.totalReceivableMinor)}
            </Text>
          </View>

          <View style={[styles.summaryCard, styles.payableCard]}>
            <View style={styles.cardHeader}>
              <View style={[styles.iconBadge, { backgroundColor: colors.statusCreditSoft }]}>
                <ArrowDownLeft size={16} color={colors.statusCredit} strokeWidth={2.5} />
              </View>
              <Text style={styles.cardLabel}>{t('dashboard.totalPayable')}</Text>
            </View>
            <Text style={[styles.cardAmount, { color: colors.statusCredit }]}>
              {formatINR(metrics.totalPayableMinor)}
            </Text>
          </View>
        </View>

        {/* Warning / Alerts Badges */}
        {(metrics.overdueCustomersCount > 0 || metrics.lowStockCount > 0) && (
          <View style={styles.alertRow}>
            {metrics.overdueCustomersCount > 0 && (
              <View style={[styles.alertBadge, { backgroundColor: colors.statusDebitSoft }]}>
                <AlertCircle
                  size={14}
                  color={colors.statusDebit}
                  strokeWidth={2}
                  style={styles.alertIcon}
                />
                <Text style={[styles.alertText, { color: colors.statusDebit }]}>
                  {metrics.overdueCustomersCount} {t('dashboard.overdueCustomers')}
                </Text>
              </View>
            )}
            {metrics.lowStockCount > 0 && (
              <View style={[styles.alertBadge, { backgroundColor: colors.statusWarningSoft }]}>
                <Package
                  size={14}
                  color={colors.statusWarning}
                  strokeWidth={2}
                  style={styles.alertIcon}
                />
                <Text style={[styles.alertText, { color: colors.statusWarning }]}>
                  {metrics.lowStockCount} {t('dashboard.lowStockAlert')}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Quick Action Buttons */}
        <View style={styles.quickActions}>
          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnPrimary]}
            activeOpacity={0.8}
            onPress={() => router.push('/customers/create')}
          >
            <UserPlus size={18} color="#FFFFFF" strokeWidth={2.2} style={styles.btnIcon} />
            <Text style={styles.actionBtnTextPrimary}>{t('dashboard.addCustomer')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnSecondary]}
            activeOpacity={0.8}
            onPress={() => router.push('/invoices/create')}
          >
            <FilePlus2
              size={18}
              color={colors.textPrimary}
              strokeWidth={2.2}
              style={styles.btnIcon}
            />
            <Text style={styles.actionBtnTextSecondary}>{t('dashboard.createBill')}</Text>
          </TouchableOpacity>
        </View>

        {/* Recent Transactions Feed */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t('dashboard.recentTransactions')}</Text>
        </View>

        {metrics.recentTransactions.length === 0 ? (
          <View style={styles.emptyCard}>
            <Receipt
              size={36}
              color={colors.textMuted}
              strokeWidth={1.5}
              style={styles.emptyIcon}
            />
            <Text style={styles.emptyText}>{t('dashboard.noTransactions')}</Text>
          </View>
        ) : (
          metrics.recentTransactions.map((tx: any) => {
            const isGave = tx.entry_type === 'YOU_GAVE';
            const amountColor = isGave ? colors.statusDebit : colors.statusCredit;
            const sign = isGave ? '+' : '-';
            const Icon = isGave ? ArrowUpRight : ArrowDownLeft;
            const badgeBg = isGave ? colors.statusDebitSoft : colors.statusCreditSoft;

            return (
              <TouchableOpacity
                key={tx.id}
                activeOpacity={0.7}
                onPress={() => router.push(`/customers/${tx.customer_id}`)}
              >
                <View style={styles.txCard}>
                  <View style={[styles.txBadge, { backgroundColor: badgeBg }]}>
                    <Icon size={16} color={amountColor} strokeWidth={2.5} />
                  </View>
                  <View style={styles.txLeft}>
                    <Text style={styles.txCustomerName} numberOfLines={1}>
                      {tx.customer_name}
                    </Text>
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
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Business Book Switcher Bottom Sheet */}
      <BusinessBookModal
        visible={businessModalVisible}
        onClose={() => setBusinessModalVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerLeft: {
    gap: 4,
  },
  businessTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerChevron: {
    marginTop: 2,
  },
  businessName: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  bookPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  bookIcon: {
    marginRight: 4,
  },
  bookText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: '#0052FF',
  },
  scroll: {
    padding: 16,
    paddingBottom: 32,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  receivableCard: {
    borderLeftWidth: 3,
    borderLeftColor: colors.statusDebit,
  },
  payableCard: {
    borderLeftWidth: 3,
    borderLeftColor: colors.statusCredit,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  iconBadge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: '#64748B',
  },
  cardAmount: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  alertRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  alertBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  alertIcon: {
    marginRight: 6,
  },
  alertText: {
    fontSize: 12,
    fontWeight: '600',
  },
  quickActions: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  actionBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  actionBtnPrimary: {
    backgroundColor: '#0052FF',
  },
  actionBtnSecondary: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  btnIcon: {
    marginRight: 8,
  },
  actionBtnTextPrimary: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  actionBtnTextSecondary: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  sectionHeader: {
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    padding: 32,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIcon: {
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    color: '#94A3B8',
    fontWeight: '500',
  },
  txCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    marginBottom: 8,
  },
  txBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  txLeft: {
    flex: 1,
    marginRight: 12,
  },
  txCustomerName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 2,
  },
  txDate: {
    fontSize: 12,
    color: '#64748B',
  },
  txRight: {
    alignItems: 'flex-end',
  },
  txAmount: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
});
