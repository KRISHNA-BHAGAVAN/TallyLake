import { z } from 'zod';

export const BusinessProfileSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(200),
  ownerName: z.string().min(1).max(100),
  phone: z.string().min(10).max(15),
  address: z.string().max(500).default(''),
  email: z.string().email().optional().nullable(),
  gstin: z.string().max(15).optional().nullable(),
  upiId: z.string().max(100).optional().nullable(),
  defaultLanguage: z.enum(['en', 'te']).default('en'),
  currency: z.string().default('INR'),
  invoicePrefix: z.string().max(10).default('INV-'),
  nextInvoiceNumber: z.number().int().default(1),
  autoAllocatePayments: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type BusinessProfile = z.infer<typeof BusinessProfileSchema>;

export const UpdateBusinessSettingsSchema = BusinessProfileSchema.partial().omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type UpdateBusinessSettingsInput = z.infer<typeof UpdateBusinessSettingsSchema>;
