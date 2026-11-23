import React, { forwardRef } from 'react';
import { TextInput, TextInputProps } from 'react-native';
import { Mail, Phone } from 'lucide-react-native';
import type { AuthChannel } from '@tally-lake/contracts';
import { AuthField } from './AuthField';

interface Props extends Pick<
  TextInputProps,
  'onSubmitEditing' | 'returnKeyType' | 'autoFocus' | 'editable'
> {
  channel: AuthChannel;
  value: string;
  onChangeText: (v: string) => void;
  error?: string | null;
  label?: string;
}

/** Email or Indian mobile number input, chosen by the server's AUTH_OTP_CHANNEL. */
export const IdentifierField = forwardRef<TextInput, Props>(function IdentifierField(
  { channel, value, onChangeText, error, label, ...rest },
  ref
) {
  if (channel === 'WHATSAPP') {
    return (
      <AuthField
        ref={ref}
        label={label ?? 'Mobile Number'}
        icon={Phone}
        prefix="+91"
        placeholder="98765 43210"
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        maxLength={14}
        value={value}
        onChangeText={onChangeText}
        error={error}
        {...rest}
      />
    );
  }
  return (
    <AuthField
      ref={ref}
      label={label ?? 'Email Address'}
      icon={Mail}
      placeholder="you@example.com"
      keyboardType="email-address"
      textContentType="emailAddress"
      autoComplete="email"
      autoCapitalize="none"
      autoCorrect={false}
      maxLength={254}
      value={value}
      onChangeText={onChangeText}
      error={error}
      {...rest}
    />
  );
});
