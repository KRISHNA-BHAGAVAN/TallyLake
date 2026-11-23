import React, { useRef, useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { User, Mail, Phone, Store } from 'lucide-react-native';
import type { AuthChannel } from '@tally-lake/contracts';
import { Button } from '../Button';
import { AuthField } from './AuthField';
import { PasswordFields } from './PasswordFields';
import { FormMessage } from './FormMessage';
import { AUTH_BRAND } from './AuthScreenLayout';
import {
  validateName,
  validatePhone,
  validateOptionalEmail,
  validatePassword,
  validatePasswordConfirm,
} from '../../auth/auth-validation';
import { radii, spacing } from '../../theme/tokens';

export interface SignupDetails {
  name: string;
  phone?: string;
  email?: string;
  password: string;
  businessName?: string;
}

interface Props {
  channel: AuthChannel;
  loading: boolean;
  error: string | null;
  onSubmit: (details: SignupDetails) => void;
}

type Errors = Partial<Record<'name' | 'contact' | 'password' | 'confirm', string | null>>;

/**
 * Final signup step. The verified identifier is already known, so this asks for the
 * other contact: mobile number (required) in EMAIL mode, email (optional) in WHATSAPP mode.
 */
export function SignupDetailsForm({ channel, loading, error, onSubmit }: Props) {
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const contactRef = useRef<TextInput>(null);
  const businessRef = useRef<TextInput>(null);
  const askPhone = channel === 'EMAIL';

  const clear = (key: keyof Errors) => setErrors((e) => (e[key] ? { ...e, [key]: null } : e));

  const submit = () => {
    const next: Errors = {
      name: validateName(name),
      contact: askPhone ? validatePhone(contact) : validateOptionalEmail(contact),
      password: validatePassword(password),
      confirm: validatePasswordConfirm(password, confirm),
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    onSubmit({
      name: name.trim(),
      phone: askPhone ? contact.trim() : undefined,
      email: !askPhone && contact.trim() ? contact.trim() : undefined,
      password,
      businessName: businessName.trim() || undefined,
    });
  };

  return (
    <>
      <FormMessage message={error} />
      <AuthField
        label="Full Name"
        icon={User}
        value={name}
        onChangeText={(v) => {
          setName(v);
          clear('name');
        }}
        placeholder="e.g. Ramesh Kumar"
        autoCapitalize="words"
        textContentType="name"
        autoComplete="name"
        autoFocus
        returnKeyType="next"
        onSubmitEditing={() => contactRef.current?.focus()}
        maxLength={100}
        error={errors.name}
      />
      <AuthField
        ref={contactRef}
        label={askPhone ? 'Mobile Number' : 'Email Address'}
        optional={!askPhone}
        icon={askPhone ? Phone : Mail}
        prefix={askPhone ? '+91' : undefined}
        value={contact}
        onChangeText={(v) => {
          setContact(v);
          clear('contact');
        }}
        placeholder={askPhone ? '98765 43210' : 'you@example.com'}
        keyboardType={askPhone ? 'phone-pad' : 'email-address'}
        autoCapitalize="none"
        autoComplete={askPhone ? 'tel' : 'email'}
        maxLength={askPhone ? 14 : 254}
        returnKeyType="next"
        error={errors.contact}
      />
      <PasswordFields
        password={password}
        confirm={confirm}
        onChangePassword={(v) => {
          setPassword(v);
          clear('password');
        }}
        onChangeConfirm={(v) => {
          setConfirm(v);
          clear('confirm');
        }}
        passwordError={errors.password}
        confirmError={errors.confirm}
        onSubmit={() => businessRef.current?.focus()}
      />
      <AuthField
        ref={businessRef}
        label="Business Name"
        optional
        icon={Store}
        value={businessName}
        onChangeText={setBusinessName}
        placeholder="e.g. Sri Krishna Foods"
        autoCapitalize="words"
        maxLength={80}
        returnKeyType="done"
        onSubmitEditing={submit}
        hint="You can add more business books later"
      />
      <Button title="Create Account" onPress={submit} loading={loading} style={styles.btn} />
    </>
  );
}

const styles = StyleSheet.create({
  btn: { marginTop: spacing.xs, backgroundColor: AUTH_BRAND, borderRadius: radii.md },
});
