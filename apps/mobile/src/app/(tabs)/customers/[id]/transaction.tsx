import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  Alert,
  TouchableOpacity,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../../auth/auth-context';
import { saveLocalLedgerEntry } from '../../../../db/local-queries';
import { Card } from '../../../../components/Card';
import { Button } from '../../../../components/Button';
import { colors, radii, spacing, typography } from '../../../../theme/tokens';
import { rupeesToPaise } from '@tally-lake/core';
import { LedgerEntry } from '@tally-lake/contracts';

export default function AddTransactionScreen() {
  const { id, type } = useLocalSearchParams<{ id: string; type: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const { business, user } = useAuth();
  const businessId = business?.id || '00000000-0000-0000-0000-000000000001';

  const entryType: 'YOU_GAVE' | 'YOU_GOT' = type === 'YOU_GOT' ? 'YOU_GOT' : 'YOU_GAVE';
  const isGave = entryType === 'YOU_GAVE';

  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'BANK_TRANSFER' | 'OTHER'>(
    'CASH'
  );
  const [reference, setReference] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const val = parseFloat(amount) || 0;
    if (val <= 0) {
      Alert.alert(t('common.error'), 'Please enter a valid amount.');
      return;
    }

    setSaving(true);
    try {
      const entryId = crypto.randomUUID();
      const now = new Date().toISOString();

      const entry: LedgerEntry = {
        id: entryId,
        businessId,
        customerId: id,
        entryType,
        amountMinor: rupeesToPaise(val),
        currency: 'INR',
        occurredAt: now,
        dueDate: dueDate.trim() || null,
        description: description.trim() || (isGave ? 'Credit Given' : 'Payment Received'),
        paymentMethod: !isGave ? paymentMethod : null,
        reference: reference.trim() || null,
        attachmentUri: null,
        status: 'POSTED',
        reversalOfId: null,
        reversalReason: null,
        createdByUserId: user?.id || null,
        createdAt: now,
        updatedAt: now,
      };

      await saveLocalLedgerEntry(entry);
      router.back();
    } catch {
      Alert.alert(t('common.error'), 'Failed to save transaction.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.header,
          { backgroundColor: isGave ? colors.statusDebit : colors.statusCredit },
        ]}
      >
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← {t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{isGave ? t('ledger.youGave') : t('ledger.youGot')}</Text>
        <Text style={styles.headerSubtitle}>
          {isGave ? t('ledger.youGaveDesc') : t('ledger.youGotDesc')}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <Card style={styles.card}>
          <Text style={styles.label}>{t('ledger.amount')} (₹) *</Text>
          <TextInput
            style={[styles.input, styles.amountInput]}
            placeholder="0"
            placeholderTextColor={colors.textSecondary}
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={setAmount}
            autoFocus
          />

          <Text style={styles.label}>{t('ledger.note')}</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. 5 bags of rice / invoice #12"
            placeholderTextColor={colors.textSecondary}
            value={description}
            onChangeText={setDescription}
          />

          {isGave ? (
            <>
              <Text style={styles.label}>{t('ledger.dueDate')}</Text>
              <TextInput
                style={styles.input}
                placeholder="YYYY-MM-DD (e.g. 2026-11-20)"
                placeholderTextColor={colors.textSecondary}
                value={dueDate}
                onChangeText={setDueDate}
              />
            </>
          ) : (
            <>
              <Text style={styles.label}>{t('ledger.paymentMethod')}</Text>
              <View style={styles.methodsRow}>
                {(['CASH', 'UPI', 'BANK_TRANSFER'] as const).map((method) => (
                  <TouchableOpacity
                    key={method}
                    onPress={() => setPaymentMethod(method)}
                    style={[styles.methodPill, paymentMethod === method && styles.methodPillActive]}
                  >
                    <Text
                      style={[
                        styles.methodText,
                        paymentMethod === method && styles.methodTextActive,
                      ]}
                    >
                      {method}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Reference / UTR / Cheque # (Optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. UPI-12345678"
                placeholderTextColor={colors.textSecondary}
                value={reference}
                onChangeText={setReference}
              />
            </>
          )}

          <Button
            title={t('common.save')}
            variant={isGave ? 'gave' : 'got'}
            onPress={handleSave}
            loading={saving}
            style={styles.saveBtn}
          />
        </Card>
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
    paddingBottom: spacing.lg,
  },
  backBtn: {
    marginBottom: spacing.xs,
  },
  backText: {
    ...typography.bodySmall,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  headerTitle: {
    ...typography.headingLarge,
    color: '#FFFFFF',
  },
  headerSubtitle: {
    ...typography.bodySmall,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 2,
  },
  scroll: {
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.bgPrimary,
  },
  label: {
    ...typography.bodySmall,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  amountInput: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.textPrimary,
    paddingVertical: spacing.md,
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
  methodsRow: {
    flexDirection: 'row',
    marginBottom: spacing.sm,
  },
  methodPill: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginRight: spacing.sm,
    backgroundColor: colors.bgSecondary,
  },
  methodPillActive: {
    backgroundColor: colors.statusCreditSoft,
    borderColor: colors.statusCredit,
  },
  methodText: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  methodTextActive: {
    color: colors.statusCredit,
  },
  saveBtn: {
    marginTop: spacing.xl,
  },
});
