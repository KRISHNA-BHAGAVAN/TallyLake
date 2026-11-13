import { z } from 'zod';

export const OpeningBalanceTypeSchema = z.enum(['YOU_GAVE', 'YOU_GOT']);
export type OpeningBalanceType = z.infer<typeof OpeningBalanceTypeSchema>;

export const CustomerSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  name: z.string().min(1).max(200),
  phone: z.string().max(20).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  email: z.string().email().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  parentCustomerId: z.string().uuid().optional().nullable(),
  isArchived: z.boolean().default(false),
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
});
export type CreateCustomerInput = z.infer<typeof CreateCustomerSchema>;

export const UpdateCustomerSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  phone: z.string().max(20).optional().nullable(),
  address: z.string().max(500).optional().nullable(),
  email: z.string().email().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  isArchived: z.boolean().optional(),
});
export type UpdateCustomerInput = z.infer<typeof UpdateCustomerSchema>;

export const ConvertCustomerHierarchySchema = z.object({
  customerId: z.string().uuid(),
  newParentCustomerId: z.string().uuid().nullable(),
});
export type ConvertCustomerHierarchyInput = z.infer<typeof ConvertCustomerHierarchySchema>;
