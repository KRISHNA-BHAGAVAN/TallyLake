import { z } from 'zod';

export const UserRoleSchema = z.enum(['OWNER', 'STAFF']);
export type UserRole = z.infer<typeof UserRoleSchema>;

/** Channel used for login identifier + OTP delivery. Set by AUTH_OTP_CHANNEL at deploy time. */
export const AuthChannelSchema = z.enum(['EMAIL', 'WHATSAPP']);
export type AuthChannel = z.infer<typeof AuthChannelSchema>;

export const OtpPurposeSchema = z.enum(['SIGNUP', 'RESET_PASSWORD']);
export type OtpPurpose = z.infer<typeof OtpPurposeSchema>;

export const OTP_LENGTH = 6;
export const PASSWORD_MIN_LENGTH = 8;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Lowercase + trim. Returns null if not a valid email. */
export function normalizeEmail(raw: string | null | undefined): string | null {
  const value = (raw ?? '').trim().toLowerCase();
  if (value.length > 254 || !EMAIL_REGEX.test(value)) return null;
  return value;
}

/** Indian mobile number: keeps last 10 digits (strips +91 / 0 prefix). Null if invalid. */
export function normalizePhone(raw: string | null | undefined): string | null {
  let digits = (raw ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return digits;
}

export function normalizeIdentifier(channel: AuthChannel, raw: string): string | null {
  return channel === 'EMAIL' ? normalizeEmail(raw) : normalizePhone(raw);
}

/** Returns an error message, or null when the password is acceptable. */
export function getPasswordIssue(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
  }
  if (password.length > 128) return 'Password must be at most 128 characters';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must contain letters and numbers';
  }
  return null;
}

export const PasswordSchema = z.string().superRefine((value, ctx) => {
  const issue = getPasswordIssue(value);
  if (issue) ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue });
});

const DeviceFields = {
  deviceId: z.string().uuid(),
  deviceName: z.string().min(1).max(100),
};

export const RequestOtpSchema = z.object({
  identifier: z.string().trim().min(3).max(254),
  purpose: OtpPurposeSchema,
});
export type RequestOtpInput = z.infer<typeof RequestOtpSchema>;

export const VerifyOtpSchema = z.object({
  identifier: z.string().trim().min(3).max(254),
  purpose: OtpPurposeSchema,
  otp: z
    .string()
    .transform((v) => v.replace(/\D/g, ''))
    .pipe(z.string().length(OTP_LENGTH, 'Enter the 6-digit code')),
});
export type VerifyOtpInput = z.infer<typeof VerifyOtpSchema>;

export const SignupSchema = z.object({
  verificationToken: z.string().min(10),
  name: z.string().trim().min(2, 'Enter your full name').max(100),
  /** Required when channel is EMAIL; ignored (taken from verified identifier) when WHATSAPP. */
  phone: z.string().trim().max(20).optional(),
  /** Optional when channel is WHATSAPP; ignored (taken from verified identifier) when EMAIL. */
  email: z.string().trim().max(254).optional(),
  password: PasswordSchema,
  businessName: z.string().trim().max(200).optional(),
  ...DeviceFields,
});
export type SignupInput = z.infer<typeof SignupSchema>;

export const LoginSchema = z.object({
  identifier: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(128),
  ...DeviceFields,
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const ResetPasswordSchema = z.object({
  verificationToken: z.string().min(10),
  password: PasswordSchema,
});
export type ResetPasswordInput = z.infer<typeof ResetPasswordSchema>;

/** Stable error codes returned by the auth API so clients can react without parsing text. */
export const AuthErrorCodeSchema = z.enum([
  'VALIDATION_FAILED',
  'INVALID_IDENTIFIER',
  'ACCOUNT_EXISTS',
  'ACCOUNT_NOT_FOUND',
  'PHONE_IN_USE',
  'EMAIL_IN_USE',
  'OTP_COOLDOWN',
  'OTP_SEND_FAILED',
  'OTP_INVALID',
  'OTP_EXPIRED',
  'OTP_TOO_MANY_ATTEMPTS',
  'OTP_NOT_REQUESTED',
  'VERIFICATION_INVALID',
  'VERIFICATION_USED',
  'INVALID_CREDENTIALS',
  'PASSWORD_NOT_SET',
  'ACCOUNT_LOCKED',
]);
export type AuthErrorCode = z.infer<typeof AuthErrorCodeSchema>;

export const UpdateMeSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(100),
});
export type UpdateMeInput = z.infer<typeof UpdateMeSchema>;

export const AuthSessionPayloadSchema = z.object({
  userId: z.string().uuid(),
  businessId: z.string().uuid(),
  phone: z.string(),
  role: UserRoleSchema,
  deviceId: z.string().uuid(),
  issuedAt: z.number(),
  expiresAt: z.number(),
});
export type AuthSessionPayload = z.infer<typeof AuthSessionPayloadSchema>;

export const CreateInvitationSchema = z.object({
  role: UserRoleSchema.default('STAFF'),
  recipientPhone: z.string().min(10).max(15).optional(),
  expiresInHours: z.number().int().min(1).max(168).default(48),
});
export type CreateInvitationInput = z.infer<typeof CreateInvitationSchema>;
