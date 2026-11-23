import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button } from '../Button';
import { PasswordFields } from './PasswordFields';
import { FormMessage } from './FormMessage';
import { AUTH_BRAND } from './AuthScreenLayout';
import { validatePassword, validatePasswordConfirm } from '../../auth/auth-validation';
import { radii, spacing } from '../../theme/tokens';

interface Props {
  loading: boolean;
  error: string | null;
  onSubmit: (password: string) => void;
}

/** Final forgot-password step: choose and confirm the new password. */
export function NewPasswordForm({ loading, error, onSubmit }: Props) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const submit = () => {
    const pErr = validatePassword(password);
    const cErr = validatePasswordConfirm(password, confirm);
    setPasswordError(pErr);
    setConfirmError(cErr);
    if (!pErr && !cErr) onSubmit(password);
  };

  return (
    <>
      <FormMessage message={error} />
      <PasswordFields
        label="New Password"
        password={password}
        confirm={confirm}
        onChangePassword={(v) => {
          setPassword(v);
          setPasswordError(null);
        }}
        onChangeConfirm={(v) => {
          setConfirm(v);
          setConfirmError(null);
        }}
        passwordError={passwordError}
        confirmError={confirmError}
        onSubmit={submit}
      />
      <Button title="Update Password" onPress={submit} loading={loading} style={styles.btn} />
    </>
  );
}

const styles = StyleSheet.create({
  btn: { marginTop: spacing.xs, backgroundColor: AUTH_BRAND, borderRadius: radii.md },
});
