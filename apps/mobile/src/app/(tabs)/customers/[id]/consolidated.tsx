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
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../../auth/auth-context';
import { getLocalParentConsolidatedView, saveLocalPayment } from '../../../../db/local-queries';
import { Card } from '../../../../components/Card';
import { Button } from '../../../../components/Button';
import { colors, radii, spacing, typography } from '../../../../theme/tokens';
import { formatINR, rupeesToPaise, allocatePaymentOldestFirst } from '@tally-lake/core';
import { Payment } from '@tally-lake/contracts';

export default function ConsolidatedViewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [data, setData] = useState<any>(null);
  const [allocateModalVisible, setAllocateModalVisible] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<any>(null);
  const [allocationInputs, setAllocationInputs] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  // New parent payment modal state
  const [paymentModalVisible, setPaymentModalVisible] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentRef, setPaymentRef] = useState('');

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
    setAllocateModalVisible(true);
  };

  // Run oldest-first auto-allocation inside modal
  const handleAutoAllocate = () => {
    if (!selectedPayment || !data?.summary?.subCustomers) return;

    const outstandingItems = data.summary.subCustomers.map((sc: any) => ({
      id: sc.customerId,
      subCustomerId: sc.customerId,
      subCustomerName: sc.name,
      dueOrOccurredDate: new Date().toISOString(),
      outstandingMinor: sc.outstandingBalanceMinor,
    }));

    const result = allocatePaymentOldestFirst({
      paymentAmountMinor: selectedPayment.unallocated_amount_minor,
      outstandingItems,
    });

    const newInputs: Record<string, string> = {};
    result.allocations.forEach((a) => {
      newInputs[a.subCustomerId] = (a.amountMinor / 100).toString();
    });
    setAllocationInputs(newInputs);
  };

  // Submit manual or auto allocation
  const handleSaveAllocation = async () => {
    if (!selectedPayment) return;

    const allocationsToSave: Array<{ subCustomerId: string; amountMinor: number }> = [];
    let sumMinor = 0;

    for (const [subCustomerId, textVal] of Object.entries(allocationInputs)) {
      const val = parseFloat(textVal) || 0;
      if (val > 0) {
        const minor = rupeesToPaise(val);
        allocationsToSave.push({ subCustomerId, amountMinor: minor });
        sumMinor += minor;
      }
    }

    if (sumMinor > selectedPayment.unallocated_amount_minor) {
      Alert.alert(
        t('common.error'),
        `Total allocated (₹${sumMinor / 100}) cannot exceed unallocated amount (₹${selectedPayment.unallocated_amount_minor / 100}).`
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
        unallocatedAmountMinor: selectedPayment.unallocated_amount_minor - sumMinor,
        paymentDate: selectedPayment.payment_date,
        paymentMethod: selectedPayment.payment_method,
        reference: selectedPayment.reference,
        notes: selectedPayment.notes,
        createdByUserId: selectedPayment.created_by_user_id,
        createdAt: selectedPayment.created_at,
        updatedAt: new Date().toISOString(),
        allocations: [],
      };

      await saveLocalPayment(paymentObj, allocationsToSave);
      setAllocateModalVisible(false);
      loadConsolidated();
      Alert.alert(t('common.success'), 'Payment allocated successfully.');
    } catch (err: unknown) {
      Alert.alert(t('common.error'), 'Failed to allocate payment.');
    } finally {
      setSaving(false);
    }
  };

  // Record a central parent-level payment
  const handleCreateParentPayment = async () => {
    const amountVal = parseFloat(paymentAmount) || 0;
    if (amountVal <= 0) {
      Alert.alert(t('common.error'), 'Enter a valid payment amount.');
      return;
    }

    setSaving(true);
    try {
      const paymentId = crypto.randomUUID();
      const amountMinor = rupeesToPaise(amountVal);
      const now = new Date().toISOString();

      const newPayment: Payment = {
        id: paymentId,
        businessId,
        customerId: id,
        amountMinor,
        unallocatedAmountMinor: amountMinor, // default unallocated
        paymentDate: now,
        paymentMethod: 'CASH',
        reference: paymentRef.trim() || null,
        notes: 'Central payment received at parent level',
        createdByUserId: null,
        createdAt: now,
        updatedAt: now,
        allocations: [],
      };

      // Save without allocations initially
      await saveLocalPayment(newPayment, []);
      setPaymentModalVisible(false);
      setPaymentAmount('');
      setPaymentRef('');
      loadConsolidated();
      Alert.alert(t('common.success'), 'Central payment recorded as unallocated.');
    } catch (err: unknown) {
      Alert.alert(t('common.error'), 'Failed to record parent payment.');
    } finally {
      setSaving(false);
    }
  };

  if (!data) {
    return (
      <View style={styles.container}>
        <Text style={styles.loadingText}>{t('common.loading')}</Text>
      </View>
    );
  }

  const { parent, summary, payments } = data;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← {t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{t('hierarchy.consolidatedTitle')}</Text>
        <Text style={styles.parentName}>{parent.name}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Consolidated Financial Summary Card */}
        <Card style={styles.summaryCard}>
          <View style={styles.row}>
            <Text style={styles.label}>{t('hierarchy.grossOutstanding')}</Text>
            <Text style={[styles.val, { color: colors.statusDebit }]}>
              {formatINR(summary.grossConsolidatedOutstandingMinor)}
            </Text>
          </View>

          <View style={[styles.row, styles.unallocatedRow]}>
            <View>
              <Text style={styles.unallocatedLabel}>{t('hierarchy.unallocatedCredits')}</Text>
              <Text style={styles.unallocatedSub}>Credits held at parent level</Text>
            </View>
            <Text style={[styles.val, { color: colors.brandPrimary }]}>
              - {formatINR(summary.unallocatedCreditsMinor)}
            </Text>
          </View>

          <View style={[styles.row, styles.netRow]}>
            <Text style={styles.netLabel}>{t('hierarchy.netConsolidatedDue')}</Text>
            <Text style={[styles.netVal, { color: colors.textPrimary }]}>
              {formatINR(summary.netConsolidatedDueMinor)}
            </Text>
          </View>

          <Button
            title="+ Record Central Parent Payment"
            variant="brand"
            onPress={() => setPaymentModalVisible(true)}
            style={{ marginTop: spacing.md }}
          />
        </Card>

        {/* Sub-Customers / Branches breakdown */}
        <Text style={styles.sectionTitle}>{t('hierarchy.subCustomersList')}</Text>
        {summary.subCustomers.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>No sub-customers assigned to this parent yet.</Text>
          </Card>
        ) : (
          summary.subCustomers.map((sc: any) => (
            <TouchableOpacity
              key={sc.customerId}
              activeOpacity={0.7}
              onPress={() => router.push(`/customers/${sc.customerId}`)}
            >
              <Card style={styles.branchCard}>
                <View>
                  <Text style={styles.branchName}>🏢 {sc.name}</Text>
                  <Text style={styles.branchSub}>Tap to view independent ledger</Text>
                </View>
                <Text
                  style={[
                    styles.branchAmount,
                    {
                      color:
                        sc.outstandingBalanceMinor > 0 ? colors.statusDebit : colors.textSecondary,
                    },
                  ]}
                >
                  {formatINR(sc.outstandingBalanceMinor)}
                </Text>
              </Card>
            </TouchableOpacity>
          ))
        )}

        {/* Parent Payments & Allocations History */}
        <Text style={[styles.sectionTitle, { marginTop: spacing.lg }]}>
          Parent Level Payments & Allocation Status
        </Text>
        {payments.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>No parent payments recorded yet.</Text>
          </Card>
        ) : (
          payments.map((p: any) => (
            <Card key={p.id} style={styles.paymentCard}>
              <View style={styles.paymentHeader}>
                <View>
                  <Text style={styles.paymentDate}>
                    {new Date(p.payment_date).toLocaleDateString()}
                  </Text>
                  <Text style={styles.paymentTotal}>Received: {formatINR(p.amount_minor)}</Text>
                </View>
                <View style={styles.unallocBadge}>
                  <Text style={styles.unallocBadgeText}>
                    Unallocated: {formatINR(p.unallocated_amount_minor)}
                  </Text>
                </View>
              </View>

              {p.unallocated_amount_minor > 0 && (
                <Button
                  title={t('hierarchy.allocatePayment')}
                  variant="outline"
                  onPress={() => openAllocateModal(p)}
                  style={{ marginTop: spacing.sm }}
                />
              )}
            </Card>
          ))
        )}
      </ScrollView>

      {/* Record Parent Payment Modal */}
      <Modal visible={paymentModalVisible} transparent animationType="slide">
        <View style={styles.modalBg}>
          <Card style={styles.modalCard}>
            <Text style={styles.modalTitle}>Record Parent Payment</Text>
            <Text style={styles.modalSubtitle}>
              Recorded unallocated by default against {parent.name}
            </Text>

            <Text style={styles.inputLabel}>Amount (₹) *</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="0.00"
              keyboardType="decimal-pad"
              value={paymentAmount}
              onChangeText={setPaymentAmount}
            />

            <Text style={styles.inputLabel}>Reference / UTR (Optional)</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. UTR123456"
              value={paymentRef}
              onChangeText={setPaymentRef}
            />

            <Button
              title="Save Payment"
              variant="brand"
              onPress={handleCreateParentPayment}
              loading={saving}
              style={{ marginTop: spacing.md }}
            />
            <Button
              title={t('common.cancel')}
              variant="outline"
              onPress={() => setPaymentModalVisible(false)}
              style={{ marginTop: spacing.sm }}
            />
          </Card>
        </View>
      </Modal>

      {/* Allocate Payment Modal */}
      <Modal visible={allocateModalVisible} transparent animationType="slide">
        <View style={styles.modalBg}>
          <Card style={[styles.modalCard, { maxHeight: '80%' }]}>
            <Text style={styles.modalTitle}>Allocate Payment</Text>
            <Text style={styles.modalSubtitle}>
              Unallocated Available: {formatINR(selectedPayment?.unallocated_amount_minor || 0)}
            </Text>

            <Button
              title="⚡ Auto Allocate (Oldest First)"
              variant="secondary"
              onPress={handleAutoAllocate}
              style={{ marginBottom: spacing.md }}
            />

            <ScrollView style={{ maxHeight: 240 }}>
              {summary.subCustomers.map((sc: any) => (
                <View key={sc.customerId} style={styles.allocRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.allocName}>{sc.name}</Text>
                    <Text style={styles.allocDue}>
                      Due: {formatINR(sc.outstandingBalanceMinor)}
                    </Text>
                  </View>
                  <TextInput
                    style={styles.allocInput}
                    placeholder="₹ 0"
                    keyboardType="decimal-pad"
                    value={allocationInputs[sc.customerId] || ''}
                    onChangeText={(val) =>
                      setAllocationInputs((prev) => ({ ...prev, [sc.customerId]: val }))
                    }
                  />
                </View>
              ))}
            </ScrollView>

            <Button
              title="Confirm Allocations"
              variant="brand"
              onPress={handleSaveAllocation}
              loading={saving}
              style={{ marginTop: spacing.md }}
            />
            <Button
              title={t('common.cancel')}
              variant="outline"
              onPress={() => setAllocateModalVisible(false)}
              style={{ marginTop: spacing.sm }}
            />
          </Card>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgSecondary,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xxl,
    paddingBottom: spacing.sm,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  backBtn: {
    marginBottom: spacing.xs,
  },
  backText: {
    ...typography.bodySmall,
    color: colors.brandPrimary,
    fontWeight: '600',
  },
  title: {
    ...typography.headingMedium,
    color: colors.textPrimary,
  },
  parentName: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    marginTop: 2,
  },
  scroll: {
    padding: spacing.lg,
  },
  summaryCard: {
    backgroundColor: colors.bgPrimary,
    marginBottom: spacing.lg,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  label: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
  },
  val: {
    ...typography.bodyLarge,
    fontWeight: '700',
  },
  unallocatedRow: {
    backgroundColor: colors.brandSoft,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    marginVertical: spacing.xs,
  },
  unallocatedLabel: {
    ...typography.bodySmall,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  unallocatedSub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  netRow: {
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    marginTop: spacing.sm,
    paddingTop: spacing.md,
  },
  netLabel: {
    ...typography.headingSmall,
    color: colors.textPrimary,
  },
  netVal: {
    ...typography.amountLarge,
  },
  sectionTitle: {
    ...typography.headingSmall,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  branchCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  branchName: {
    ...typography.bodyLarge,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  branchSub: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  branchAmount: {
    ...typography.bodyLarge,
    fontWeight: '800',
  },
  paymentCard: {
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  paymentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  paymentDate: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  paymentTotal: {
    ...typography.bodyMedium,
    fontWeight: '700',
    color: colors.statusCredit,
  },
  unallocBadge: {
    backgroundColor: colors.brandSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.sm,
  },
  unallocBadgeText: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  loadingText: {
    textAlign: 'center',
    marginTop: spacing.xxl,
    ...typography.bodyMedium,
  },
  emptyCard: {
    alignItems: 'center',
    padding: spacing.xl,
  },
  emptyText: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
    backgroundColor: colors.bgPrimary,
    padding: spacing.lg,
  },
  modalTitle: {
    ...typography.headingSmall,
    color: colors.textPrimary,
  },
  modalSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  inputLabel: {
    ...typography.bodySmall,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: spacing.sm,
    marginBottom: 4,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    padding: spacing.md,
    fontSize: 16,
    color: colors.textPrimary,
  },
  allocRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  allocName: {
    ...typography.bodyMedium,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  allocDue: {
    ...typography.caption,
    color: colors.statusDebit,
  },
  allocInput: {
    width: 100,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    padding: spacing.sm,
    textAlign: 'right',
    fontSize: 14,
  },
});
