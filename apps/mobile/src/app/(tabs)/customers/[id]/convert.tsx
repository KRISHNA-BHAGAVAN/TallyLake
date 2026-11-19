import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../../auth/auth-context';
import { getLocalDb } from '../../../../db/sqlite';
import {
  getLocalCustomerById,
  getLocalCustomers,
  updateLocalCustomerParent,
} from '../../../../db/local-queries';
import { Card } from '../../../../components/Card';
import { Button } from '../../../../components/Button';
import { colors, radii, spacing, typography } from '../../../../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatINR, validateHierarchyAssignment } from '@tally-lake/core';
import { Customer } from '@tally-lake/contracts';

export default function ConvertHierarchyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
  const [subCustomersOfThisCustomer, setSubCustomersOfThisCustomer] = useState<Customer[]>([]);
  const [selectedParentId, setSelectedParentId] = useState<string | null>(null);
  const [parentSearch, setParentSearch] = useState('');
  const [parentUnallocatedCreditsMinor, setParentUnallocatedCreditsMinor] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function loadData() {
      if (!id) return;
      const cust = await getLocalCustomerById(id);
      setCustomer(cust);
      setSelectedParentId(cust?.parentCustomerId || null);

      const all = await getLocalCustomers(businessId);
      setAllCustomers(all);

      const children = all.filter((c) => c.parentCustomerId === id);
      setSubCustomersOfThisCustomer(children);

      if (cust?.parentCustomerId) {
        const db = await getLocalDb();
        const parentPayments = await db.getAllAsync<any>(
          `SELECT unallocated_amount_minor FROM payments WHERE customer_id = ? AND business_id = ?`,
          [cust.parentCustomerId, businessId]
        );
        const unalloc = parentPayments.reduce(
          (s: number, p: any) => s + p.unallocated_amount_minor,
          0
        );
        setParentUnallocatedCreditsMinor(unalloc);
      }
    }
    loadData();
  }, [id, businessId]);

  const handleConvert = async () => {
    if (!customer) return;

    let targetParent: Customer | null = null;
    if (selectedParentId) {
      targetParent = allCustomers.find((c) => c.id === selectedParentId) || null;
    }

    const validation = validateHierarchyAssignment({
      customer,
      targetParent,
      existingSubCustomersOfCustomer: subCustomersOfThisCustomer,
    });

    if (!validation.valid) {
      Alert.alert(t('common.error'), validation.error);
      return;
    }

    setSaving(true);
    try {
      await updateLocalCustomerParent(customer.id, selectedParentId);
      Alert.alert(t('common.success'), 'Customer hierarchy updated. Ledger history preserved.');
      router.back();
    } catch {
      Alert.alert(t('common.error'), 'Failed to update hierarchy.');
    } finally {
      setSaving(false);
    }
  };

  if (!customer) {
    return (
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 16) }]}>
        <Text style={styles.loadingText}>{t('common.loading')}</Text>
      </View>
    );
  }

  // Eligible parents: top-level customers (not itself, and not a sub-customer)
  const currentParentName =
    allCustomers.find((c) => c.id === customer.parentCustomerId)?.name || 'Parent';

  const eligibleParents = allCustomers.filter(
    (c) =>
      c.id !== customer.id &&
      !c.parentCustomerId &&
      (c.name.toLowerCase().includes(parentSearch.toLowerCase()) ||
        (c.phone && c.phone.includes(parentSearch)))
  );

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + spacing.sm }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← {t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{t('hierarchy.convertTitle')}</Text>
        <Text style={styles.customerName}>{customer.name}</Text>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.xl },
        ]}
      >
        {/* Current Hierarchy Status Banner */}
        <View style={styles.currentStatusCard}>
          <Text style={styles.currentStatusLabel}>CURRENT ROLE</Text>
          <Text style={styles.currentStatusValue}>
            {customer.parentCustomerId ? `Branch of ${currentParentName}` : 'Independent Customer'}
          </Text>
          <View style={styles.invariantBadge}>
            <Text style={styles.invariantBadgeText}>🔒 100% Ledger History Preserved</Text>
          </View>
        </View>

        <Card style={styles.infoCard}>
          <Text style={styles.infoText}>{t('hierarchy.convertHelp')}</Text>
        </Card>

        {customer.parentCustomerId &&
          selectedParentId !== customer.parentCustomerId &&
          parentUnallocatedCreditsMinor > 0 && (
            <View style={styles.warningCard}>
              <Text style={styles.warningTitle}>⚠️ Unallocated Parent Payment Notice</Text>
              <Text style={styles.warningText}>
                The current parent has {formatINR(parentUnallocatedCreditsMinor)} in unallocated
                credits. Changing or detaching this relationship will exclude this customer's
                balance from future parent payment distributions.
              </Text>
            </View>
          )}

        {subCustomersOfThisCustomer.length > 0 && (
          <View style={styles.warningCard}>
            <Text style={styles.warningTitle}>⚠️ Action Blocked</Text>
            <Text style={styles.warningText}>
              This customer currently has {subCustomersOfThisCustomer.length} sub-customer(s). You
              must reassign or remove its branches before converting it into a sub-customer.
            </Text>
          </View>
        )}

        <Text style={styles.sectionTitle}>{t('hierarchy.selectNewParent')}</Text>

        {/* Option: Make independent */}
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => setSelectedParentId(null)}
          style={[styles.optionCard, selectedParentId === null && styles.optionCardSelected]}
        >
          <Text style={[styles.optionText, selectedParentId === null && styles.optionTextSelected]}>
            🔘 {t('hierarchy.makeIndependent')}
          </Text>
        </TouchableOpacity>

        {/* Search for eligible parents */}
        <TextInput
          style={styles.searchParentInput}
          placeholder="Search eligible parents..."
          placeholderTextColor={colors.textMuted}
          value={parentSearch}
          onChangeText={setParentSearch}
        />

        {/* List of eligible parents */}
        {eligibleParents.map((p) => (
          <TouchableOpacity
            key={p.id}
            activeOpacity={0.7}
            disabled={subCustomersOfThisCustomer.length > 0}
            onPress={() => setSelectedParentId(p.id)}
            style={[
              styles.optionCard,
              selectedParentId === p.id && styles.optionCardSelected,
              subCustomersOfThisCustomer.length > 0 && { opacity: 0.5 },
            ]}
          >
            <Text
              style={[styles.optionText, selectedParentId === p.id && styles.optionTextSelected]}
            >
              🏢 Sub-customer under: {p.name}
            </Text>
          </TouchableOpacity>
        ))}

        <Button
          title={t('common.confirm')}
          variant="brand"
          onPress={handleConvert}
          loading={saving}
          disabled={subCustomersOfThisCustomer.length > 0 && selectedParentId !== null}
          style={{ marginTop: spacing.xl }}
        />
      </ScrollView>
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
    paddingBottom: spacing.sm,
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  backBtn: {
    marginBottom: spacing.xs,
  },
  backText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.brandPrimary,
    fontWeight: '600',
  },
  title: {
    fontFamily: 'Segoe UI',
    fontSize: 20,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  customerName: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 2,
  },
  scroll: {
    padding: spacing.lg,
  },
  currentStatusCard: {
    padding: spacing.md,
    backgroundColor: colors.bgPrimary,
    borderRadius: radii.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  currentStatusLabel: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.8,
  },
  currentStatusValue: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 2,
    marginBottom: 6,
  },
  invariantBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.xs,
    backgroundColor: colors.bgSecondary,
  },
  invariantBadgeText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  searchParentInput: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    backgroundColor: colors.bgPrimary,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    marginBottom: spacing.sm,
    color: colors.textPrimary,
  },
  infoCard: {
    backgroundColor: colors.brandSoft,
    borderColor: '#D4E2FF',
    marginBottom: spacing.md,
  },
  infoText: {
    fontFamily: 'Segoe UI',
    fontSize: 13,
    color: colors.brandPrimary,
    lineHeight: 18,
  },
  warningCard: {
    backgroundColor: colors.statusWarningSoft,
    borderColor: colors.statusWarning,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  warningTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    fontWeight: '700',
    color: colors.statusWarning,
    marginBottom: 4,
  },
  warningText: {
    fontFamily: 'Segoe UI',
    fontSize: 12,
    color: colors.statusWarning,
    lineHeight: 16,
  },
  sectionTitle: {
    fontFamily: 'Segoe UI',
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  optionCard: {
    backgroundColor: colors.bgPrimary,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  optionCardSelected: {
    backgroundColor: colors.brandSoft,
    borderColor: colors.brandPrimary,
  },
  optionText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    color: colors.textPrimary,
  },
  optionTextSelected: {
    fontFamily: 'Segoe UI',
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  loadingText: {
    fontFamily: 'Segoe UI',
    fontSize: 14,
    textAlign: 'center',
    marginTop: spacing.xxl,
    color: colors.textSecondary,
  },
});
