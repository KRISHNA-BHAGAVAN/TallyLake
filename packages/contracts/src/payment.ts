import { z } from 'zod';

export const PaymentMethodSchema = z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'OTHER']);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const PaymentAllocationSchema = z.object({
  id: z.string().uuid(),
  paymentId: z.string().uuid(),
  businessId: z.string().uuid(),
  subCustomerId: z.string().uuid(),
  amountMinor: z.number().int().positive(),
  allocatedByUserId: z.string().uuid().optional().nullable(),
  createdAt: z.string().datetime(),
});
export type PaymentAllocation = z.infer<typeof PaymentAllocationSchema>;

export const PaymentSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  customerId: z.string().uuid(), // Can be parent or independent customer
  amountMinor: z.number().int().positive(),
  unallocatedAmountMinor: z.number().int().min(0),
  paymentDate: z.string().datetime(),
  paymentMethod: PaymentMethodSchema.default('CASH'),
  reference: z.string().max(100).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  createdByUserId: z.string().uuid().optional().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  allocations: z.array(PaymentAllocationSchema).optional().default([]),
});
export type Payment = z.infer<typeof PaymentSchema>;

export const CreatePaymentSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  customerId: z.string().uuid(),
  amountMinor: z.number().int().positive(),
  paymentDate: z.string().datetime(),
  paymentMethod: PaymentMethodSchema.default('CASH'),
  reference: z.string().max(100).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
  autoAllocate: z.boolean().optional(),
});
export type CreatePaymentInput = z.infer<typeof CreatePaymentSchema>;

export const AllocatePaymentSchema = z.object({
  paymentId: z.string().uuid(),
  businessId: z.string().uuid(),
  allocations: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        subCustomerId: z.string().uuid(),
        amountMinor: z.number().int().positive(),
      })
    )
    .min(1),
});
export type AllocatePaymentInput = z.infer<typeof AllocatePaymentSchema>;
