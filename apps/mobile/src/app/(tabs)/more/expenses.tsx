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
  getLocalExpenses,
  getLocalExpenseSummary,
  saveLocalExpense,
  LocalExpense,
} from '../../../db/local-queries';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { formatINR, rupeesToPaise } from '@tally-lake/core';
import { isValidDateString } from '../../../utils/validation';
import { generateUUID } from '../../../utils/uuid';

const CATEGORIES = [
  'RENT',
  'UTILITIES',
  'SALARY',
  'TRANSPORT',
  'TEA_SNACKS',
  'MAINTENANCE',
  'OTHER',
];

const CATEGORY_LABELS: Record<string, string> = {
  RENT: 'Rent',
  UTILITIES: 'Utilities',
  SALARY: 'Salary / Wages',
  TRANSPORT: 'Transport & Freight',
  TEA_SNACKS: 'Tea & Snacks',
  MAINTENANCE: 'Maintenance',
  OTHER: 'Other Expenses',
};

export default function ExpensesScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [expenses, setExpenses] = useState<LocalExpense[]>([]);
  const [summary, setSummary] = useState<{
    categoryTotals: Record<string, number>;
    totalExpenseMinor: number;
  }>({
    categoryTotals: {},
    totalExpenseMinor: 0,
  });
  const [refreshing, setRefreshing] = useState(false);
  const [filterPeriod, setFilterPeriod] = useState<'THIS_MONTH' | 'LAST_MONTH' | 'ALL'>(
    'THIS_MONTH'
  );
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  // Add Expense Modal
  const [modalVisible, setModalVisible] = useState(false);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('TEA_SNACKS');
  const [description, setDescription] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'BANK'>('CASH');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const getDateRange = () => {
    const now = new Date();
    if (filterPeriod === 'THIS_MONTH') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
      return { startDate: start, endDate: end };
    }
    if (filterPeriod === 'LAST_MONTH') {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString().slice(0, 10);
      const end = new Date(now.getFullYear(), now.getMonth(), 0).toISOString().slice(0, 10);
      return { startDate: start, endDate: end };
    }
    return {};
  };

  const loadData = useCallback(async () => {
    try {
      const dateRange = getDateRange();
      const list = await getLocalExpenses(businessId, {
        ...dateRange,
        category: selectedCategory || undefined,
      });
      const summ = await getLocalExpenseSummary(businessId, dateRange);
      setExpenses(list);
      setSummary(summ);
    } catch (err) {
      console.error('Failed to load expenses:', err);
    }
  }, [businessId, filterPeriod, selectedCategory]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleSaveExpense = async () => {
    const errs: Record<string, string> = {};
    const trimmedAmount = amount.trim();
    if (!trimmedAmount) {
      errs.amount = 'Amount is required.';
    } else {
      const val = parseFloat(trimmedAmount);
      if (isNaN(val) || val <= 0 || !/^\d+(\.\d{1,2})?$/.test(trimmedAmount)) {
        errs.amount = 'Enter a valid amount > ₹0 (up to 2 decimals).';
      } else if (val > 100000000) {
        errs.amount = 'Amount cannot exceed ₹10,00,00,000.';
      }
    }

    if (!isValidDateString(expenseDate)) {
      errs.expenseDate = 'Date must be in YYYY-MM-DD format.';
    }

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    try {
      const expId = generateUUID();
      await saveLocalExpense({
        id: expId,
        businessId,
        amountMinor: rupeesToPaise(parseFloat(trimmedAmount)),
        category,
        description: description.trim() || null,
        paymentMethod,
        expenseDate,
      });

      setModalVisible(false);
      setAmount('');
      setDescription('');
      await loadData();
    } catch {
      setErrors({ form: 'Failed to record expense.' });
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + spacing.sm }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Expense Tracker</Text>
        <Button
          title="+ Add"
          variant="brand"
          onPress={() => {
            setAmount('');
            setDescription('');
            setExpenseDate(new Date().toISOString().slice(0, 10));
            setErrors({});
            setModalVisible(true);
          }}
          style={styles.addHeaderBtn}
        />
      </View>

      <FlatList
        data={expenses}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(insets.bottom, 16) + spacing.xl },
        ]}
        ListHeaderComponent={
          <>
            {/* Total Expense Hero Card */}
            <Card style={styles.heroCard}>
              <Text style={styles.heroLabel}>
                {filterPeriod === 'THIS_MONTH'
                  ? 'Total Expenses (This Month)'
                  : filterPeriod === 'LAST_MONTH'
                    ? 'Total Expenses (Last Month)'
                    : 'Total Expenses (All Time)'}
              </Text>
              <Text style={styles.heroAmount}>{formatINR(summary.totalExpenseMinor)}</Text>
              <Text style={styles.heroSubText}>{expenses.length} expense entries</Text>
            </Card>

            {/* Period Filters */}
            <View style={styles.periodRow}>
              {(['THIS_MONTH', 'LAST_MONTH', 'ALL'] as const).map((p) => (
                <TouchableOpacity
                  key={p}
                  style={[styles.periodPill, filterPeriod === p && styles.periodPillActive]}
                  onPress={() => setFilterPeriod(p)}
                >
                  <Text
                    style={[
                      styles.periodPillText,
                      filterPeriod === p && styles.periodPillTextActive,
                    ]}
                  >
                    {p === 'THIS_MONTH'
                      ? 'This Month'
                      : p === 'LAST_MONTH'
                        ? 'Last Month'
                        : 'All Time'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Category Breakdown Chips */}
            <Text style={styles.sectionHeading}>CATEGORY SUMMARY</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryScroll}
            >
              {CATEGORIES.map((catKey) => {
                const total = summary.categoryTotals[catKey] || 0;
                const pct =
                  summary.totalExpenseMinor > 0
                    ? Math.round((total / summary.totalExpenseMinor) * 100)
                    : 0;
                const isSelected = selectedCategory === catKey;

                return (
                  <TouchableOpacity
                    key={catKey}
                    style={[styles.catCard, isSelected && styles.catCardSelected]}
                    onPress={() => setSelectedCategory(isSelected ? null : catKey)}
                  >
                    <Text
                      style={[styles.catCardName, isSelected && { color: colors.brandPrimary }]}
                    >
                      {CATEGORY_LABELS[catKey] || catKey}
                    </Text>
                    <Text style={styles.catCardAmount}>{formatINR(total)}</Text>
                    <Text style={styles.catCardPct}>{pct}% of total</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.listHeaderRow}>
              <Text style={styles.sectionHeading}>
                {selectedCategory
                  ? `${CATEGORY_LABELS[selectedCategory] || selectedCategory} ENTRIES`
                  : 'ALL ENTRIES'}
              </Text>
              {selectedCategory && (
                <TouchableOpacity onPress={() => setSelectedCategory(null)}>
                  <Text style={styles.clearFilterText}>Show All</Text>
                </TouchableOpacity>
              )}
            </View>
          </>
        }
        renderItem={({ item }) => (
          <Card style={styles.expenseCard}>
            <View style={styles.expenseRow}>
              <View style={{ flex: 1 }}>
                <View style={styles.categoryBadge}>
                  <Text style={styles.categoryBadgeText}>
                    {CATEGORY_LABELS[item.category] || item.category}
                  </Text>
                </View>
                {item.description ? (
                  <Text style={styles.expenseDesc}>{item.description}</Text>
                ) : null}
                <Text style={styles.expenseMeta}>
                  {item.expenseDate} • {item.paymentMethod || 'CASH'}
                </Text>
              </View>
              <Text style={styles.expenseAmount}>{formatINR(item.amountMinor)}</Text>
            </View>
          </Card>
        )}
        ListEmptyComponent={
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>No expenses recorded for this period.</Text>
          </Card>
        }
      />

      {/* Add Expense Modal */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBg}
        >
          <Card style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>Add Business Expense</Text>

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

              {/* Category Selection */}
              <Text style={styles.fieldLabel}>Category *</Text>
              <View style={styles.chipGrid}>
                {CATEGORIES.map((catKey) => (
                  <TouchableOpacity
                    key={catKey}
                    style={[styles.catChip, category === catKey && styles.catChipActive]}
                    onPress={() => setCategory(catKey)}
                  >
                    <Text
                      style={[styles.catChipText, category === catKey && styles.catChipTextActive]}
                    >
                      {CATEGORY_LABELS[catKey] || catKey}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Input
                label="Date (YYYY-MM-DD)"
                required
                placeholder="2026-11-15"
                value={expenseDate}
                onChangeText={(val) => {
                  setExpenseDate(val);
                  if (errors.expenseDate)
                    setErrors((prev) => ({ ...prev, expenseDate: undefined as any }));
                }}
                error={errors.expenseDate}
              />

              {/* Payment Method */}
              <Text style={styles.fieldLabel}>Payment Mode</Text>
              <View style={styles.methodRow}>
                {(['CASH', 'UPI', 'BANK'] as const).map((m) => (
                  <TouchableOpacity
                    key={m}
                    style={[styles.methodPill, paymentMethod === m && styles.methodPillActive]}
                    onPress={() => setPaymentMethod(m)}
                  >
                    <Text
                      style={[
                        styles.methodPillText,
                        paymentMethod === m && styles.methodPillTextActive,
                      ]}
                    >
                      {m}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Input
                label="Description / Purpose (Optional)"
                placeholder="e.g. Office tea, shop electricity, freight"
                value={description}
                onChangeText={setDescription}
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
                  title="Save Expense"
                  variant="brand"
                  onPress={handleSaveExpense}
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
  addHeaderBtn: { paddingVertical: 6, paddingHorizontal: 12 },
  listContent: { padding: spacing.lg },
  heroCard: { padding: spacing.lg, marginBottom: spacing.md },
  heroLabel: { fontFamily: 'Segoe UI', fontSize: 13, color: colors.textSecondary, marginBottom: 4 },
  heroAmount: { ...typography.amountLarge, color: colors.textPrimary, marginBottom: 2 },
  heroSubText: { fontFamily: 'Segoe UI', fontSize: 12, color: colors.textMuted },
  periodRow: { flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.md },
  periodPill: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.bgSecondary,
  },
  periodPillActive: { backgroundColor: colors.brandPrimary },
  periodPillText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  periodPillTextActive: { color: colors.textInverse },
  sectionHeading: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
  },
  categoryScroll: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingBottom: spacing.sm,
    marginBottom: spacing.md,
  },
  catCard: {
    width: 140,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.bgPrimary,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  catCardSelected: { borderColor: colors.brandPrimary, backgroundColor: colors.brandSoft },
  catCardName: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  catCardAmount: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  catCardPct: { fontFamily: 'Segoe UI', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  listHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  clearFilterText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.brandPrimary,
  },
  expenseCard: { padding: spacing.md, marginBottom: spacing.sm },
  expenseRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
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
  expenseDesc: { fontFamily: 'Segoe UI', fontSize: 14, color: colors.textPrimary },
  expenseMeta: { fontFamily: 'Segoe UI', fontSize: 12, color: colors.textMuted, marginTop: 2 },
  expenseAmount: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  emptyCard: { padding: spacing.xxl, alignItems: 'center' },
  emptyText: { fontFamily: 'Segoe UI', fontSize: 14, color: colors.textMuted },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: {
    maxHeight: '90%',
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    padding: spacing.xl,
    backgroundColor: colors.bgPrimary,
  },
  modalTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.md,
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
  methodRow: { flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.md },
  methodPill: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: radii.sm,
    backgroundColor: colors.bgSecondary,
  },
  methodPillActive: {
    backgroundColor: colors.brandSoft,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  methodPillText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  methodPillTextActive: { color: colors.brandPrimary },
  formErrorText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.statusDebit,
    marginBottom: spacing.sm,
  },
  modalActions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.lg },
});
