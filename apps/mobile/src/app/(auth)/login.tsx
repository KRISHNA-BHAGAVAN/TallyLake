import React, { useRef, useState } from 'react';
import { View, Platform, StyleSheet, TextInput } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Lock } from 'lucide-react-native';
import { useAuth } from '../../auth/auth-context';
import { AuthApiError, authApi, errorMessage } from '../../auth/auth-api';
import { useAuthChannel } from '../../auth/use-auth-config';
import { deviceLabel, validateIdentifier } from '../../auth/auth-validation';
import { generateUUID } from '../../utils/uuid';
import { Button } from '../../components/Button';
import { AuthScreenLayout, AUTH_BRAND } from '../../components/auth/AuthScreenLayout';
import { AuthField } from '../../components/auth/AuthField';
import { IdentifierField } from '../../components/auth/IdentifierField';
import { FormMessage } from '../../components/auth/FormMessage';
import { TextLink } from '../../components/auth/TextLink';
import { fontFamilies, radii, spacing } from '../../theme/tokens';
import type { AuthErrorCode } from '@tally-lake/contracts';

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const safePadding = {
    paddingTop: Math.max(insets.top, spacing.xl),
    paddingBottom: Math.max(insets.bottom, spacing.xl),
  };
  const params = useLocalSearchParams<{ identifier?: string; reset?: string }>();
  const { login, deviceId } = useAuth();
  const { channel } = useAuthChannel();

  const [identifier, setIdentifier] = useState(params.identifier ?? '');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<AuthErrorCode | null>(null);
  const [notice, setNotice] = useState<string | null>(
    params.reset === '1' ? 'Password updated. Sign in with your new password.' : null
  );
  const passwordRef = useRef<TextInput>(null);

  const setFailure = (message: string | null, code: AuthErrorCode | null = null) => {
    setError(message);
    setErrorCode(code);
    if (message) setNotice(null);
  };

  const goForgot = () =>
    router.push({ pathname: '/(auth)/forgot-password', params: { identifier: identifier.trim() } });
  const goSignup = () =>
    router.push({ pathname: '/(auth)/signup', params: { identifier: identifier.trim() } });

  const handleLogin = async () => {
    const checked = validateIdentifier(channel, identifier);
    if (checked.error !== null) return setFailure(checked.error, 'INVALID_IDENTIFIER');
    if (!password) return setFailure('Enter your password', 'INVALID_CREDENTIALS');

    setLoading(true);
    setFailure(null);
    try {
      const session = await authApi.login(
        checked.value,
        password,
        deviceId || generateUUID(),
        deviceLabel(Platform.OS)
      );
      await login(session.token, session.user, session.business, session.businesses);
      router.replace('/(tabs)');
    } catch (err) {
      setFailure(errorMessage(err), err instanceof AuthApiError ? (err.code ?? null) : null);
      if (err instanceof AuthApiError && err.code === 'INVALID_CREDENTIALS') setPassword('');
    } finally {
      setLoading(false);
    }
  };

  const errorAction =
    errorCode === 'ACCOUNT_NOT_FOUND' ? (
      <TextLink label="Create an account" onPress={goSignup} />
    ) : errorCode === 'PASSWORD_NOT_SET' || errorCode === 'ACCOUNT_LOCKED' ? (
      <TextLink label="Reset password" onPress={goForgot} />
    ) : null;

  return (
    <AuthScreenLayout
      safePadding={safePadding}
      title="Welcome back"
      subtitle={`Sign in with your ${channel === 'EMAIL' ? 'email address' : 'mobile number'} and password.`}
      footer={<TextLink prefix="New to Tally Lake?" label="Create account" onPress={goSignup} />}
    >
      <FormMessage message={notice} tone="success" />
      <FormMessage
        message={errorCode === 'INVALID_IDENTIFIER' ? null : error}
        action={errorAction}
      />
      <IdentifierField
        channel={channel}
        value={identifier}
        onChangeText={(v) => {
          setIdentifier(v);
          if (error) setFailure(null);
        }}
        error={errorCode === 'INVALID_IDENTIFIER' ? error : null}
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        autoFocus={!params.identifier}
      />
      <AuthField
        ref={passwordRef}
        label="Password"
        icon={Lock}
        password
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          if (error && errorCode !== 'INVALID_IDENTIFIER') setFailure(null);
        }}
        placeholder="Enter your password"
        textContentType="password"
        autoComplete="password"
        returnKeyType="go"
        onSubmitEditing={handleLogin}
        autoFocus={!!params.identifier}
      />
      <View style={styles.forgotRow}>
        <TextLink label="Forgot password?" onPress={goForgot} disabled={loading} />
      </View>
      <Button
        title="Sign In"
        onPress={handleLogin}
        loading={loading}
        style={styles.btn}
        textStyle={styles.btnText}
      />
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  forgotRow: { alignItems: 'flex-end', marginTop: -spacing.xs, marginBottom: spacing.md },
  btn: { backgroundColor: AUTH_BRAND, borderRadius: radii.md },
  btnText: { fontFamily: fontFamilies.bold },
});
