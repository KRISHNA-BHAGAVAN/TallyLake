import type { AuthChannel } from '@tally-lake/contracts';

const DEV_JWT_SECRET = 'tally_lake_super_secret_jwt_key_at_least_32_chars_long_change_me';

/** Channel used for the login identifier and OTP delivery (AUTH_OTP_CHANNEL). Defaults to WHATSAPP. */
export function getAuthChannel(env: { AUTH_OTP_CHANNEL?: string }): AuthChannel {
  return (env.AUTH_OTP_CHANNEL || '').trim().toUpperCase() === 'EMAIL' ? 'EMAIL' : 'WHATSAPP';
}

export function getJwtSecret(env: { JWT_SECRET?: string }): string {
  return env.JWT_SECRET || DEV_JWT_SECRET;
}
