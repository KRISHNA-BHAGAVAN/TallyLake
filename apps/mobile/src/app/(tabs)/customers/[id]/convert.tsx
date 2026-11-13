import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../../auth/auth-context';
import {
  getLocalCustomerById,
  getLocalCustomers,
  updateLocalCustomerParent,
} from '../../../../db/local-queries';
import { Card } from '../../../../components/Card';
import { Button } from '../../../../components/Button';
import { colors, radii, spacing, typography } from '../../../../theme/tokens';
import { validateHierarchyAssignment } from '@tally-lake/core';
import { Customer } from '@tally-lake/contracts';

export default function ConvertHierarchyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
  const [subCustomersOfThisCustomer, setSubCustomersOfThisCustomer] = useState<Customer[]>([]);
  const [selectedParentId, setSelectedParentId] = useState<string | null>(null);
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
      <View style={styles.container}>
        <Text style={styles.loadingText}>{t('common.loading')}</Text>
      </View>
    );
  }

  // Eligible parents: top-level customers (not itself, and not a sub-customer)
  const eligibleParents = allCustomers.filter((c) => c.id !== customer.id && !c.parentCustomerId);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← {t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{t('hierarchy.convertTitle')}</Text>
        <Text style={styles.customerName}>{customer.name}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <Card style={styles.infoCard}>
          <Text style={styles.infoText}>{t('hierarchy.convertHelp')}</Text>
        </Card>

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
  customerName: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    marginTop: 2,
  },
  scroll: {
    padding: spacing.lg,
  },
  infoCard: {
    backgroundColor: colors.brandSoft,
    borderColor: '#D4E2FF',
    marginBottom: spacing.md,
  },
  infoText: {
    ...typography.bodySmall,
    color: colors.brandPrimary,
    lineHeight: 18,
  },
  warningCard: {
    backgroundColor: colors.statusDebitSoft,
    borderColor: colors.statusDebit,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  warningTitle: {
    ...typography.bodyMedium,
    fontWeight: '700',
    color: colors.statusDebit,
    marginBottom: 4,
  },
  warningText: {
    ...typography.caption,
    color: colors.statusDebit,
  },
  sectionTitle: {
    ...typography.headingSmall,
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
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  optionTextSelected: {
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  loadingText: {
    textAlign: 'center',
    marginTop: spacing.xxl,
    ...typography.bodyMedium,
  },
});
