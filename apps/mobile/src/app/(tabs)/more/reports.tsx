import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Share,
  RefreshControl,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Share2, ShieldCheck, Wallet, Users, Receipt } from 'lucide-react-native';
import { useAuth } from '../../../auth/auth-context';
import {
  getLocalFinancialReports,
  getLocalCustomers,
  getLocalCashbookSummary,
  getLocalExpenseSummary,
  getLocalCustomerById,
  getLocalLedger,
} from '../../../db/local-queries';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { ReportOptionsModal } from '../../../components/ReportOptionsModal';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { formatINR } from '@tally-lake/core';

export default function ReportsScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'KHATA' | 'CASHBOOK' | 'EXPENSES'>(
    'OVERVIEW'
  );
  const [financials, setFinancials] = useState({
    totalKhataReceivablesMinor: 0,
    totalCashBalanceMinor: 0,
    totalExpensesMinor: 0,
    netFinancialPositionMinor: 0,
  });
  const [cashSummary, setCashSummary] = useState({
    totalInMinor: 0,
    totalOutMinor: 0,
    netCashBalanceMinor: 0,
  });
  const [expenseSummary, setExpenseSummary] = useState<{
    categoryTotals: Record<string, number>;
    totalExpenseMinor: number;
  }>({
    categoryTotals: {},
    totalExpenseMinor: 0,
  });
  const [topReceivables, setTopReceivables] = useState<
    Array<{ id: string; name: string; phone: string | null; balanceMinor: number }>
  >([]);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  const [selectedEntries, setSelectedEntries] = useState<any[]>([]);
  const [reportModalVisible, setReportModalVisible] = useState(false);

  const handleOpenCustomerReport = async (customerId: string) => {
    try {
      const cust = await getLocalCustomerById(customerId);
      const ledger = await getLocalLedger(customerId);
      setSelectedCustomer(cust);
      setSelectedEntries(ledger);
      setReportModalVisible(true);
    } catch (err) {
      console.error('Failed to load customer report:', err);
    }
  };

  const loadReportData = useCallback(async () => {
    try {
      const fin = await getLocalFinancialReports(businessId);
      const cash = await getLocalCashbookSummary(businessId);
      const exp = await getLocalExpenseSummary(businessId);
      const customers = await getLocalCustomers(businessId);

      setFinancials(fin);
      setCashSummary(cash);
      setExpenseSummary(exp);

      const debtors = customers
        .filter((c) => c.balance?.netBalanceMinor > 0)
        .map((c) => ({
          id: c.id,
          name: c.name,
          phone: c.phone ?? null,
          balanceMinor: c.balance.netBalanceMinor,
        }))
        .sort((a, b) => b.balanceMinor - a.balanceMinor);

      setTopReceivables(debtors);
    } catch (err) {
      console.error('Failed to load local reports:', err);
    }
  }, [businessId]);

  useEffect(() => {
    loadReportData();
  }, [loadReportData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadReportData();
    setRefreshing(false);
  };

  const handleShareSummary = async () => {
    try {
      const dateStr = new Date().toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      const bizName = business?.name || 'Tally Lake Business';

      const message =
        `📊 ${bizName.toUpperCase()} — FINANCIAL STATEMENT\n` +
        `Date: ${dateStr} (100% Offline SQLite Report)\n\n` +
        `1. NET FINANCIAL POSITION: ${formatINR(financials.netFinancialPositionMinor)}\n` +
        `   • Khata Receivables: ${formatINR(financials.totalKhataReceivablesMinor)}\n` +
        `   • Cash in Hand: ${formatINR(financials.totalCashBalanceMinor)}\n` +
        `   • Operating Expenses: ${formatINR(financials.totalExpensesMinor)}\n\n` +
        `2. CASHBOOK SUMMARY:\n` +
        `   • Total Cash In: ${formatINR(cashSummary.totalInMinor)}\n` +
        `   • Total Cash Out: ${formatINR(cashSummary.totalOutMinor)}\n` +
        `   • Net Cash Balance: ${formatINR(cashSummary.netCashBalanceMinor)}\n\n` +
        `3. TOP OUTSTANDING DEBTORS:\n` +
        topReceivables
          .slice(0, 5)
          .map((d, i) => `   ${i + 1}. ${d.name}: ${formatINR(d.balanceMinor)}`)
          .join('\n') +
        `\n\nGenerated via Tally Lake`;

      await Share.share({ message });
    } catch {
      Alert.alert('Share Failed', 'Unable to open share sheet.');
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + spacing.sm }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Reports & Statements</Text>
        <TouchableOpacity onPress={handleShareSummary} style={styles.backBtn}>
          <Share2 size={20} color={colors.brandPrimary} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom, 16) + spacing.xl },
        ]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Offline Badge */}
        <View style={styles.offlineNotice}>
          <ShieldCheck size={16} color={colors.textSecondary} />
          <Text style={styles.offlineNoticeText}>
            Generated 100% offline from local device SQLite ledger
          </Text>
        </View>

        {/* Tab Navigator */}
        <View style={styles.tabBar}>
          {(['OVERVIEW', 'KHATA', 'CASHBOOK', 'EXPENSES'] as const).map((tab) => (
            <TouchableOpacity
              key={tab}
              style={[styles.tabItem, activeTab === tab && styles.tabItemActive]}
              onPress={() => setActiveTab(tab)}
            >
              <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
                {tab === 'OVERVIEW'
                  ? 'Overview'
                  : tab === 'KHATA'
                    ? 'Khata Dues'
                    : tab === 'CASHBOOK'
                      ? 'Cashbook'
                      : 'Expenses'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {activeTab === 'OVERVIEW' && (
          <>
            {/* Net Financial Position Hero */}
            <Card style={styles.heroCard}>
              <Text style={styles.heroLabel}>Net Financial Position</Text>
              <Text style={styles.heroAmount}>
                {formatINR(financials.netFinancialPositionMinor)}
              </Text>
              <Text style={styles.heroFormula}>
                = Receivables ({formatINR(financials.totalKhataReceivablesMinor)}) + Cash In Hand (
                {formatINR(financials.totalCashBalanceMinor)}) - Expenses (
                {formatINR(financials.totalExpensesMinor)})
              </Text>
            </Card>

            <View style={styles.metricGrid}>
              <Card style={styles.metricCard}>
                <View style={styles.metricHeader}>
                  <Users size={18} color={colors.statusCredit} />
                  <Text style={styles.metricTitle}>Khata Receivables</Text>
                </View>
                <Text style={[styles.metricVal, { color: colors.statusCredit }]}>
                  {formatINR(financials.totalKhataReceivablesMinor)}
                </Text>
                <Text style={styles.metricSub}>{topReceivables.length} customers owe</Text>
              </Card>

              <Card style={styles.metricCard}>
                <View style={styles.metricHeader}>
                  <Wallet size={18} color={colors.brandPrimary} />
                  <Text style={styles.metricTitle}>Cash in Hand</Text>
                </View>
                <Text style={styles.metricVal}>{formatINR(financials.totalCashBalanceMinor)}</Text>
                <Text style={styles.metricSub}>Net Cashbook Balance</Text>
              </Card>
            </View>

            <Card style={styles.overviewCard}>
              <View style={styles.metricHeader}>
                <Receipt size={18} color={colors.textSecondary} />
                <Text style={styles.metricTitle}>Total Operational Expenses</Text>
              </View>
              <Text style={[styles.metricVal, { marginTop: 4 }]}>
                {formatINR(financials.totalExpensesMinor)}
              </Text>
              <Text style={styles.metricSub}>All categorized spending to date</Text>
            </Card>
          </>
        )}

        {activeTab === 'KHATA' && (
          <>
            <Card style={styles.heroCard}>
              <Text style={styles.heroLabel}>Total Outstanding Customer Dues</Text>
              <Text style={[styles.heroAmount, { color: colors.statusCredit }]}>
                {formatINR(financials.totalKhataReceivablesMinor)}
              </Text>
              <Text style={styles.heroSubText}>
                {topReceivables.length} customers with pending balance
              </Text>
            </Card>

            <Text style={styles.sectionTitle}>TOP OUTSTANDING CUSTOMERS</Text>
            {topReceivables.length === 0 ? (
              <Card style={styles.emptyCard}>
                <Text style={styles.emptyText}>No pending receivables.</Text>
              </Card>
            ) : (
              topReceivables.map((d, index) => (
                <TouchableOpacity
                  key={d.id}
                  onPress={() => handleOpenCustomerReport(d.id)}
                  activeOpacity={0.7}
                  testID={`reports-customer-item-${d.id}`}
                >
                  <Card style={styles.itemCard}>
                    <View style={styles.itemRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemName}>
                          {index + 1}. {d.name}
                        </Text>
                        {d.phone ? <Text style={styles.itemPhone}>{d.phone}</Text> : null}
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <Text style={[styles.itemDueAmount, { color: colors.statusCredit }]}>
                          {formatINR(d.balanceMinor)}
                        </Text>
                        <Text
                          style={{ fontSize: 12, color: colors.brandPrimary, fontWeight: '600' }}
                        >
                          View Report &gt;
                        </Text>
                      </View>
                    </View>
                  </Card>
                </TouchableOpacity>
              ))
            )}
          </>
        )}

        {activeTab === 'CASHBOOK' && (
          <>
            <Card style={styles.heroCard}>
              <Text style={styles.heroLabel}>Net Cash Balance</Text>
              <Text style={styles.heroAmount}>{formatINR(cashSummary.netCashBalanceMinor)}</Text>
              <View style={styles.cashSplitRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cashSplitLabel}>Total Cash In</Text>
                  <Text style={[styles.cashSplitVal, { color: colors.statusCredit }]}>
                    {formatINR(cashSummary.totalInMinor)}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cashSplitLabel}>Total Cash Out</Text>
                  <Text style={[styles.cashSplitVal, { color: colors.statusDebit }]}>
                    {formatINR(cashSummary.totalOutMinor)}
                  </Text>
                </View>
              </View>
            </Card>
          </>
        )}

        {activeTab === 'EXPENSES' && (
          <>
            <Card style={styles.heroCard}>
              <Text style={styles.heroLabel}>Total Recorded Expenses</Text>
              <Text style={styles.heroAmount}>{formatINR(expenseSummary.totalExpenseMinor)}</Text>
            </Card>

            <Text style={styles.sectionTitle}>EXPENSES BY CATEGORY</Text>
            {Object.entries(expenseSummary.categoryTotals).length === 0 ? (
              <Card style={styles.emptyCard}>
                <Text style={styles.emptyText}>No expenses recorded yet.</Text>
              </Card>
            ) : (
              Object.entries(expenseSummary.categoryTotals).map(([cat, amt]) => {
                const pct =
                  expenseSummary.totalExpenseMinor > 0
                    ? Math.round((amt / expenseSummary.totalExpenseMinor) * 100)
                    : 0;
                return (
                  <Card key={cat} style={styles.itemCard}>
                    <View style={styles.itemRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemName}>{cat}</Text>
                        <Text style={styles.itemPhone}>{pct}% of total expenditure</Text>
                      </View>
                      <Text style={styles.itemDueAmount}>{formatINR(amt)}</Text>
                    </View>
                  </Card>
                );
              })
            )}
          </>
        )}

        {/* Share Button */}
        <Button
          title="Share Complete Report"
          variant="outline"
          onPress={handleShareSummary}
          style={styles.shareBtn}
        />
      </ScrollView>

      {/* Customer Report Options & Filters Modal */}
      <ReportOptionsModal
        visible={reportModalVisible}
        onClose={() => setReportModalVisible(false)}
        party={selectedCustomer}
        partyType="CUSTOMER"
        entries={selectedEntries}
        businessName={business?.name || 'Sri Krishna Foods'}
        businessPhone={business?.phone || '+91-9606800800'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgCanvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  backBtn: { padding: spacing.xs },
  title: { fontFamily: 'Segoe UI', fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  scroll: { padding: spacing.lg },
  offlineNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bgSecondary,
    padding: 8,
    borderRadius: radii.sm,
    marginBottom: spacing.md,
  },
  offlineNoticeText: { fontFamily: 'Segoe UI', fontSize: 12, color: colors.textSecondary },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.bgSecondary,
    borderRadius: radii.md,
    padding: 4,
    marginBottom: spacing.md,
  },
  tabItem: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: radii.sm },
  tabItemActive: { backgroundColor: colors.bgPrimary },
  tabText: { fontFamily: 'Segoe UI', fontSize: 12, fontWeight: '600', color: colors.textSecondary },
  tabTextActive: { color: colors.brandPrimary, fontWeight: '700' },
  heroCard: { padding: spacing.lg, marginBottom: spacing.md },
  heroLabel: { fontFamily: 'Segoe UI', fontSize: 13, color: colors.textSecondary, marginBottom: 4 },
  heroAmount: { ...typography.amountLarge, color: colors.textPrimary, marginBottom: spacing.xs },
  heroFormula: { fontFamily: 'Segoe UI', fontSize: 12, color: colors.textMuted, lineHeight: 16 },
  heroSubText: { fontFamily: 'Segoe UI', fontSize: 12, color: colors.textMuted },
  metricGrid: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.md },
  metricCard: { flex: 1, padding: spacing.md },
  overviewCard: { padding: spacing.md, marginBottom: spacing.md },
  metricHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  metricTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  metricVal: { fontFamily: 'Segoe UI', fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  metricSub: { fontFamily: 'Segoe UI', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  sectionTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
  },
  itemCard: { padding: spacing.md, marginBottom: spacing.xs },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemName: { fontFamily: 'Segoe UI', fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  itemPhone: { fontFamily: 'Segoe UI', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  itemDueAmount: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  cashSplitRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: spacing.md,
    marginTop: spacing.md,
  },
  cashSplitLabel: { fontFamily: 'Segoe UI', fontSize: 12, color: colors.textMuted },
  cashSplitVal: { fontFamily: 'Segoe UI', fontSize: 16, fontWeight: '700', marginTop: 2 },
  emptyCard: { padding: spacing.xl, alignItems: 'center', marginBottom: spacing.md },
  emptyText: { fontFamily: 'Segoe UI', fontSize: 13, color: colors.textMuted },
  shareBtn: { marginTop: spacing.md },
});
