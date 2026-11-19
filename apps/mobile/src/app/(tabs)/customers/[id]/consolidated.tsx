import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Building2,
  Zap,
  CheckCircle2,
  Clock,
  CreditCard,
  Plus,
  Layers,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../../../auth/auth-context';
import { generateUUID } from '../../../../utils/uuid';
import {
  getLocalParentConsolidatedView,
  saveLocalPayment,
  getSubCustomerOldestDebtDates,
} from '../../../../db/local-queries';
import { Card } from '../../../../components/Card';
import { Button } from '../../../../components/Button';
import { Input } from '../../../../components/Input';
import { colors, radii, spacing, typography } from '../../../../theme/tokens';
import { formatINR, rupeesToPaise, allocatePaymentOldestFirst } from '@tally-lake/core';
import { Payment } from '@tally-lake/contracts';
import { validateParentPaymentForm, validateAllocationInputs } from '../../../../utils/validation';

export default function ConsolidatedViewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [data, setData] = useState<any>(null);
  const [allocateModalVisible, setAllocateModalVisible] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<any>(null);
  const [allocationInputs, setAllocationInputs] = useState<Record<string, string>>({});
  const [allocationErrors, setAllocationErrors] = useState<Record<string, string>>({});
  const [autoAllocBanner, setAutoAllocBanner] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // New parent payment modal state
  const [paymentModalVisible, setPaymentModalVisible] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER'>(
    'CASH'
  );
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentErrors, setPaymentErrors] = useState<Record<string, string>>({});

  const loadConsolidated = useCallback(async () => {
    if (!id) return;
    try {
      const result = await getLocalParentConsolidatedView(id, businessId);
      setData(result);
    } catch (err) {
      console.error('Failed to load consolidated data:', err);
    }
  }, [id, businessId]);

  useEffect(() => {
    loadConsolidated();
  }, [loadConsolidated]);

  // Open allocate modal
  const openAllocateModal = (payment: any) => {
    setSelectedPayment(payment);
    const initialInputs: Record<string, string> = {};
    data?.summary?.subCustomers.forEach((sc: any) => {
      initialInputs[sc.customerId] = '';
    });
    setAllocationInputs(initialInputs);
    setAllocationErrors({});
    setAutoAllocBanner(null);
    setAllocateModalVisible(true);
  };

  // Run oldest-first auto-allocation inside modal using real debt dates
  const handleAutoAllocate = async () => {
    if (!selectedPayment || !data?.summary?.subCustomers) return;

    try {
      const subCustomerIds: string[] = data.summary.subCustomers.map((sc: any) => sc.customerId);
      const oldestDatesMap = await getSubCustomerOldestDebtDates(subCustomerIds);

      const outstandingItems = data.summary.subCustomers.map((sc: any) => ({
        id: sc.customerId,
        subCustomerId: sc.customerId,
        subCustomerName: sc.name,
        dueOrOccurredDate: oldestDatesMap[sc.customerId] || new Date().toISOString(),
        outstandingMinor: sc.outstandingBalanceMinor,
      }));

      const result = allocatePaymentOldestFirst({
        paymentAmountMinor: selectedPayment.unallocated_amount_minor,
        outstandingItems,
      });

      const newInputs: Record<string, string> = {};
      data.summary.subCustomers.forEach((sc: any) => {
        newInputs[sc.customerId] = '';
      });

      result.allocations.forEach((a) => {
        if (a.amountMinor > 0) {
          newInputs[a.subCustomerId] = (a.amountMinor / 100).toFixed(2);
        }
      });

      setAllocationInputs(newInputs);
      setAllocationErrors({});
      setAutoAllocBanner(
        `Auto-allocated ${formatINR(result.totalAllocatedMinor)} across ${result.allocations.length} branch(es) (oldest debt first).`
      );
    } catch {
      Alert.alert(t('common.error'), 'Failed to compute automatic allocation.');
    }
  };

  // Submit manual or auto allocation
  const handleSaveAllocation = async () => {
    if (!selectedPayment || !data?.summary?.subCustomers) return;

    const duesMap = new Map<string, number>();
    data.summary.subCustomers.forEach((sc: any) => {
      duesMap.set(sc.customerId, sc.outstandingBalanceMinor);
    });

    const validation = validateAllocationInputs({
      paymentAmountMinor: selectedPayment.amount_minor,
      alreadyAllocatedMinor:
        selectedPayment.amount_minor - selectedPayment.unallocated_amount_minor,
      allocationInputs,
      subCustomerOutstandings: duesMap,
    });

    if (!validation.valid) {
      setAllocationErrors(validation.errors);
      if (validation.errors.form) {
        Alert.alert(t('common.error'), validation.errors.form);
      }
      return;
    }

    if (validation.allocationsToSave.length === 0) {
      Alert.alert(
        t('common.error'),
        'Please allocate an amount greater than ₹0 to at least one branch.'
      );
      return;
    }

    setSaving(true);
    try {
      const paymentObj: Payment = {
        id: selectedPayment.id,
        businessId,
        customerId: selectedPayment.customer_id,
        amountMinor: selectedPayment.amount_minor,
        unallocatedAmountMinor:
          selectedPayment.unallocated_amount_minor - validation.totalAllocatingMinor,
        paymentDate: selectedPayment.payment_date,
        paymentMethod: selectedPayment.payment_method,
        reference: selectedPayment.reference,
        notes: selectedPayment.notes,
        createdByUserId: selectedPayment.created_by_user_id,
        createdAt: selectedPayment.created_at,
        updatedAt: new Date().toISOString(),
        allocations: [],
      };

      await saveLocalPayment(paymentObj, validation.allocationsToSave);
      setAllocateModalVisible(false);
      loadConsolidated();
      Alert.alert(t('common.success'), 'Payment allocated successfully.');
    } catch {
      Alert.alert(t('common.error'), 'Failed to allocate payment.');
    } finally {
      setSaving(false);
    }
  };

  // Record a central parent-level payment
  const handleCreateParentPayment = async () => {
    const valResult = validateParentPaymentForm({
      amount: paymentAmount,
      reference: paymentRef,
      notes: paymentNotes,
    });

    if (!valResult.valid) {
      setPaymentErrors(valResult.errors);
      return;
    }

    setSaving(true);
    try {
      const paymentId = generateUUID();
      const now = new Date().toISOString();

      const newPayment: Payment = {
        id: paymentId,
        businessId,
        customerId: id,
        amountMinor: valResult.amountMinor,
        unallocatedAmountMinor: valResult.amountMinor, // default unallocated
        paymentDate: now,
        paymentMethod,
        reference: paymentRef.trim() || null,
        notes: paymentNotes.trim() || 'Central payment received at parent level',
        createdByUserId: null,
        createdAt: now,
        updatedAt: now,
        allocations: [],
      };

      // Save without allocations initially (100% held as unallocated credit)
      await saveLocalPayment(newPayment, []);
      setPaymentModalVisible(false);
      setPaymentAmount('');
      setPaymentRef('');
      setPaymentNotes('');
      setPaymentErrors({});
      loadConsolidated();
      Alert.alert(t('common.success'), 'Central payment recorded as unallocated parent credit.');
    } catch {
      Alert.alert(t('common.error'), 'Failed to record parent payment.');
    } finally {
      setSaving(false);
    }
  };

  if (!data) {
    return (
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 16) }]}>
        <Text style={styles.loadingText}>{t('common.loading')}</Text>
      </View>
    );
  }

  const { parent, summary, payments } = data;

  // Real-time allocation total calculation for modal
  let modalAllocatingSumMinor = 0;
  for (const textVal of Object.values(allocationInputs)) {
    const val = parseFloat(textVal) || 0;
    if (val > 0) modalAllocatingSumMinor += rupeesToPaise(val);
  }
  const modalAvailableMinor = selectedPayment ? selectedPayment.unallocated_amount_minor : 0;
  const modalRemainingMinor = modalAvailableMinor - modalAllocatingSumMinor;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + spacing.sm }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: spacing.sm }}>
          <Text style={styles.title}>{t('hierarchy.consolidatedTitle')}</Text>
          <Text style={styles.parentName}>{parent.name}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.xl },
        ]}
      >
        {/* Consolidated Financial Summary Card */}
        <Card style={styles.summaryCard}>
          {/* 1. Parent Customer's Own Ledger Balance */}
          <View style={styles.row}>
            <View>
              <Text style={styles.label}>Parent Ledger Balance (Own)</Text>
              <Text style={styles.captionSub}>Direct transactions with {parent.name}</Text>
            </View>
            <Text
              style={[
                styles.val,
                {
                  color:
                    summary.parentOwnBalanceMinor > 0
                      ? colors.statusDebit
                      : summary.parentOwnBalanceMinor < 0
                        ? colors.statusCredit
                        : colors.textSecondary,
                },
              ]}
            >
              {formatINR(Math.abs(summary.parentOwnBalanceMinor))}
            </Text>
          </View>

          {/* 2. Sub-Customers Combined Balance */}
          <View style={styles.row}>
            <View>
              <Text style={styles.label}>Branches Combined Balance</Text>
              <Text style={styles.captionSub}>{summary.subCustomers.length} direct branches</Text>
            </View>
            <Text style={[styles.val, { color: colors.statusDebit }]}>
              {formatINR(summary.subCustomersGrossOutstandingMinor)}
            </Text>
          </View>

          {/* 3. Gross Consolidated Outstanding */}
          <View style={[styles.row, styles.grossRow]}>
            <Text style={styles.grossLabel}>{t('hierarchy.grossOutstanding')}</Text>
            <Text style={[styles.grossVal, { color: colors.statusDebit }]}>
              {formatINR(summary.grossConsolidatedOutstandingMinor)}
            </Text>
          </View>

          {/* 4. Unallocated Parent Payment Credits */}
          <View style={[styles.row, styles.unallocatedRow]}>
            <View>
              <Text style={styles.unallocatedLabel}>{t('hierarchy.unallocatedCredits')}</Text>
              <Text style={styles.unallocatedSub}>Unallocated central receipts</Text>
            </View>
            <Text style={[styles.val, { color: colors.brandPrimary }]}>
              - {formatINR(summary.unallocatedCreditsMinor)}
            </Text>
          </View>

          {/* 5. Net Consolidated Due / Advance */}
          <View style={[styles.row, styles.netRow]}>
            <View>
              <Text style={styles.netLabel}>
                {summary.balanceType === 'RECEIVABLE'
                  ? t('hierarchy.netConsolidatedDue')
                  : summary.balanceType === 'ADVANCE'
                    ? 'Net Consolidated Advance'
                    : 'Consolidated Net Settled'}
              </Text>
              <Text style={styles.captionSub}>
                {summary.balanceType === 'RECEIVABLE'
                  ? 'Total receivable across group'
                  : summary.balanceType === 'ADVANCE'
                    ? 'Excess parent credits held'
                    : 'All balances cleared'}
              </Text>
            </View>
            <Text
              style={[
                styles.netVal,
                {
                  color:
                    summary.balanceType === 'RECEIVABLE'
                      ? colors.statusDebit
                      : summary.balanceType === 'ADVANCE'
                        ? colors.statusCredit
                        : colors.textSecondary,
                },
              ]}
            >
              {formatINR(Math.abs(summary.netConsolidatedDueMinor))}
            </Text>
          </View>

          {/* Action Buttons */}
          <View style={styles.summaryActionsRow}>
            <Button
              title="+ Record Parent Payment"
              variant="brand"
              onPress={() => {
                setPaymentAmount('');
                setPaymentRef('');
                setPaymentNotes('');
                setPaymentErrors({});
                setPaymentModalVisible(true);
              }}
              style={{ flex: 1 }}
            />
            <Button
              title="+ Add Branch"
              variant="outline"
              onPress={() => router.push(`/customers/create?parentId=${id}`)}
              style={{ flex: 1, marginLeft: spacing.sm }}
            />
          </View>
        </Card>

        {/* Sub-Customers / Branches breakdown */}
        <Text style={styles.sectionTitle}>{t('hierarchy.subCustomersList')}</Text>
        {summary.subCustomers.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>No sub-customers assigned to this parent yet.</Text>
          </Card>
        ) : (
          summary.subCustomers.map((sc: any) => {
            const isDue = sc.outstandingBalanceMinor > 0;
            return (
              <TouchableOpacity
                key={sc.customerId}
                activeOpacity={0.7}
                onPress={() => router.push(`/customers/${sc.customerId}`)}
              >
                <Card style={styles.branchCard}>
                  <View style={styles.branchLeft}>
                    <Building2
                      size={16}
                      color={colors.brandPrimary}
                      strokeWidth={2}
                      style={{ marginRight: 8 }}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.branchName}>{sc.name}</Text>
                      <Text style={styles.branchSub}>Tap to view independent ledger</Text>
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.branchAmount,
                      { color: isDue ? colors.statusDebit : colors.textSecondary },
                    ]}
                  >
                    {formatINR(sc.outstandingBalanceMinor)}
                  </Text>
                </Card>
              </TouchableOpacity>
            );
          })
        )}

        {/* Parent Payments & Allocations History */}
        <Text style={[styles.sectionTitle, { marginTop: spacing.lg }]}>
          Parent Level Payments & Allocation History
        </Text>
        {payments.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>No parent payments recorded yet.</Text>
          </Card>
        ) : (
          payments.map((p: any) => {
            const isFullyAllocated = p.unallocated_amount_minor === 0;
            const isUnallocated = p.unallocated_amount_minor === p.amount_minor;
            const hasAllocations = Array.isArray(p.allocations) && p.allocations.length > 0;

            return (
              <Card key={p.id} style={styles.paymentCard}>
                <View style={styles.paymentHeader}>
                  <View>
                    <Text style={styles.paymentDate}>
                      {new Date(p.payment_date).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </Text>
                    <Text style={styles.paymentTotal}>Total: {formatINR(p.amount_minor)}</Text>
                    <Text style={styles.paymentMethodText}>
                      Mode: {p.payment_method || 'CASH'}
                      {p.reference ? ` • Ref: ${p.reference}` : ''}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusPill,
                      isFullyAllocated
                        ? styles.pillFullyAllocated
                        : isUnallocated
                          ? styles.pillUnallocated
                          : styles.pillPartiallyAllocated,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        isFullyAllocated
                          ? { color: colors.statusCredit }
                          : isUnallocated
                            ? { color: colors.brandPrimary }
                            : { color: colors.statusWarning },
                      ]}
                    >
                      {isFullyAllocated
                        ? 'FULLY ALLOCATED'
                        : isUnallocated
                          ? 'UNALLOCATED'
                          : 'PARTIALLY ALLOCATED'}
                    </Text>
                  </View>
                </View>

                {/* Sub-Customer Allocations Breakdown */}
                {hasAllocations && (
                  <View style={styles.allocBreakdown}>
                    <Text style={styles.allocBreakdownTitle}>ALLOCATED TO BRANCHES:</Text>
                    {p.allocations.map((a: any) => (
                      <View key={a.id} style={styles.allocBreakdownRow}>
                        <Text style={styles.allocBranchName}>
                          • {a.subCustomerName || 'Branch'}
                        </Text>
                        <Text style={styles.allocBranchAmount}>{formatINR(a.amountMinor)}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {/* Unallocated balance / Allocate CTA */}
                <View style={styles.paymentFooterRow}>
                  <Text style={styles.unallocBalanceText}>
                    Remaining Unallocated: {formatINR(p.unallocated_amount_minor)}
                  </Text>
                  {p.unallocated_amount_minor > 0 && (
                    <Button
                      title={t('hierarchy.allocatePayment')}
                      variant="outline"
                      onPress={() => openAllocateModal(p)}
                      style={styles.allocateSmallBtn}
                    />
                  )}
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      {/* Record Parent Payment Modal */}
      <Modal visible={paymentModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBg}
        >
          <Card style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>Record Parent Payment</Text>
              <Text style={styles.modalSubtitle}>
                Recorded unallocated by default against {parent.name}
              </Text>

              <Input
                label="Amount (₹)"
                required
                placeholder="0.00"
                keyboardType="decimal-pad"
                value={paymentAmount}
                onChangeText={(val) => {
                  setPaymentAmount(val);
                  if (paymentErrors.amount)
                    setPaymentErrors((prev) => ({ ...prev, amount: undefined as any }));
                }}
                error={paymentErrors.amount}
              />

              {/* Payment Method Selector */}
              <Text style={styles.inputFieldLabel}>Payment Method</Text>
              <View style={styles.methodPillRow}>
                {(['CASH', 'UPI', 'BANK_TRANSFER', 'OTHER'] as const).map((m) => (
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
                      {m === 'BANK_TRANSFER' ? 'BANK' : m}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Input
                label="Reference / UTR (Optional)"
                placeholder="e.g. UPI / IMPS UTR number"
                value={paymentRef}
                onChangeText={setPaymentRef}
                error={paymentErrors.reference}
              />

              <Input
                label="Notes / Remarks (Optional)"
                placeholder="e.g. Advance group payment"
                value={paymentNotes}
                onChangeText={setPaymentNotes}
                error={paymentErrors.notes}
              />

              <View style={styles.modalActionsRow}>
                <Button
                  title={t('common.cancel')}
                  variant="outline"
                  onPress={() => setPaymentModalVisible(false)}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Save Payment"
                  variant="brand"
                  onPress={handleCreateParentPayment}
                  loading={saving}
                  style={{ flex: 1 }}
                />
              </View>
            </ScrollView>
          </Card>
        </KeyboardAvoidingView>
      </Modal>

      {/* Allocate Payment Modal */}
      <Modal visible={allocateModalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBg}
        >
          <Card style={[styles.modalCard, { maxHeight: '90%' }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>Allocate Payment</Text>
              <Text style={styles.modalSubtitle}>
                Total Payment: {formatINR(selectedPayment?.amount_minor || 0)} • Unallocated
                Available:{' '}
                <Text style={{ fontWeight: '700', color: colors.brandPrimary }}>
                  {formatINR(modalAvailableMinor)}
                </Text>
              </Text>

              {/* Auto Allocate Button */}
              <TouchableOpacity
                style={styles.autoAllocBtn}
                activeOpacity={0.8}
                onPress={handleAutoAllocate}
              >
                <Zap
                  size={16}
                  color={colors.brandPrimary}
                  strokeWidth={2.2}
                  style={{ marginRight: 6 }}
                />
                <Text style={styles.autoAllocBtnText}>Auto Allocate (Oldest Debt First)</Text>
              </TouchableOpacity>

              {autoAllocBanner ? (
                <View style={styles.autoAllocBanner}>
                  <CheckCircle2 size={14} color={colors.statusCredit} />
                  <Text style={styles.autoAllocBannerText}>{autoAllocBanner}</Text>
                </View>
              ) : null}

              <Text style={styles.allocSectionHeader}>DISTRIBUTE TO BRANCHES</Text>

              {summary.subCustomers.map((sc: any) => {
                const scDue = sc.outstandingBalanceMinor;
                const err = allocationErrors[sc.customerId];

                return (
                  <View key={sc.customerId} style={styles.allocCard}>
                    <View style={styles.allocCardHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.allocName}>{sc.name}</Text>
                        <Text style={styles.allocDue}>Outstanding Debt: {formatINR(scDue)}</Text>
                      </View>
                      <TouchableOpacity
                        style={styles.maxDueBtn}
                        onPress={() => {
                          const fillAmt = Math.min(scDue, modalAvailableMinor);
                          setAllocationInputs((prev) => ({
                            ...prev,
                            [sc.customerId]: (fillAmt / 100).toFixed(2),
                          }));
                          if (allocationErrors[sc.customerId]) {
                            setAllocationErrors((prev) => ({
                              ...prev,
                              [sc.customerId]: undefined as any,
                            }));
                          }
                        }}
                      >
                        <Text style={styles.maxDueBtnText}>Max Due</Text>
                      </TouchableOpacity>
                    </View>

                    <TextInput
                      style={[styles.allocInputField, err && styles.allocInputError]}
                      placeholder="₹ 0.00"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="decimal-pad"
                      value={allocationInputs[sc.customerId] || ''}
                      onChangeText={(val) => {
                        setAllocationInputs((prev) => ({ ...prev, [sc.customerId]: val }));
                        if (allocationErrors[sc.customerId]) {
                          setAllocationErrors((prev) => ({
                            ...prev,
                            [sc.customerId]: undefined as any,
                          }));
                        }
                      }}
                    />
                    {err ? <Text style={styles.allocErrorText}>{err}</Text> : null}
                  </View>
                );
              })}

              {/* Dynamic Calculation Summary */}
              <View style={styles.allocCalculationCard}>
                <View style={styles.calcRow}>
                  <Text style={styles.calcLabel}>Total Allocating:</Text>
                  <Text style={styles.calcVal}>{formatINR(modalAllocatingSumMinor)}</Text>
                </View>
                <View style={styles.calcRow}>
                  <Text style={styles.calcLabel}>Remaining as Parent Credit:</Text>
                  <Text
                    style={[
                      styles.calcVal,
                      {
                        color: modalRemainingMinor < 0 ? colors.statusDebit : colors.brandPrimary,
                      },
                    ]}
                  >
                    {formatINR(modalRemainingMinor)}
                  </Text>
                </View>
              </View>

              <View style={styles.modalActionsRow}>
                <Button
                  title={t('common.cancel')}
                  variant="outline"
                  onPress={() => setAllocateModalVisible(false)}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Confirm Allocations"
                  variant="brand"
                  onPress={handleSaveAllocation}
                  loading={saving}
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
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  backBtn: {
    padding: spacing.xs,
  },
  title: {
    fontFamily: 'Segoe UI',
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  parentName: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 2,
  },
  scroll: {
    padding: spacing.lg,
  },
  summaryCard: {
    backgroundColor: colors.bgPrimary,
    marginBottom: spacing.lg,
    padding: spacing.lg,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  label: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textSecondary,
  },
  captionSub: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  val: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
  },
  grossRow: {
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: spacing.sm,
    marginTop: spacing.xs,
  },
  grossLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  grossVal: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
  },
  unallocatedRow: {
    backgroundColor: colors.brandSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.md,
    marginVertical: spacing.xs,
  },
  unallocatedLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  unallocatedSub: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
  },
  netRow: {
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
  },
  netLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  netVal: {
    fontFamily: 'Segoe UI',
    fontSize: 22,
    fontWeight: '800',
  },
  summaryActionsRow: {
    flexDirection: 'row',
    marginTop: spacing.md,
  },
  sectionTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.sm,
    letterSpacing: 0.3,
  },
  branchCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  branchLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  branchName: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  branchSub: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  branchAmount: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
  },
  paymentCard: {
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  paymentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  paymentDate: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
  },
  paymentTotal: {
    fontFamily: 'Segoe UI',
    fontSize: 15,
    fontWeight: '700',
    color: colors.statusCredit,
    marginTop: 2,
  },
  paymentMethodText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.xs,
  },
  pillFullyAllocated: {
    backgroundColor: colors.statusCreditSoft,
  },
  pillUnallocated: {
    backgroundColor: colors.brandSoft,
  },
  pillPartiallyAllocated: {
    backgroundColor: colors.statusWarningSoft,
  },
  statusPillText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
  },
  allocBreakdown: {
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  allocBreakdownTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  allocBreakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  allocBranchName: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textPrimary,
  },
  allocBranchAmount: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  paymentFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  unallocBalanceText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
  },
  allocateSmallBtn: {
    paddingVertical: 4,
    paddingHorizontal: spacing.sm,
  },
  loadingText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    textAlign: 'center',
    marginTop: spacing.xxl,
    color: colors.textSecondary,
  },
  emptyCard: {
    alignItems: 'center',
    padding: spacing.xl,
  },
  emptyText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.textSecondary,
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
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
  },
  modalSubtitle: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: spacing.md,
    marginTop: 2,
  },
  inputFieldLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  methodPillRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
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
  methodPillTextActive: {
    color: colors.brandPrimary,
  },
  modalActionsRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  autoAllocBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brandSoft,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    paddingVertical: 10,
    borderRadius: radii.md,
    marginBottom: spacing.sm,
  },
  autoAllocBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  autoAllocBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.statusCreditSoft,
    padding: spacing.sm,
    borderRadius: radii.sm,
    marginBottom: spacing.sm,
  },
  autoAllocBannerText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.statusCredit,
    flex: 1,
  },
  allocSectionHeader: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.5,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
  allocCard: {
    backgroundColor: colors.bgSecondary,
    borderRadius: radii.md,
    padding: spacing.sm,
    marginBottom: spacing.xs,
  },
  allocCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  allocName: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  allocDue: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  maxDueBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: colors.bgPrimary,
    borderRadius: radii.xs,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  maxDueBtnText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.brandPrimary,
  },
  allocInputField: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    backgroundColor: colors.bgPrimary,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    color: colors.textPrimary,
  },
  allocInputError: {
    borderColor: colors.statusDebit,
  },
  allocErrorText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.statusDebit,
    marginTop: 2,
  },
  allocCalculationCard: {
    backgroundColor: colors.bgSecondary,
    padding: spacing.md,
    borderRadius: radii.md,
    marginTop: spacing.sm,
  },
  calcRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 2,
  },
  calcLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.textSecondary,
  },
  calcVal: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
});
