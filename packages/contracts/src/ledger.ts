import { z } from 'zod';
import { OpeningBalanceTypeSchema } from './customer';

export const LedgerEntryTypeSchema = z.enum(['YOU_GAVE', 'YOU_GOT', 'OPENING_BALANCE', 'REVERSAL']);
export type LedgerEntryType = z.infer<typeof LedgerEntryTypeSchema>;

export const LedgerEntryStatusSchema = z.enum(['POSTED', 'REVERSED']);
export type LedgerEntryStatus = z.infer<typeof LedgerEntryStatusSchema>;

export const LedgerEntrySchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  customerId: z.string().uuid(),
  entryType: LedgerEntryTypeSchema,
  openingBalanceType: OpeningBalanceTypeSchema.optional().nullable(),
  amountMinor: z.number().int().positive(), // in paise
  currency: z.string().default('INR'),
  occurredAt: z.string().datetime(),
  dueDate: z.string().date().optional().nullable(),
  description: z.string().max(500).default(''),
  paymentMethod: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'OTHER']).optional().nullable(),
  reference: z.string().max(100).optional().nullable(),
  attachmentUri: z.string().optional().nullable(),
  status: LedgerEntryStatusSchema.default('POSTED'),
  reversalOfId: z.string().uuid().optional().nullable(),
  reversalReason: z.string().max(250).optional().nullable(),
  createdByUserId: z.string().uuid().optional().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type LedgerEntry = z.infer<typeof LedgerEntrySchema>;

export const CreateLedgerEntrySchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  customerId: z.string().uuid(),
  entryType: LedgerEntryTypeSchema,
  openingBalanceType: OpeningBalanceTypeSchema.optional().nullable(),
  amountMinor: z.number().int().positive(),
  currency: z.string().default('INR'),
  occurredAt: z.string().datetime(),
  dueDate: z.string().date().optional().nullable(),
  description: z.string().max(500).default(''),
  paymentMethod: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'OTHER']).optional().nullable(),
  reference: z.string().max(100).optional().nullable(),
  attachmentUri: z.string().optional().nullable(),
});
export type CreateLedgerEntryInput = z.infer<typeof CreateLedgerEntrySchema>;

export const ReverseLedgerEntrySchema = z.object({
  entryId: z.string().uuid(),
  reason: z.string().min(1).max(250),
});
export type ReverseLedgerEntryInput = z.infer<typeof ReverseLedgerEntrySchema>;
