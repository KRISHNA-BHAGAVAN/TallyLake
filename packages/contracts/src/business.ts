import { z } from 'zod';
import {
  BusinessCategorySchema,
  BusinessTypeSchema,
  getAccountNumberIssue,
  getGstinIssue,
  getIfscIssue,
  getPincodeIssue,
  normalizeGstin,
  normalizeIfsc,
} from './business-profile';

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

/** null clears a field; empty strings are treated as null. */
const clearable = <T extends z.ZodTypeAny>(schema: T) =>
  z
    .preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), schema.nullable())
    .optional();

/** Editable book-profile fields (personal, business, financial info). */
export const BusinessProfileFieldsSchema = z.object({
  addressBuilding: clearable(z.string().trim().max(200)),
  addressArea: clearable(z.string().trim().max(300)),
  pincode: clearable(
    z
      .string()
      .trim()
      .refine((v) => !getPincodeIssue(v), 'Enter a valid 6-digit pincode')
  ),
  businessCategory: clearable(BusinessCategorySchema),
  businessType: clearable(BusinessTypeSchema),
  gstin: clearable(
    z
      .string()
      .transform(normalizeGstin)
      .refine((v) => !getGstinIssue(v), 'Enter a valid GSTIN')
  ),
  bankAccountHolder: clearable(z.string().trim().min(2).max(100)),
  bankAccountNumber: clearable(
    z
      .string()
      .transform((v) => v.replace(/\s/g, ''))
      .refine((v) => !getAccountNumberIssue(v), 'Account number must be 9 to 18 digits')
  ),
  bankIfsc: clearable(
    z
      .string()
      .transform(normalizeIfsc)
      .refine((v) => !getIfscIssue(v), 'Enter a valid IFSC')
  ),
  bankName: clearable(z.string().trim().max(100)),
});

const BANK_REQUIRED = ['bankAccountHolder', 'bankAccountNumber', 'bankIfsc'] as const;

export const UpdateBusinessSettingsSchema = BusinessProfileSchema.partial()
  .omit({ id: true, createdAt: true, updatedAt: true, gstin: true })
  .merge(BusinessProfileFieldsSchema)
  .superRefine((data, ctx) => {
    // Bank details are saved as a unit: when one required field is set, all must be.
    const touched = BANK_REQUIRED.filter((k) => data[k] !== undefined);
    if (touched.length === 0) return;
    const setCount = BANK_REQUIRED.filter((k) => data[k]).length;
    if (setCount !== 0 && setCount !== BANK_REQUIRED.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Account holder, account number and IFSC are all required',
        path: ['bankAccountNumber'],
      });
    }
  });
export type UpdateBusinessSettingsInput = z.infer<typeof UpdateBusinessSettingsSchema>;

export const CreateBusinessSchema = z.object({
  name: z.string().min(1).max(200),
  ownerName: z.string().max(100).optional(),
  phone: z.string().max(20).optional(),
  currency: z.string().default('INR'),
  defaultLanguage: z.enum(['en', 'te']).default('en'),
});
export type CreateBusinessInput = z.infer<typeof CreateBusinessSchema>;

export const SwitchBusinessSchema = z.object({
  businessId: z.string().uuid(),
});
export type SwitchBusinessInput = z.infer<typeof SwitchBusinessSchema>;
