import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/auth-context';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { colors, radii, spacing, typography } from '../../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function LoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { login, deviceId } = useAuth();

  const [phone, setPhone] = useState('');
  const [invitationCode, setInvitationCode] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'PHONE' | 'OTP'>('PHONE');
  const [loading, setLoading] = useState(false);

  const apiUrl = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8787';

  const handleRequestOtp = async () => {
    if (phone.length < 10) {
      Alert.alert(t('common.error'), 'Please enter a valid 10-digit mobile number.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${apiUrl}/api/auth/request-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          invitationCode: invitationCode.trim() || undefined,
        }),
      });

      const data = (await res.json()) as any;
      if (!res.ok) {
        Alert.alert(t('common.error'), data.error || 'Failed to send OTP.');
        return;
      }

      setStep('OTP');
      Alert.alert(t('common.success'), t('auth.otpSentMessage'));
    } catch (err: unknown) {
      Alert.alert(
        t('common.error'),
        'Unable to connect to server. Check your connection or API URL.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otp.length !== 6) {
      Alert.alert(t('common.error'), 'Please enter the 6-digit verification code.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${apiUrl}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          otp,
          deviceId,
          deviceName: `${Platform.OS} Phone`,
        }),
      });

      const data = (await res.json()) as any;
      if (!res.ok) {
        Alert.alert(t('common.error'), data.error || 'Verification failed.');
        return;
      }

      await login(data.token, data.user, data.business);
      router.replace('/(tabs)');
    } catch (err: unknown) {
      Alert.alert(t('common.error'), 'Verification request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: Math.max(insets.top, spacing.xl),
            paddingBottom: Math.max(insets.bottom, spacing.xl),
          },
        ]}
      >
        <View style={styles.header}>
          <Text style={styles.brandTitle}>{t('common.appName')}</Text>
          <Text style={styles.subtitle}>{t('auth.subtitle')}</Text>
        </View>

        <Card style={styles.card}>
          {step === 'PHONE' ? (
            <>
              <Text style={styles.label}>{t('auth.phoneLabel')}</Text>
              <TextInput
                style={styles.input}
                placeholder={t('auth.phonePlaceholder')}
                placeholderTextColor={colors.textSecondary}
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
                maxLength={15}
              />

              <Text style={styles.label}>{t('auth.inviteCodeLabel')}</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. A1B2C3D4"
                placeholderTextColor={colors.textSecondary}
                autoCapitalize="characters"
                value={invitationCode}
                onChangeText={setInvitationCode}
              />

              <Button
                title={t('auth.sendOtp')}
                onPress={handleRequestOtp}
                loading={loading}
                style={styles.btn}
              />
            </>
          ) : (
            <>
              <Text style={styles.label}>{t('auth.enterOtp')}</Text>
              <TextInput
                style={[styles.input, styles.otpInput]}
                placeholder="••••••"
                placeholderTextColor={colors.textSecondary}
                keyboardType="number-pad"
                value={otp}
                onChangeText={setOtp}
                maxLength={6}
                autoFocus
              />

              <Button
                title={t('auth.verifyAndLogin')}
                onPress={handleVerifyOtp}
                loading={loading}
                style={styles.btn}
              />

              <Button
                title={t('common.back')}
                variant="outline"
                onPress={() => setStep('PHONE')}
                style={styles.backBtn}
              />
            </>
          )}
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgSecondary,
  },
  scroll: {
    padding: spacing.xl,
    justifyContent: 'center',
    flexGrow: 1,
  },
  header: {
    alignItems: 'center',
    marginBottom: spacing.xxl,
  },
  brandTitle: {
    ...typography.headingLarge,
    fontSize: 32,
    color: colors.brandPrimary,
    fontWeight: '800',
  },
  subtitle: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  card: {
    backgroundColor: colors.bgPrimary,
  },
  label: {
    ...typography.bodySmall,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  input: {
    backgroundColor: colors.bgSecondary,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    color: colors.textPrimary,
    fontSize: 16,
    marginBottom: spacing.lg,
  },
  otpInput: {
    textAlign: 'center',
    fontSize: 24,
    letterSpacing: 8,
    fontWeight: '700',
  },
  btn: {
    marginTop: spacing.sm,
  },
  backBtn: {
    marginTop: spacing.md,
  },
});
