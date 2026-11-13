import { z } from 'zod';

export const UserRoleSchema = z.enum(['OWNER', 'STAFF']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const RequestOtpSchema = z.object({
  phone: z.string().min(10).max(15),
  invitationCode: z.string().optional(),
});
export type RequestOtpInput = z.infer<typeof RequestOtpSchema>;

export const VerifyOtpSchema = z.object({
  phone: z.string().min(10).max(15),
  otp: z.string().length(6),
  deviceId: z.string().uuid(),
  deviceName: z.string().min(1).max(100),
});
export type VerifyOtpInput = z.infer<typeof VerifyOtpSchema>;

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
