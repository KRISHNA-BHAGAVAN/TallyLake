import type { AuthChannel, AuthErrorCode, OtpPurpose } from '@tally-lake/contracts';

export const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://tally-lake-api.krishkarri35.workers.dev';

export class AuthApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: AuthErrorCode,
    readonly retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'AuthApiError';
  }
}

export interface AuthConfig {
  channel: AuthChannel;
  otpTtlSeconds: number;
  otpResendSeconds: number;
}

export interface OtpRequestResult {
  identifier: string;
  expiresInSeconds: number;
  resendInSeconds: number;
}

export interface SessionResult {
  token: string;
  user: Record<string, unknown>;
  business: Record<string, unknown>;
  businesses: Record<string, unknown>[];
}

export interface SignupPayload {
  verificationToken: string;
  name: string;
  phone?: string;
  email?: string;
  password: string;
  businessName?: string;
  deviceId: string;
  deviceName: string;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const NETWORK_ERROR = 'Unable to reach the server. Check your internet connection and try again.';

/** Thin typed client for /api/auth. `fetchImpl` and `baseUrl` are injectable for tests. */
export function createAuthApi(baseUrl: string = DEFAULT_API_URL, fetchImpl: FetchLike = fetch) {
  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetchImpl(`${baseUrl}/api/auth${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
      });
    } catch {
      throw new AuthApiError(NETWORK_ERROR, 0);
    }

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new AuthApiError(
        typeof data.error === 'string' ? data.error : `Something went wrong (${res.status})`,
        res.status,
        data.code as AuthErrorCode | undefined,
        typeof data.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined
      );
    }
    return data as T;
  }

  const post = <T>(path: string, body: unknown) =>
    call<T>(path, { method: 'POST', body: JSON.stringify(body) });

  return {
    getConfig: () => call<AuthConfig>('/config'),
    requestOtp: (identifier: string, purpose: OtpPurpose) =>
      post<OtpRequestResult>('/otp/request', { identifier, purpose }),
    verifyOtp: (identifier: string, purpose: OtpPurpose, otp: string) =>
      post<{ verificationToken: string; expiresInSeconds: number }>('/otp/verify', {
        identifier,
        purpose,
        otp,
      }),
    signup: (payload: SignupPayload) => post<SessionResult>('/signup', payload),
    login: (identifier: string, password: string, deviceId: string, deviceName: string) =>
      post<SessionResult>('/login', { identifier, password, deviceId, deviceName }),
    resetPassword: (verificationToken: string, password: string) =>
      post<{ success: boolean; identifier: string }>('/password/reset', {
        verificationToken,
        password,
      }),
  };
}

export type AuthApi = ReturnType<typeof createAuthApi>;
export const authApi = createAuthApi();

export function errorMessage(err: unknown): string {
  if (err instanceof AuthApiError) return err.message;
  return err instanceof Error ? err.message : 'Something went wrong. Please try again.';
}
