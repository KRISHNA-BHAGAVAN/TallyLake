import {
  normalizeEmail,
  normalizePhone,
  getPasswordIssue,
  type AuthChannel,
} from '@tally-lake/contracts';

export function identifierLabel(channel: AuthChannel): string {
  return channel === 'EMAIL' ? 'email address' : 'mobile number';
}

/** Returns the normalized identifier, or an error message. */
export function validateIdentifier(
  channel: AuthChannel,
  raw: string
): { value: string; error: null } | { value: null; error: string } {
  const value = channel === 'EMAIL' ? normalizeEmail(raw) : normalizePhone(raw);
  if (value) return { value, error: null };
  return {
    value: null,
    error:
      channel === 'EMAIL' ? 'Enter a valid email address' : 'Enter a valid 10-digit mobile number',
  };
}

export function validatePhone(raw: string): string | null {
  return normalizePhone(raw) ? null : 'Enter a valid 10-digit mobile number';
}

export function validateOptionalEmail(raw: string): string | null {
  if (!raw.trim()) return null;
  return normalizeEmail(raw) ? null : 'Enter a valid email address';
}

export function validateName(raw: string): string | null {
  return raw.trim().length >= 2 ? null : 'Enter your full name';
}

export function validatePassword(password: string): string | null {
  return getPasswordIssue(password);
}

export function validatePasswordConfirm(password: string, confirm: string): string | null {
  if (!confirm) return 'Re-enter your password';
  return password === confirm ? null : 'Passwords do not match';
}

/** 0..3 strength score for a live hint under the password field. */
export function passwordStrength(password: string): 0 | 1 | 2 | 3 {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 8) score++;
  if (/[A-Za-z]/.test(password) && /\d/.test(password)) score++;
  if (password.length >= 12 || /[^A-Za-z0-9]/.test(password)) score++;
  return Math.min(score, 3) as 0 | 1 | 2 | 3;
}

/** "4:05" style countdown label. */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Masks an identifier for display, e.g. "kr***@gmail.com" or "+91 ******3210". */
export function maskIdentifier(channel: AuthChannel, identifier: string): string {
  if (channel === 'WHATSAPP') return `+91 ******${identifier.slice(-4)}`;
  const [user = '', domain = ''] = identifier.split('@');
  return `${user.slice(0, 2)}${'*'.repeat(Math.max(1, user.length - 2))}@${domain}`;
}

export function deviceLabel(os: string): string {
  return os === 'android' ? 'Android Device' : os === 'ios' ? 'iOS Device' : 'Device';
}

export function parseChannel(value: unknown): AuthChannel | null {
  return value === 'EMAIL' || value === 'WHATSAPP' ? value : null;
}
