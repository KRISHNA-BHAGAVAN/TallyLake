import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Modal,
  RefreshControl,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { useAuth } from '../../../auth/auth-context';
import {
  getLocalCashTransactions,
  getLocalCashbookSummary,
  saveLocalCashTransaction,
  LocalCashTransaction,
} from '../../../db/local-queries';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { formatINR, rupeesToPaise } from '@tally-lake/core';
import { generateUUID } from '../../../utils/uuid';

interface RunningCashTx extends LocalCashTransaction {
  runningCashMinor: number;
}

const IN_CATEGORIES = ['Sales', 'Customer Recovery', 'Loan / Advance', 'Capital', 'Other'];
const OUT_CATEGORIES = [
  'Tea & Snacks',
  'Transport',
  'Utilities',
  'Wages',
  'Stock Purchase',
  'Rent',
  'Other',
];

export default function CashbookScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [transactions, setTransactions] = useState<RunningCashTx[]>([]);
  const [summary, setSummary] = useState({
    totalInMinor: 0,
    totalOutMinor: 0,
    netCashBalanceMinor: 0,
  });
  const [refreshing, setRefreshing] = useState(false);
  const [filterPeriod, setFilterPeriod] = useState<'TODAY' | 'WEEK' | 'MONTH' | 'ALL'>('MONTH');
  const [filterType, setFilterType] = useState<'ALL' | 'IN' | 'OUT'>('ALL');

  // Add Transaction Modal
  const [modalVisible, setModalVisible] = useState(false);
  const [txType, setTxType] = useState<'CASH_IN' | 'CASH_OUT'>('CASH_IN');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Sales');
  const [contactName, setContactName] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const getDateRange = () => {
    const now = new Date();
    if (filterPeriod === 'TODAY') {
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      return { startDate: today };
    }
    if (filterPeriod === 'WEEK') {
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
      return { startDate: weekAgo };
    }
    if (filterPeriod === 'MONTH') {
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      return { startDate: startOfMonth };
    }
    return {};
  };

  const loadData = useCallback(async () => {
    try {
      const dateRange = getDateRange();
      const allTx = await getLocalCashTransactions(businessId, dateRange);
      const summ = await getLocalCashbookSummary(businessId);
      setSummary(summ);

      // Compute running balances chronologically (oldest to newest)
      const sortedChronological = [...allTx].sort(
        (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
      );

      let running = 0;
      const withRunning: RunningCashTx[] = sortedChronological.map((tx) => {
        const isIn = tx.type === 'IN' || tx.type === 'CASH_IN';
        running += isIn ? tx.amountMinor : -tx.amountMinor;
        return { ...tx, runningCashMinor: running };
      });

      // Filter by type if selected
      let filtered = withRunning;
      if (filterType === 'IN') {
        filtered = withRunning.filter((tx) => tx.type === 'IN' || tx.type === 'CASH_IN');
      } else if (filterType === 'OUT') {
        filtered = withRunning.filter((tx) => tx.type === 'OUT' || tx.type === 'CASH_OUT');
      }

      // Display newest first
      setTransactions([...filtered].reverse());
    } catch (err) {
      console.error('Failed to load cashbook data:', err);
    }
  }, [businessId, filterPeriod, filterType]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleOpenAddModal = (type: 'CASH_IN' | 'CASH_OUT') => {
    setTxType(type);
    setCategory(type === 'CASH_IN' ? 'Sales' : 'Tea & Snacks');
    setAmount('');
    setContactName('');
    setNotes('');
    setErrors({});
    setModalVisible(true);
  };

  const handleSaveTx = async () => {
    const errs: Record<string, string> = {};
    const trimmedAmount = amount.trim();
    if (!trimmedAmount) {
      errs.amount = 'Amount is required.';
    } else {
      const val = parseFloat(trimmedAmount);
      if (isNaN(val) || val <= 0 || !/^\d+(\.\d{1,2})?$/.test(trimmedAmount)) {
        errs.amount = 'Please enter a valid amount greater than ₹0 (up to 2 decimals).';
      } else if (val > 100000000) {
        errs.amount = 'Amount cannot exceed ₹10,00,00,000.';
      }
    }

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    try {
      const txId = generateUUID();
      const now = new Date().toISOString();
      await saveLocalCashTransaction({
        id: txId,
        businessId,
        type: txType,
        amountMinor: rupeesToPaise(parseFloat(trimmedAmount)),
        category,
        contactName: contactName.trim() || null,
        notes: notes.trim() || null,
        occurredAt: now,
      });

      setModalVisible(false);
      await loadData();
    } catch {
      setErrors({ form: 'Failed to record cash transaction.' });
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + spacing.sm }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Daily Cashbook</Text>
        <View style={{ width: 22 }} />
      </View>

      <FlatList
        data={transactions}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 80 },
        ]}
        ListHeaderComponent={
          <>
            {/* Balance Hero Card */}
            <Card style={styles.heroCard}>
              <Text style={styles.heroLabel}>Net Cash in Hand</Text>
              <Text style={styles.heroAmount}>{formatINR(summary.netCashBalanceMinor)}</Text>
              <View style={styles.summaryRow}>
                <View style={styles.summaryCol}>
                  <Text style={styles.summaryColLabel}>Total In (+)</Text>
                  <Text style={[styles.summaryColAmount, { color: colors.statusCredit }]}>
                    {formatINR(summary.totalInMinor)}
                  </Text>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryCol}>
                  <Text style={styles.summaryColLabel}>Total Out (-)</Text>
                  <Text style={[styles.summaryColAmount, { color: colors.statusDebit }]}>
                    {formatINR(summary.totalOutMinor)}
                  </Text>
                </View>
              </View>
            </Card>

            {/* Filter Pills */}
            <View style={styles.filterSection}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterPills}
              >
                {(['TODAY', 'WEEK', 'MONTH', 'ALL'] as const).map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.pill, filterPeriod === p && styles.pillActive]}
                    onPress={() => setFilterPeriod(p)}
                  >
                    <Text style={[styles.pillText, filterPeriod === p && styles.pillTextActive]}>
                      {p === 'TODAY'
                        ? 'Today'
                        : p === 'WEEK'
                          ? 'This Week'
                          : p === 'MONTH'
                            ? 'This Month'
                            : 'All Time'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <View style={styles.typeFilterRow}>
                {(['ALL', 'IN', 'OUT'] as const).map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.typePill, filterType === t && styles.typePillActive]}
                    onPress={() => setFilterType(t)}
                  >
                    <Text
                      style={[styles.typePillText, filterType === t && styles.typePillTextActive]}
                    >
                      {t === 'ALL' ? 'All' : t === 'IN' ? 'Cash In' : 'Cash Out'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </>
        }
        renderItem={({ item }) => {
          const isIn = item.type === 'IN' || item.type === 'CASH_IN';
          const dateStr = new Date(item.occurredAt).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          });

          return (
            <Card style={styles.txCard}>
              <View style={styles.txRow}>
                <View style={{ flex: 1 }}>
                  <View style={styles.categoryBadge}>
                    <Text style={styles.categoryBadgeText}>{item.category || 'General'}</Text>
                  </View>
                  {item.contactName ? (
                    <Text style={styles.contactName}>{item.contactName}</Text>
                  ) : null}
                  {item.notes ? <Text style={styles.txNotes}>{item.notes}</Text> : null}
                  <Text style={styles.txDate}>{dateStr}</Text>
                </View>

                <View style={styles.txAmountCol}>
                  <Text
                    style={[
                      styles.txAmount,
                      { color: isIn ? colors.statusCredit : colors.statusDebit },
                    ]}
                  >
                    {isIn ? '+' : '-'} {formatINR(item.amountMinor)}
                  </Text>
                  <Text style={styles.runningBal}>Bal: {formatINR(item.runningCashMinor)}</Text>
                </View>
              </View>
            </Card>
          );
        }}
        ListEmptyComponent={
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>No cash transactions recorded for this period.</Text>
          </Card>
        }
      />

      {/* Sticky Bottom Actions */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Button
          title="+ Cash In"
          variant="got"
          onPress={() => handleOpenAddModal('CASH_IN')}
          style={styles.actionBtn}
        />
        <Button
          title="- Cash Out"
          variant="gave"
          onPress={() => handleOpenAddModal('CASH_OUT')}
          style={styles.actionBtn}
        />
      </View>

      {/* Add Transaction Modal */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBg}
        >
          <Card style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>
                {txType === 'CASH_IN' ? 'Record Cash In' : 'Record Cash Out'}
              </Text>

              {/* Type Switcher */}
              <View style={styles.typeSwitcher}>
                <TouchableOpacity
                  style={[styles.switchOption, txType === 'CASH_IN' && styles.switchOptionIn]}
                  onPress={() => {
                    setTxType('CASH_IN');
                    setCategory('Sales');
                  }}
                >
                  <Text
                    style={[
                      styles.switchText,
                      txType === 'CASH_IN' && { color: colors.statusCredit, fontWeight: '700' },
                    ]}
                  >
                    + Cash In
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.switchOption, txType === 'CASH_OUT' && styles.switchOptionOut]}
                  onPress={() => {
                    setTxType('CASH_OUT');
                    setCategory('Tea & Snacks');
                  }}
                >
                  <Text
                    style={[
                      styles.switchText,
                      txType === 'CASH_OUT' && { color: colors.statusDebit, fontWeight: '700' },
                    ]}
                  >
                    - Cash Out
                  </Text>
                </TouchableOpacity>
              </View>

              <Input
                label="Amount (₹)"
                required
                placeholder="0.00"
                keyboardType="decimal-pad"
                value={amount}
                onChangeText={(val) => {
                  setAmount(val);
                  if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined as any }));
                }}
                error={errors.amount}
              />

              {/* Category Chips */}
              <Text style={styles.fieldLabel}>Category</Text>
              <View style={styles.chipGrid}>
                {(txType === 'CASH_IN' ? IN_CATEGORIES : OUT_CATEGORIES).map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.catChip, category === cat && styles.catChipActive]}
                    onPress={() => setCategory(cat)}
                  >
                    <Text
                      style={[styles.catChipText, category === cat && styles.catChipTextActive]}
                    >
                      {cat}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Input
                label="Party / Contact Name (Optional)"
                placeholder="e.g. Ramesh Chaiwala"
                value={contactName}
                onChangeText={setContactName}
              />

              <Input
                label="Notes / Remarks (Optional)"
                placeholder="e.g. Counter sales or delivery tip"
                value={notes}
                onChangeText={setNotes}
              />

              {errors.form ? <Text style={styles.formErrorText}>{errors.form}</Text> : null}

              <View style={styles.modalActions}>
                <Button
                  title="Cancel"
                  variant="outline"
                  onPress={() => setModalVisible(false)}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Save Entry"
                  variant="brand"
                  onPress={handleSaveTx}
                  style={{ flex: 1 }}
                />
              </View>
            </ScrollView>
          </Card>
        </KeyboardAvoidingView>
      </Modal>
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
  listContent: { padding: spacing.lg },
  heroCard: { padding: spacing.lg, marginBottom: spacing.md },
  heroLabel: { fontFamily: 'Segoe UI', fontSize: 13, color: colors.textSecondary, marginBottom: 4 },
  heroAmount: { ...typography.amountLarge, color: colors.textPrimary, marginBottom: spacing.md },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: spacing.md,
  },
  summaryCol: { flex: 1 },
  summaryColLabel: { fontFamily: 'Segoe UI', fontSize: 12, color: colors.textMuted },
  summaryColAmount: { fontFamily: 'Segoe UI', fontSize: 16, fontWeight: '700', marginTop: 2 },
  summaryDivider: {
    width: 1,
    height: 32,
    backgroundColor: colors.borderLight,
    marginHorizontal: spacing.md,
  },
  filterSection: { marginBottom: spacing.md },
  filterPills: { flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.sm },
  pill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: colors.bgSecondary,
  },
  pillActive: { backgroundColor: colors.brandPrimary },
  pillText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  pillTextActive: { color: colors.textInverse },
  typeFilterRow: { flexDirection: 'row', gap: spacing.xs },
  typePill: {
    flex: 1,
    paddingVertical: 6,
    alignItems: 'center',
    borderRadius: radii.sm,
    backgroundColor: colors.bgSecondary,
  },
  typePillActive: {
    backgroundColor: colors.brandSoft,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  typePillText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  typePillTextActive: { color: colors.brandPrimary },
  txCard: { padding: spacing.md, marginBottom: spacing.sm },
  txRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  categoryBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.xs,
    backgroundColor: colors.bgSecondary,
    marginBottom: 4,
  },
  categoryBadgeText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  contactName: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  txNotes: { fontFamily: 'Segoe UI', fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  txDate: { fontFamily: 'Segoe UI', fontSize: 12, color: colors.textMuted, marginTop: 4 },
  txAmountCol: { alignItems: 'flex-end' },
  txAmount: { fontFamily: 'Segoe UI', fontSize: 16, fontWeight: '700' },
  runningBal: { fontFamily: 'Segoe UI', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  emptyCard: { padding: spacing.xxl, alignItems: 'center' },
  emptyText: { fontFamily: 'Segoe UI', fontSize: 14, color: colors.textMuted },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.bgPrimary,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    elevation: 8,
  },
  actionBtn: { flex: 1 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: {
    maxHeight: '90%',
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    padding: spacing.xl,
  },
  modalTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  typeSwitcher: {
    flexDirection: 'row',
    backgroundColor: colors.bgSecondary,
    borderRadius: radii.md,
    padding: 4,
    marginBottom: spacing.md,
  },
  switchOption: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: radii.sm },
  switchOptionIn: {
    backgroundColor: colors.statusCreditSoft,
    borderWidth: 1,
    borderColor: colors.statusCredit,
  },
  switchOptionOut: {
    backgroundColor: colors.statusDebitSoft,
    borderWidth: 1,
    borderColor: colors.statusDebit,
  },
  switchText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  fieldLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.md },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.sm,
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  catChipActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  catChipText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  catChipTextActive: { color: colors.textInverse },
  formErrorText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.statusDebit,
    marginBottom: spacing.sm,
  },
  modalActions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.lg },
});
