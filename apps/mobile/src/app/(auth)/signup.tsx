import React, { useState } from 'react';
import { Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../auth/auth-context';
import { AuthApiError, authApi, errorMessage } from '../../auth/auth-api';
import { useAuthChannel } from '../../auth/use-auth-config';
import { useOtpFlow } from '../../auth/use-otp-flow';
import { deviceLabel } from '../../auth/auth-validation';
import { generateUUID } from '../../utils/uuid';
import { AuthScreenLayout } from '../../components/auth/AuthScreenLayout';
import { StepProgress } from '../../components/auth/StepProgress';
import { IdentifierStep } from '../../components/auth/IdentifierStep';
import { OtpStep } from '../../components/auth/OtpStep';
import { SignupDetailsForm, type SignupDetails } from '../../components/auth/SignupDetailsForm';
import { TextLink } from '../../components/auth/TextLink';
import { spacing } from '../../theme/tokens';

const STEPS = ['Contact', 'Verify', 'Your details'];

export default function SignupScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const safePadding = {
    paddingTop: Math.max(insets.top, spacing.xl),
    paddingBottom: Math.max(insets.bottom, spacing.xl),
  };
  const params = useLocalSearchParams<{ identifier?: string }>();
  const { login, deviceId } = useAuth();
  const { channel } = useAuthChannel();
  const flow = useOtpFlow(channel, 'SIGNUP', params.identifier ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const goLogin = (identifier?: string) =>
    router.replace({ pathname: '/(auth)/login', params: identifier ? { identifier } : {} });

  const handleBack = () => {
    if (flow.step === 'OTP') return flow.editIdentifier();
    if (flow.step === 'VERIFIED') return flow.restart();
    if (router.canGoBack()) router.back();
    else goLogin();
  };

  const handleCreate = async (details: SignupDetails) => {
    if (!flow.verificationToken) return flow.restart('Please verify again.');
    setSubmitting(true);
    setSubmitError(null);
    try {
      const session = await authApi.signup({
        ...details,
        verificationToken: flow.verificationToken,
        deviceId: deviceId || generateUUID(),
        deviceName: deviceLabel(Platform.OS),
      });
      await login(session.token, session.user, session.business, session.businesses);
      router.replace('/(tabs)');
    } catch (err) {
      const code = err instanceof AuthApiError ? err.code : undefined;
      if (code === 'VERIFICATION_INVALID' || code === 'VERIFICATION_USED') {
        flow.restart(errorMessage(err));
      } else {
        setSubmitError(errorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const stepIndex = flow.step === 'IDENTIFIER' ? 1 : flow.step === 'OTP' ? 2 : 3;
  const contactLabel = channel === 'EMAIL' ? 'email address' : 'mobile number';
  const subtitle =
    flow.step === 'IDENTIFIER'
      ? `Enter your ${contactLabel}. We will send a code to verify it.`
      : flow.step === 'OTP'
        ? 'Enter the code to verify it is you.'
        : 'Almost done. Tell us a little about you.';

  return (
    <AuthScreenLayout
      safePadding={safePadding}
      title={flow.step === 'VERIFIED' ? 'Set up your account' : 'Create account'}
      subtitle={subtitle}
      onBack={handleBack}
      footer={
        <TextLink prefix="Already have an account?" label="Sign in" onPress={() => goLogin()} />
      }
    >
      <StepProgress current={stepIndex} labels={STEPS} />
      {flow.step === 'IDENTIFIER' ? (
        <IdentifierStep
          channel={channel}
          flow={flow}
          errorAction={
            flow.errorCode === 'ACCOUNT_EXISTS' ? (
              <TextLink label="Sign in instead" onPress={() => goLogin(flow.input.trim())} />
            ) : null
          }
        />
      ) : flow.step === 'OTP' ? (
        <OtpStep channel={channel} flow={flow} />
      ) : (
        <SignupDetailsForm
          channel={channel}
          loading={submitting}
          error={submitError}
          onSubmit={handleCreate}
        />
      )}
    </AuthScreenLayout>
  );
}
