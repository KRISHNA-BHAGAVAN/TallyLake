import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  Alert,
  TouchableOpacity,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../auth/auth-context';
import { getLocalCustomers, saveLocalCustomer } from '../../../db/local-queries';
import { Card } from '../../../components/Card';
import { Button } from '../../../components/Button';
import { colors, radii, spacing, typography } from '../../../theme/tokens';
import { rupeesToPaise } from '@tally-lake/core';
import { Customer } from '@tally-lake/contracts';

export default function CreateCustomerScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { business } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [openingBalance, setOpeningBalance] = useState('');
  const [balanceType, setBalanceType] = useState<'YOU_GAVE' | 'YOU_GOT'>('YOU_GAVE');
  const [parentCustomerId, setParentCustomerId] = useState<string | null>(null);

  const [eligibleParents, setEligibleParents] = useState<Customer[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function loadEligibleParents() {
      const all = await getLocalCustomers(businessId);
      // Only top-level customers (parentCustomerId === null) can be parents
      const parents = all.filter((c) => !c.parentCustomerId);
      setEligibleParents(parents);
    }
    loadEligibleParents();
  }, [businessId]);

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert(t('common.error'), 'Customer name is required.');
      return;
    }

    setSaving(true);
    try {
      const customerId = crypto.randomUUID();
      const now = new Date().toISOString();

      const customer: Customer = {
        id: customerId,
        businessId,
        name: name.trim(),
        phone: phone.trim() || null,
        address: address.trim() || null,
        email: null,
        notes: notes.trim() || null,
        parentCustomerId,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      };

      const openingPaise = openingBalance ? rupeesToPaise(parseFloat(openingBalance) || 0) : 0;

      await saveLocalCustomer(customer, openingPaise, balanceType);
      Alert.alert(t('common.success'), 'Customer created successfully.');
      router.back();
    } catch (err: unknown) {
      Alert.alert(t('common.error'), 'Failed to save customer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← {t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{t('customers.addCustomer')}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <Card>
          <Text style={styles.label}>{t('customers.name')} *</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Ramesh Traders"
            placeholderTextColor={colors.textSecondary}
            value={name}
            onChangeText={setName}
          />

          <Text style={styles.label}>{t('customers.phone')}</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. 9876543210"
            placeholderTextColor={colors.textSecondary}
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
          />

          <Text style={styles.label}>{t('customers.address')}</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Market Yard, Vijayawada"
            placeholderTextColor={colors.textSecondary}
            value={address}
            onChangeText={setAddress}
          />

          {/* Opening balance */}
          <Text style={styles.label}>{t('customers.openingBalance')} (₹)</Text>
          <TextInput
            style={styles.input}
            placeholder="0.00"
            placeholderTextColor={colors.textSecondary}
            keyboardType="decimal-pad"
            value={openingBalance}
            onChangeText={setOpeningBalance}
          />

          {openingBalance ? (
            <View style={styles.toggleRow}>
              <TouchableOpacity
                onPress={() => setBalanceType('YOU_GAVE')}
                style={[
                  styles.toggleBtn,
                  balanceType === 'YOU_GAVE' && {
                    backgroundColor: colors.statusDebitSoft,
                    borderColor: colors.statusDebit,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.toggleText,
                    balanceType === 'YOU_GAVE' && { color: colors.statusDebit },
                  ]}
                >
                  {t('customers.iWillGet')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setBalanceType('YOU_GOT')}
                style={[
                  styles.toggleBtn,
                  balanceType === 'YOU_GOT' && {
                    backgroundColor: colors.statusCreditSoft,
                    borderColor: colors.statusCredit,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.toggleText,
                    balanceType === 'YOU_GOT' && { color: colors.statusCredit },
                  ]}
                >
                  {t('customers.iWillGive')}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Hierarchy assignment */}
          <Text style={styles.label}>{t('customers.selectParent')}</Text>
          <TouchableOpacity
            onPress={() => setParentCustomerId(null)}
            style={[styles.parentOption, parentCustomerId === null && styles.parentOptionSelected]}
          >
            <Text
              style={[styles.parentText, parentCustomerId === null && styles.parentTextSelected]}
            >
              🔘 {t('customers.noneIndependent')}
            </Text>
          </TouchableOpacity>

          {eligibleParents.map((p) => (
            <TouchableOpacity
              key={p.id}
              onPress={() => setParentCustomerId(p.id)}
              style={[
                styles.parentOption,
                parentCustomerId === p.id && styles.parentOptionSelected,
              ]}
            >
              <Text
                style={[styles.parentText, parentCustomerId === p.id && styles.parentTextSelected]}
              >
                🏢 Branch under: {p.name}
              </Text>
            </TouchableOpacity>
          ))}
        </Card>

        <Button
          title={t('common.save')}
          variant="brand"
          onPress={handleSave}
          loading={saving}
          style={styles.saveBtn}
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
  scroll: {
    padding: spacing.lg,
  },
  label: {
    ...typography.bodySmall,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
    marginTop: spacing.sm,
  },
  input: {
    backgroundColor: colors.bgSecondary,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    padding: spacing.md,
    fontSize: 15,
    color: colors.textPrimary,
  },
  toggleRow: {
    flexDirection: 'row',
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  toggleBtn: {
    flex: 1,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    marginHorizontal: 2,
  },
  toggleText: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary,
    textAlign: 'center',
  },
  parentOption: {
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginTop: spacing.xs,
    backgroundColor: colors.bgSecondary,
  },
  parentOptionSelected: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandSoft,
  },
  parentText: {
    ...typography.bodySmall,
    color: colors.textPrimary,
  },
  parentTextSelected: {
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  saveBtn: {
    marginTop: spacing.md,
  },
});
