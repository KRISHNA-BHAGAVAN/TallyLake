import { SignJWT, jwtVerify } from 'jose';
import type { OtpPurpose } from '@tally-lake/contracts';

/** How long the user has to finish signup / set a new password after verifying the OTP. */
export const VERIFICATION_TOKEN_TTL_SECONDS = 15 * 60;
const AUDIENCE = 'tally-lake:otp-verified';

export interface VerificationClaims {
  identifier: string;
  purpose: OtpPurpose;
  otpId: string;
}

/** Short-lived proof that the user owns `identifier`. Not usable as a session token. */
export async function signVerificationToken(claims: VerificationClaims, secret: string) {
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${VERIFICATION_TOKEN_TTL_SECONDS}s`)
    .sign(new TextEncoder().encode(secret));
}

export async function readVerificationToken(
  token: string,
  secret: string,
  expectedPurpose: OtpPurpose
): Promise<VerificationClaims | null> {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      audience: AUDIENCE,
    });
    const { identifier, purpose, otpId } = payload as Record<string, unknown>;
    if (purpose !== expectedPurpose) return null;
    if (typeof identifier !== 'string' || typeof otpId !== 'string') return null;
    return { identifier, purpose: expectedPurpose, otpId };
  } catch {
    return null;
  }
}
