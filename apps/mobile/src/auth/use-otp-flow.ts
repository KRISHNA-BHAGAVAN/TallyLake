import { useCallback, useEffect, useRef, useState } from 'react';
import type { AuthChannel, AuthErrorCode, OtpPurpose } from '@tally-lake/contracts';
import { AuthApiError, authApi, errorMessage, type AuthApi } from './auth-api';
import { validateIdentifier } from './auth-validation';

export type OtpStep = 'IDENTIFIER' | 'OTP' | 'VERIFIED';

/**
 * Shared state machine for "enter identifier -> enter code -> verified" used by
 * signup and forgot-password. Timers are driven by server-provided durations.
 */
export function useOtpFlow(
  channel: AuthChannel,
  purpose: OtpPurpose,
  initialInput = '',
  api: AuthApi = authApi
) {
  const [step, setStep] = useState<OtpStep>('IDENTIFIER');
  const [input, setInput] = useState(initialInput);
  const [identifier, setIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<AuthErrorCode | null>(null);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState(0);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const verifying = useRef(false);

  useEffect(() => {
    if (step !== 'OTP') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [step]);

  const showError = (err: unknown) => {
    setError(errorMessage(err));
    setErrorCode(err instanceof AuthApiError ? (err.code ?? null) : null);
  };
  const clearError = () => {
    setError(null);
    setErrorCode(null);
  };

  const send = useCallback(
    async (target: string) => {
      setLoading(true);
      clearError();
      try {
        const res = await api.requestOtp(target, purpose);
        const t = Date.now();
        setIdentifier(res.identifier);
        setExpiresAt(t + res.expiresInSeconds * 1000);
        setResendAt(t + res.resendInSeconds * 1000);
        setNow(t);
        setOtp('');
        setStep('OTP');
      } catch (err) {
        // A code was sent moments ago to this same identifier: just continue to the code screen.
        if (
          err instanceof AuthApiError &&
          err.code === 'OTP_COOLDOWN' &&
          target === identifier &&
          expiresAt > Date.now()
        ) {
          setResendAt(Date.now() + (err.retryAfterSeconds ?? 30) * 1000);
          setStep('OTP');
        } else {
          showError(err);
        }
      } finally {
        setLoading(false);
      }
    },
    [api, purpose, identifier, expiresAt]
  );

  const sendCode = useCallback(async () => {
    const result = validateIdentifier(channel, input);
    if (result.error !== null) {
      setError(result.error);
      setErrorCode('INVALID_IDENTIFIER');
      return;
    }
    await send(result.value);
  }, [channel, input, send]);

  const resend = useCallback(() => send(identifier), [send, identifier]);

  const verify = useCallback(
    async (code: string = otp) => {
      const digits = code.replace(/\D/g, '');
      if (digits.length !== 6) {
        setError('Enter the 6-digit code');
        return;
      }
      if (verifying.current) return;
      verifying.current = true;
      setLoading(true);
      clearError();
      try {
        const res = await api.verifyOtp(identifier, purpose, digits);
        setVerificationToken(res.verificationToken);
        setStep('VERIFIED');
      } catch (err) {
        showError(err);
        setOtp('');
      } finally {
        verifying.current = false;
        setLoading(false);
      }
    },
    [api, identifier, purpose, otp]
  );

  const changeOtp = useCallback(
    (value: string) => {
      const digits = value.replace(/\D/g, '').slice(0, 6);
      setOtp(digits);
      if (error) clearError();
      if (digits.length === 6) void verify(digits);
    },
    [verify, error]
  );

  const editIdentifier = useCallback(() => {
    clearError();
    setOtp('');
    setStep('IDENTIFIER');
  }, []);

  /** Back to the start (e.g. verification expired before the final step). */
  const restart = useCallback((message?: string) => {
    setVerificationToken(null);
    setOtp('');
    setStep('IDENTIFIER');
    setError(message ?? null);
    setErrorCode(null);
  }, []);

  return {
    step,
    input,
    setInput: (v: string) => {
      setInput(v);
      if (error) clearError();
    },
    identifier,
    otp,
    changeOtp,
    loading,
    error,
    errorCode,
    setError,
    verificationToken,
    secondsToExpiry: Math.max(0, Math.ceil((expiresAt - now) / 1000)),
    secondsToResend: Math.max(0, Math.ceil((resendAt - now) / 1000)),
    sendCode,
    resend,
    verify,
    editIdentifier,
    restart,
  };
}

export type OtpFlow = ReturnType<typeof useOtpFlow>;
