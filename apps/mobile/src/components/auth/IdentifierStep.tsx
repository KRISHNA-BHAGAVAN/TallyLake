import React from 'react';
import { StyleSheet } from 'react-native';
import type { AuthChannel } from '@tally-lake/contracts';
import { Button } from '../Button';
import { IdentifierField } from './IdentifierField';
import { FormMessage } from './FormMessage';
import { AUTH_BRAND } from './AuthScreenLayout';
import type { OtpFlow } from '../../auth/use-otp-flow';
import { spacing, radii } from '../../theme/tokens';

interface Props {
  channel: AuthChannel;
  flow: OtpFlow;
  /** Optional action shown inside the error banner (e.g. "Sign in instead"). */
  errorAction?: React.ReactNode;
}

/** Step 1 of signup / forgot-password: collect identifier and send the code. */
export function IdentifierStep({ channel, flow, errorAction }: Props) {
  const fieldError = flow.errorCode === 'INVALID_IDENTIFIER' ? flow.error : null;
  return (
    <>
      <FormMessage message={fieldError ? null : flow.error} action={errorAction} />
      <IdentifierField
        channel={channel}
        value={flow.input}
        onChangeText={flow.setInput}
        error={fieldError}
        autoFocus
        returnKeyType="send"
        onSubmitEditing={flow.sendCode}
        editable={!flow.loading}
      />
      <Button title="Send Code" onPress={flow.sendCode} loading={flow.loading} style={styles.btn} />
    </>
  );
}

const styles = StyleSheet.create({
  btn: { marginTop: spacing.xs, backgroundColor: AUTH_BRAND, borderRadius: radii.md },
});
