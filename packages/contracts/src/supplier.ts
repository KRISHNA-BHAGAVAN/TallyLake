import { z } from 'zod';
import { OpeningBalanceTypeSchema } from './customer';

// Re-export OpeningBalanceType for convenience
export { OpeningBalanceTypeSchema };
export type { OpeningBalanceType } from './customer';

/**
 * Core Supplier Schema
 * Represents a vendor, wholesaler, or service provider that the merchant buys from.
 */
export const SupplierSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  name: z.string().min(1).max(200),
  phone: z.string().max(20).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  email: z.string().email().optional().nullable(),
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z]{15}$/, 'GSTIN must be 15 alphanumeric characters')
    .optional()
    .nullable(),
  notes: z.string().max(1000).optional().nullable(),
  openingBalanceMinor: z.number().int().default(0),
  openingBalanceType: OpeningBalanceTypeSchema.default('YOU_GOT'),
  isArchived: z.boolean().default(false),

  // Structured Address Fields (M8)
  buildingNumber: z.string().max(200).optional().nullable(),
  areaLocality: z.string().max(200).optional().nullable(),
  pincode: z
    .string()
    .regex(/^\d{6}$/, 'PIN code must be 6 digits')
    .optional()
    .nullable(),
  city: z.string().max(100).optional().nullable(),
  state: z.string().max(100).optional().nullable(),
  shippingSameAsBilling: z.boolean().default(true),
  shippingAddress: z.string().max(500).optional().nullable(),

  // Extended Profile Fields (M8)
  photoUri: z.string().optional().nullable(),
  smsLanguage: z.string().default('English'),
  smsEnabled: z.boolean().default(true),

  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Supplier = z.infer<typeof SupplierSchema>;

/**
 * Supplier Balance Type
 * - PAYABLE: Merchant owes supplier money ("You will give") -> netBalanceMinor > 0
 * - ADVANCE: Supplier owes merchant / merchant paid advance ("You will get") -> netBalanceMinor < 0
 * - SETTLED: Zero outstanding balance -> netBalanceMinor === 0
 */
export const SupplierBalanceTypeSchema = z.enum(['PAYABLE', 'ADVANCE', 'SETTLED']);
export type SupplierBalanceType = z.infer<typeof SupplierBalanceTypeSchema>;

/**
 * Supplier Balance Schema
 * Output contract representing the evaluated financial position of a supplier.
 */
export const SupplierBalanceSchema = z.object({
  openingBalanceMinor: z.number().int(),
  openingPayableMinor: z.number().int().min(0),
  openingAdvanceMinor: z.number().int().min(0),
  totalGotMinor: z.number().int().min(0), // Total credit/purchases received from supplier
  totalGaveMinor: z.number().int().min(0), // Total payments made to supplier
  netBalanceMinor: z.number().int(), // > 0 = Payable ("You will give"), < 0 = Advance ("You will get")
  balanceType: SupplierBalanceTypeSchema,
});
export type SupplierBalance = z.infer<typeof SupplierBalanceSchema>;

/**
 * Supplier Ledger Entry Schema
 * Dedicated to suppliers (supplierId foreign key).
 */
export const SupplierLedgerEntryTypeSchema = z.enum([
  'YOU_GAVE',
  'YOU_GOT',
  'OPENING_BALANCE',
  'REVERSAL',
]);
export type SupplierLedgerEntryType = z.infer<typeof SupplierLedgerEntryTypeSchema>;

export const SupplierLedgerEntryStatusSchema = z.enum(['POSTED', 'REVERSED']);
export type SupplierLedgerEntryStatus = z.infer<typeof SupplierLedgerEntryStatusSchema>;

export const SupplierLedgerEntrySchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  supplierId: z.string().uuid(),
  entryType: SupplierLedgerEntryTypeSchema,
  openingBalanceType: OpeningBalanceTypeSchema.optional().nullable(),
  amountMinor: z.number().int().positive(), // in paise
  currency: z.string().default('INR'),
  occurredAt: z.string().datetime(),
  dueDate: z.string().date().optional().nullable(),
  description: z.string().max(500).default(''),
  paymentMethod: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'OTHER']).optional().nullable(),
  reference: z.string().max(100).optional().nullable(),
  attachmentUri: z.string().optional().nullable(),
  status: SupplierLedgerEntryStatusSchema.default('POSTED'),
  reversalOfId: z.string().uuid().optional().nullable(),
  reversalReason: z.string().max(250).optional().nullable(),
  createdByUserId: z.string().uuid().optional().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type SupplierLedgerEntry = z.infer<typeof SupplierLedgerEntrySchema>;

/**
 * Input Schema for creating a new supplier
 */
export const CreateSupplierInputSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  name: z.string().min(1).max(200),
  phone: z.string().max(20).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  email: z.string().email().optional().nullable(),
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z]{15}$/, 'GSTIN must be 15 alphanumeric characters')
    .optional()
    .nullable(),
  notes: z.string().max(1000).optional().nullable(),
  openingBalanceMinor: z.number().int().min(0).default(0),
  openingBalanceType: OpeningBalanceTypeSchema.default('YOU_GOT'),

  // Structured Address Fields (M8)
  buildingNumber: z.string().max(200).optional().nullable(),
  areaLocality: z.string().max(200).optional().nullable(),
  pincode: z
    .string()
    .regex(/^\d{6}$/, 'PIN code must be 6 digits')
    .optional()
    .nullable(),
  city: z.string().max(100).optional().nullable(),
  state: z.string().max(100).optional().nullable(),
  shippingSameAsBilling: z.boolean().default(true),
  shippingAddress: z.string().max(500).optional().nullable(),

  // Extended Profile Fields (M8)
  photoUri: z.string().optional().nullable(),
  smsLanguage: z.string().default('English'),
  smsEnabled: z.boolean().default(true),
});
export type CreateSupplierInput = z.infer<typeof CreateSupplierInputSchema>;

/**
 * Input Schema for updating an existing supplier
 */
export const UpdateSupplierInputSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  phone: z.string().max(20).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  email: z.string().email().optional().nullable(),
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z]{15}$/, 'GSTIN must be 15 alphanumeric characters')
    .optional()
    .nullable(),
  notes: z.string().max(1000).optional().nullable(),
  isArchived: z.boolean().optional(),

  // Structured Address Fields (M8)
  buildingNumber: z.string().max(200).optional().nullable(),
  areaLocality: z.string().max(200).optional().nullable(),
  pincode: z
    .string()
    .regex(/^\d{6}$/, 'PIN code must be 6 digits')
    .optional()
    .nullable(),
  city: z.string().max(100).optional().nullable(),
  state: z.string().max(100).optional().nullable(),
  shippingSameAsBilling: z.boolean().optional(),
  shippingAddress: z.string().max(500).optional().nullable(),

  // Extended Profile Fields (M8)
  photoUri: z.string().optional().nullable(),
  smsLanguage: z.string().optional(),
  smsEnabled: z.boolean().optional(),
});
export type UpdateSupplierInput = z.infer<typeof UpdateSupplierInputSchema>;

/**
 * Input Schema for creating a supplier ledger entry
 */
export const CreateSupplierLedgerEntrySchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  supplierId: z.string().uuid(),
  entryType: SupplierLedgerEntryTypeSchema,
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
export type CreateSupplierLedgerEntryInput = z.infer<typeof CreateSupplierLedgerEntrySchema>;
