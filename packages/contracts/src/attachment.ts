import { z } from 'zod';

export const ATTACHMENT_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const ATTACHMENT_MAX_COUNT_PER_ENTITY = 4;

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'application/pdf',
] as const;

export const ALLOWED_ATTACHMENT_EXTENSIONS = ['.jpg', '.jpeg', '.pdf'] as const;

export type AllowedAttachmentMimeType = (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number];

export const AttachmentSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  entityType: z.enum(['LEDGER_ENTRY', 'EXPENSE', 'PAYMENT']),
  entityId: z.string().uuid(),
  fileKey: z.string().min(1).max(512),
  fileName: z.string().min(1).max(255),
  contentType: z.string().min(1).max(100),
  fileSizeBytes: z.number().int().positive().max(ATTACHMENT_MAX_FILE_SIZE_BYTES),
  uploadedByUserId: z.string().uuid().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type Attachment = z.infer<typeof AttachmentSchema>;

export const CreateAttachmentInputSchema = z.object({
  id: z.string().uuid().optional(),
  businessId: z.string().uuid(),
  entityType: z.enum(['LEDGER_ENTRY', 'EXPENSE', 'PAYMENT']),
  entityId: z.string().uuid(),
  fileName: z.string().min(1).max(255),
  contentType: z.enum(ALLOWED_ATTACHMENT_MIME_TYPES),
  fileSizeBytes: z.number().int().positive().max(ATTACHMENT_MAX_FILE_SIZE_BYTES),
});

export type CreateAttachmentInput = z.infer<typeof CreateAttachmentInputSchema>;

export const AttachmentListResponseSchema = z.object({
  attachments: z.array(AttachmentSchema),
});

export type AttachmentListResponse = z.infer<typeof AttachmentListResponseSchema>;
