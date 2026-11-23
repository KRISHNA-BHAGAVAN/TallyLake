import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Trash2 } from 'lucide-react-native';
import { normalizeIfsc } from '@tally-lake/contracts';
import { useBookProfile } from '../../../business/use-book-profile';
import { validateBankForm, type BankForm } from '../../../business/book-profile-display';
import { ProfileHeader } from '../../../components/book-profile/ProfileHeader';
import { SaveBar } from '../../../components/book-profile/SaveBar';
import { Input } from '../../../components/Input';
import { Button } from '../../../components/Button';
import { colors, spacing } from '../../../theme/tokens';

const EMPTY: BankForm = {
  bankAccountHolder: '',
  bankAccountNumber: '',
  confirmAccountNumber: '',
  bankIfsc: '',
  bankName: '',
};

export default function BookBankScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile, save } = useBookProfile();
  const [form, setForm] = useState<BankForm>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof BankForm, string>>>({});
  const [saving, setSaving] = useState(false);
  const hasAccount = !!profile?.bankAccountNumber;

  useEffect(() => {
    if (!profile) return;
    setForm({
      bankAccountHolder: profile.bankAccountHolder ?? profile.ownerName ?? '',
      bankAccountNumber: profile.bankAccountNumber ?? '',
      confirmAccountNumber: profile.bankAccountNumber ?? '',
      bankIfsc: profile.bankIfsc ?? '',
      bankName: profile.bankName ?? '',
    });
  }, [profile?.id]);

  const set = (key: keyof BankForm) => (value: string) => {
    let v = value;
    if (key === 'bankAccountNumber' || key === 'confirmAccountNumber') v = value.replace(/\D/g, '');
    if (key === 'bankIfsc') v = normalizeIfsc(value);
    setForm((f) => ({ ...f, [key]: v }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const handleSave = async () => {
    const next = validateBankForm(form);
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setSaving(true);
    try {
      await save({
        bankAccountHolder: form.bankAccountHolder.trim(),
        bankAccountNumber: form.bankAccountNumber,
        bankIfsc: form.bankIfsc,
        bankName: form.bankName.trim() || null,
      });
      router.back();
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = () =>
    Alert.alert('Remove bank account?', 'It will no longer appear on your invoices.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await save({
            bankAccountHolder: null,
            bankAccountNumber: null,
            bankIfsc: null,
            bankName: null,
          });
          router.back();
        },
      },
    ]);

  return (
    <View style={styles.container}>
      <ProfileHeader title="Bank Account" topInset={insets.top} onBack={() => router.back()} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Input
            label="Account Holder Name"
            required
            value={form.bankAccountHolder}
            onChangeText={set('bankAccountHolder')}
            error={errors.bankAccountHolder}
            maxLength={100}
            autoCapitalize="words"
          />
          <Input
            label="Account Number"
            required
            value={form.bankAccountNumber}
            onChangeText={set('bankAccountNumber')}
            error={errors.bankAccountNumber}
            keyboardType="number-pad"
            maxLength={18}
            secureTextEntry={false}
          />
          <Input
            label="Re-enter Account Number"
            required
            value={form.confirmAccountNumber}
            onChangeText={set('confirmAccountNumber')}
            error={errors.confirmAccountNumber}
            keyboardType="number-pad"
            maxLength={18}
          />
          <Input
            label="IFSC Code"
            required
            value={form.bankIfsc}
            onChangeText={set('bankIfsc')}
            error={errors.bankIfsc}
            placeholder="e.g. SBIN0001234"
            autoCapitalize="characters"
            maxLength={11}
            hint="11 characters, printed on your cheque book"
          />
          <Input
            label="Bank Name"
            value={form.bankName}
            onChangeText={set('bankName')}
            placeholder="e.g. State Bank of India"
            maxLength={100}
            autoCapitalize="words"
          />
          {hasAccount ? (
            <Button
              title="Remove Bank Account"
              variant="outline"
              icon={<Trash2 size={16} color={colors.statusDebit} />}
              textStyle={{ color: colors.statusDebit }}
              onPress={handleRemove}
              style={styles.remove}
            />
          ) : null}
        </ScrollView>
        <SaveBar onPress={handleSave} loading={saving} bottomInset={insets.bottom} />
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgPrimary },
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.sm },
  remove: { marginTop: spacing.lg, borderColor: colors.statusDebit },
});
