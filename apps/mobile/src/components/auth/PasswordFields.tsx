import React, { useRef } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { Lock } from 'lucide-react-native';
import { AuthField } from './AuthField';
import { passwordStrength } from '../../auth/auth-validation';
import { colors, spacing } from '../../theme/tokens';

interface Props {
  password: string;
  confirm: string;
  onChangePassword: (v: string) => void;
  onChangeConfirm: (v: string) => void;
  passwordError?: string | null;
  confirmError?: string | null;
  onSubmit?: () => void;
  label?: string;
}

const STRENGTH = [
  { label: '', color: '#E5E7EB' },
  { label: 'Weak', color: colors.statusDebit },
  { label: 'Good', color: colors.statusWarning },
  { label: 'Strong', color: colors.statusCredit },
];

/** New password + confirmation with a live strength meter. */
export function PasswordFields({
  password,
  confirm,
  onChangePassword,
  onChangeConfirm,
  passwordError,
  confirmError,
  onSubmit,
  label = 'Password',
}: Props) {
  const confirmRef = useRef<TextInput>(null);
  const score = passwordStrength(password);

  return (
    <>
      <AuthField
        label={label}
        icon={Lock}
        password
        value={password}
        onChangeText={onChangePassword}
        placeholder="At least 8 characters"
        textContentType="newPassword"
        autoComplete="password-new"
        returnKeyType="next"
        onSubmitEditing={() => confirmRef.current?.focus()}
        error={passwordError}
        hint={passwordError ? null : 'Use 8 or more characters with letters and numbers'}
      />
      {password ? (
        <View style={styles.meterRow}>
          {[1, 2, 3].map((i) => (
            <View
              key={i}
              style={[
                styles.meter,
                { backgroundColor: i <= score ? STRENGTH[score]!.color : '#E5E7EB' },
              ]}
            />
          ))}
          <Text style={[styles.meterLabel, { color: STRENGTH[score]!.color }]}>
            {STRENGTH[score]!.label}
          </Text>
        </View>
      ) : null}
      <AuthField
        ref={confirmRef}
        label="Confirm Password"
        icon={Lock}
        password
        value={confirm}
        onChangeText={onChangeConfirm}
        placeholder="Re-enter password"
        textContentType="newPassword"
        autoComplete="password-new"
        returnKeyType="done"
        onSubmitEditing={onSubmit}
        error={confirmError}
      />
    </>
  );
}

const styles = StyleSheet.create({
  meterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: -spacing.xs,
    marginBottom: spacing.md,
  },
  meter: { flex: 1, height: 4, borderRadius: 2, marginRight: 4 },
  meterLabel: { fontSize: 12, fontWeight: '600', marginLeft: 4, minWidth: 44 },
});
