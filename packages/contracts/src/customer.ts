import { z } from 'zod';

export const OpeningBalanceTypeSchema = z.enum(['YOU_GAVE', 'YOU_GOT']);
export type OpeningBalanceType = z.infer<typeof OpeningBalanceTypeSchema>;

export const StructuredAddressSchema = z
  .object({
    flatBuilding: z.string().trim().max(200).optional(),
    buildingNumber: z.string().trim().max(200).optional(),
    areaLocality: z
      .string()
      .trim()
      .min(1, 'Area / Locality is required')
      .max(200, 'Area / Locality cannot exceed 200 characters'),
    pincode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'PIN code must be a valid 6-digit Indian PIN code'),
    city: z
      .string()
      .trim()
      .min(1, 'City is required')
      .max(100, 'City cannot exceed 100 characters'),
    state: z
      .string()
      .trim()
      .min(1, 'State is required')
      .max(100, 'State cannot exceed 100 characters'),
    shippingSameAsBilling: z.boolean().default(true),
    shippingAddress: z
      .string()
      .trim()
      .max(500, 'Shipping address cannot exceed 500 characters')
      .optional()
      .nullable(),
  })
  .refine(
    (data) =>
      Boolean(
        (data.flatBuilding && data.flatBuilding.trim().length > 0) ||
        (data.buildingNumber && data.buildingNumber.trim().length > 0)
      ),
    {
      message: 'Flat / Building Number is required',
      path: ['buildingNumber'],
    }
  );
export type StructuredAddress = z.infer<typeof StructuredAddressSchema>;

export function formatStructuredAddress(
  address: Partial<StructuredAddress> & { buildingNumber?: string | null }
): string {
  const building = address.flatBuilding || address.buildingNumber;
  const primaryParts = [building, address.areaLocality, address.city, address.state].filter(
    (p): p is string => Boolean(p && p.trim().length > 0)
  );

  let formatted = primaryParts.join(', ');
  if (address.pincode && address.pincode.trim().length > 0) {
    formatted = formatted ? `${formatted} - ${address.pincode.trim()}` : address.pincode.trim();
  }
  return formatted;
}

export const CustomerSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  name: z.string().min(1).max(200),
  phone: z.string().max(20).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  email: z.string().email().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  parentCustomerId: z.string().uuid().optional().nullable(),
  openingBalanceType: OpeningBalanceTypeSchema.optional().nullable(),
  isArchived: z.boolean().default(false),

  // Structured Address Fields (M8 - F31)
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

  // Extended Profile & Settings Fields (M8 - F33)
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z]{15}$/, 'GSTIN must be 15 alphanumeric characters')
    .optional()
    .nullable(),
  photoUri: z.string().optional().nullable(),
  smsLanguage: z.string().default('English'),
  smsEnabled: z.boolean().default(true),

  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Customer = z.infer<typeof CustomerSchema>;

export const CreateCustomerSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  name: z.string().min(1).max(200),
  phone: z.string().max(20).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  email: z.string().email().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  parentCustomerId: z.string().uuid().optional().nullable(),
  openingBalanceMinor: z.number().int().min(0).default(0),
  openingBalanceType: OpeningBalanceTypeSchema.default('YOU_GAVE'),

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

  // Extended Profile & Settings Fields (M8)
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z]{15}$/, 'GSTIN must be 15 alphanumeric characters')
    .optional()
    .nullable(),
  photoUri: z.string().optional().nullable(),
  smsLanguage: z.string().default('English'),
  smsEnabled: z.boolean().default(true),
});
export type CreateCustomerInput = z.infer<typeof CreateCustomerSchema>;

export const UpdateCustomerAddressSchema = StructuredAddressSchema;
export type UpdateCustomerAddressInput = z.infer<typeof UpdateCustomerAddressSchema>;

export const UpdateCustomerProfileSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  phone: z.string().max(20).optional().nullable(),
  email: z.string().email().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z]{15}$/, 'GSTIN must be 15 alphanumeric characters')
    .optional()
    .nullable(),
  photoUri: z.string().optional().nullable(),
  smsLanguage: z.string().optional(),
  smsEnabled: z.boolean().optional(),
});
export type UpdateCustomerProfileInput = z.infer<typeof UpdateCustomerProfileSchema>;

export const UpdateCustomerSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  phone: z.string().max(20).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  email: z.string().email().optional().nullable(),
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

  // Extended Profile & Settings Fields (M8)
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z]{15}$/, 'GSTIN must be 15 alphanumeric characters')
    .optional()
    .nullable(),
  photoUri: z.string().optional().nullable(),
  smsLanguage: z.string().optional(),
  smsEnabled: z.boolean().optional(),
});
export type UpdateCustomerInput = z.infer<typeof UpdateCustomerSchema>;

export const ConvertCustomerHierarchySchema = z.object({
  customerId: z.string().uuid(),
  newParentCustomerId: z.string().uuid().nullable(),
});
export type ConvertCustomerHierarchyInput = z.infer<typeof ConvertCustomerHierarchySchema>;
