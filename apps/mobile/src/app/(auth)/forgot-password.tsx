import React, { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthApiError, authApi, errorMessage } from '../../auth/auth-api';
import { useAuthChannel } from '../../auth/use-auth-config';
import { useOtpFlow } from '../../auth/use-otp-flow';
import { AuthScreenLayout } from '../../components/auth/AuthScreenLayout';
import { StepProgress } from '../../components/auth/StepProgress';
import { IdentifierStep } from '../../components/auth/IdentifierStep';
import { OtpStep } from '../../components/auth/OtpStep';
import { NewPasswordForm } from '../../components/auth/NewPasswordForm';
import { TextLink } from '../../components/auth/TextLink';
import { spacing } from '../../theme/tokens';

const STEPS = ['Account', 'Verify', 'New password'];

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const safePadding = {
    paddingTop: Math.max(insets.top, spacing.xl),
    paddingBottom: Math.max(insets.bottom, spacing.xl),
  };
  const params = useLocalSearchParams<{ identifier?: string }>();
  const { channel } = useAuthChannel();
  const flow = useOtpFlow(channel, 'RESET_PASSWORD', params.identifier ?? '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const goLogin = (extra: Record<string, string> = {}) =>
    router.replace({ pathname: '/(auth)/login', params: extra });

  const handleBack = () => {
    if (flow.step === 'OTP') return flow.editIdentifier();
    if (flow.step === 'VERIFIED') return flow.restart();
    if (router.canGoBack()) router.back();
    else goLogin();
  };

  const handleSave = async (password: string) => {
    if (!flow.verificationToken) return flow.restart('Please verify again.');
    setSaving(true);
    setSaveError(null);
    try {
      const res = await authApi.resetPassword(flow.verificationToken, password);
      goLogin({ identifier: res.identifier, reset: '1' });
    } catch (err) {
      const code = err instanceof AuthApiError ? err.code : undefined;
      if (code === 'VERIFICATION_INVALID' || code === 'VERIFICATION_USED') {
        flow.restart(errorMessage(err));
      } else {
        setSaveError(errorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  };

  const stepIndex = flow.step === 'IDENTIFIER' ? 1 : flow.step === 'OTP' ? 2 : 3;
  const contactLabel = channel === 'EMAIL' ? 'email address' : 'mobile number';
  const subtitle =
    flow.step === 'IDENTIFIER'
      ? `Enter the ${contactLabel} linked to your account. We will send you a code.`
      : flow.step === 'OTP'
        ? 'Enter the code to confirm it is you.'
        : 'Choose a new password for your account.';

  return (
    <AuthScreenLayout
      safePadding={safePadding}
      title="Reset password"
      subtitle={subtitle}
      onBack={handleBack}
      footer={<TextLink prefix="Remembered it?" label="Sign in" onPress={() => goLogin()} />}
    >
      <StepProgress current={stepIndex} labels={STEPS} />
      {flow.step === 'IDENTIFIER' ? (
        <IdentifierStep
          channel={channel}
          flow={flow}
          errorAction={
            flow.errorCode === 'ACCOUNT_NOT_FOUND' ? (
              <TextLink
                label="Create an account"
                onPress={() =>
                  router.replace({
                    pathname: '/(auth)/signup',
                    params: { identifier: flow.input.trim() },
                  })
                }
              />
            ) : null
          }
        />
      ) : flow.step === 'OTP' ? (
        <OtpStep channel={channel} flow={flow} />
      ) : (
        <NewPasswordForm loading={saving} error={saveError} onSubmit={handleSave} />
      )}
    </AuthScreenLayout>
  );
}
