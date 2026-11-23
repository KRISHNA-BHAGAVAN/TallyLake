import type { OtpPurpose } from '@tally-lake/contracts';
import type { IOtpRepository } from '@tally-lake/database';
import type { IOtpDeliveryProvider } from './otp-provider';

/** OTP validity window. Short on purpose; the expiry is checked against the database clock. */
export const OTP_TTL_SECONDS = 5 * 60;
/** Minimum wait between two sends to the same identifier + purpose. */
export const OTP_RESEND_COOLDOWN_SECONDS = 30;
/** Wrong guesses allowed per code before it is locked. */
export const OTP_MAX_ATTEMPTS = 5;
/** Accept a correct code this many seconds past expiry (slow networks / typing at the last second). */
export const OTP_GRACE_SECONDS = 30;
const OTP_LOOKBACK_SECONDS = 60 * 60;

export function generateOtpCode(): string {
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  return ((array[0]! % 900000) + 100000).toString();
}

/** HMAC-SHA256(secret, purpose:identifier:code) as hex. Bound to purpose so codes can't cross flows. */
export async function hashOtpCode(
  secret: string,
  identifier: string,
  purpose: OtpPurpose,
  code: string
): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${purpose}:${identifier}:${code}`));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export type IssueOtpResult =
  | { ok: true; expiresInSeconds: number; resendInSeconds: number }
  | { ok: false; code: 'OTP_COOLDOWN'; retryAfterSeconds: number }
  | { ok: false; code: 'OTP_SEND_FAILED'; error?: string };

export async function issueOtp(params: {
  repo: IOtpRepository;
  provider: IOtpDeliveryProvider;
  secret: string;
  identifier: string;
  purpose: OtpPurpose;
}): Promise<IssueOtpResult> {
  const { repo, provider, secret, identifier, purpose } = params;
  const recent = await repo.listRecent(
    identifier,
    purpose,
    OTP_GRACE_SECONDS,
    OTP_LOOKBACK_SECONDS
  );
  const newest = recent[0];
  if (newest && newest.ageSeconds < OTP_RESEND_COOLDOWN_SECONDS) {
    return {
      ok: false,
      code: 'OTP_COOLDOWN',
      retryAfterSeconds: Math.max(1, Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - newest.ageSeconds)),
    };
  }

  const code = generateOtpCode();
  const id = crypto.randomUUID();
  await repo.create({
    id,
    identifier,
    purpose,
    codeHash: await hashOtpCode(secret, identifier, purpose, code),
    ttlSeconds: OTP_TTL_SECONDS,
  });

  const sent = await provider.sendOtp(identifier, code, {
    purpose,
    expiresInMinutes: Math.round(OTP_TTL_SECONDS / 60),
  });
  if (!sent.success) {
    // Drop the undelivered code so it neither lingers nor blocks an immediate retry.
    await repo.consume(id);
    return { ok: false, code: 'OTP_SEND_FAILED', error: sent.error };
  }

  return {
    ok: true,
    expiresInSeconds: OTP_TTL_SECONDS,
    resendInSeconds: OTP_RESEND_COOLDOWN_SECONDS,
  };
}

export type VerifyOtpResult =
  | { status: 'VALID'; otpId: string }
  | { status: 'INVALID'; attemptsLeft: number }
  | { status: 'EXPIRED' }
  | { status: 'TOO_MANY_ATTEMPTS' }
  | { status: 'NOT_REQUESTED' };

/**
 * Checks a code against every unconsumed, unexpired code for identifier + purpose.
 * A resend therefore never invalidates an earlier code that is still within its window,
 * and expiry uses the database clock, so a correct, in-time code always verifies.
 */
export async function verifyOtp(params: {
  repo: IOtpRepository;
  secret: string;
  identifier: string;
  purpose: OtpPurpose;
  code: string;
}): Promise<VerifyOtpResult> {
  const { repo, secret, identifier, purpose, code } = params;
  const rows = await repo.listRecent(identifier, purpose, OTP_GRACE_SECONDS, OTP_LOOKBACK_SECONDS);
  if (rows.length === 0) return { status: 'NOT_REQUESTED' };

  const hash = await hashOtpCode(secret, identifier, purpose, code);
  const usable = rows.filter((r) => !r.isExpired && r.attempts < OTP_MAX_ATTEMPTS);

  const match = usable.find((r) => safeEqualHex(r.codeHash, hash));
  if (match) return { status: 'VALID', otpId: match.id };

  if (rows.some((r) => r.isExpired && safeEqualHex(r.codeHash, hash))) {
    return { status: 'EXPIRED' };
  }

  if (usable.length === 0) {
    return rows.some((r) => !r.isExpired) ? { status: 'TOO_MANY_ATTEMPTS' } : { status: 'EXPIRED' };
  }

  await repo.incrementAttempts(usable.map((r) => r.id));
  const attemptsLeft = Math.max(...usable.map((r) => OTP_MAX_ATTEMPTS - (r.attempts + 1)));
  if (attemptsLeft <= 0) return { status: 'TOO_MANY_ATTEMPTS' };
  return { status: 'INVALID', attemptsLeft };
}
