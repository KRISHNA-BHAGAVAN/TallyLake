import React from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { Clock } from 'lucide-react-native';
import type { AuthChannel } from '@tally-lake/contracts';
import { Button } from '../Button';
import { FormMessage } from './FormMessage';
import { TextLink } from './TextLink';
import { AUTH_BRAND } from './AuthScreenLayout';
import type { OtpFlow } from '../../auth/use-otp-flow';
import { formatCountdown, maskIdentifier } from '../../auth/auth-validation';
import { colors, radii, spacing } from '../../theme/tokens';

interface Props {
  channel: AuthChannel;
  flow: OtpFlow;
}

/** Code entry with auto-submit at 6 digits, live expiry timer and resend cooldown. */
export function OtpStep({ channel, flow }: Props) {
  const expired = flow.secondsToExpiry === 0;
  const via = channel === 'EMAIL' ? 'email' : 'WhatsApp';

  return (
    <>
      <Text style={styles.sentTo}>
        We sent a 6-digit code by {via} to{' '}
        <Text style={styles.bold}>{maskIdentifier(channel, flow.identifier)}</Text>
      </Text>
      <TextLink
        label="Change"
        onPress={flow.editIdentifier}
        disabled={flow.loading}
        style={styles.change}
      />

      <FormMessage message={flow.error} />

      <TextInput
        style={[styles.otp, flow.error ? styles.otpError : null]}
        value={flow.otp}
        onChangeText={flow.changeOtp}
        placeholder="000000"
        placeholderTextColor="#D1D5DB"
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={6}
        autoFocus
        editable={!flow.loading}
        accessibilityLabel="6-digit verification code"
      />

      <View style={styles.timerRow}>
        <Clock size={14} color={expired ? colors.statusDebit : colors.textSecondary} />
        <Text style={[styles.timer, expired && styles.timerExpired]}>
          {expired
            ? 'Code expired. Request a new one.'
            : `Code expires in ${formatCountdown(flow.secondsToExpiry)}`}
        </Text>
      </View>

      <Button
        title="Verify"
        onPress={() => flow.verify()}
        loading={flow.loading}
        disabled={flow.otp.length !== 6}
        style={styles.btn}
      />

      <View style={styles.resendRow}>
        {flow.secondsToResend > 0 ? (
          <Text style={styles.resendWait}>Resend code in {flow.secondsToResend}s</Text>
        ) : (
          <TextLink
            label="Resend code"
            prefix="Did not get it?"
            onPress={flow.resend}
            disabled={flow.loading}
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  sentTo: { fontSize: 13, color: '#6B7280', lineHeight: 19 },
  bold: { fontWeight: '700', color: '#111827' },
  change: { alignSelf: 'flex-start', marginBottom: spacing.md },
  otp: {
    backgroundColor: '#F9FAFB',
    borderColor: '#E5E7EB',
    borderWidth: 1,
    borderRadius: radii.md,
    textAlign: 'center',
    fontSize: 26,
    letterSpacing: 12,
    fontWeight: '700',
    paddingVertical: 12,
    color: '#111827',
  },
  otpError: { borderColor: colors.statusDebit },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  timer: { fontSize: 12, color: colors.textSecondary, marginLeft: 6 },
  timerExpired: { color: colors.statusDebit, fontWeight: '600' },
  btn: { backgroundColor: AUTH_BRAND, borderRadius: radii.md },
  resendRow: { alignItems: 'center', marginTop: spacing.md },
  resendWait: { fontSize: 13, color: colors.textSecondary },
});
