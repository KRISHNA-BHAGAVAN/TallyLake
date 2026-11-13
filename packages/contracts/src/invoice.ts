import { z } from 'zod';

export const InvoiceStatusSchema = z.enum([
  'DRAFT',
  'ISSUED',
  'PARTIALLY_PAID',
  'PAID',
  'CANCELLED',
]);
export type InvoiceStatus = z.infer<typeof InvoiceStatusSchema>;

export const InvoiceItemSchema = z.object({
  id: z.string().uuid(),
  invoiceId: z.string().uuid(),
  itemId: z.string().uuid().optional().nullable(),
  description: z.string().min(1).max(200),
  quantity: z.number().positive(),
  unit: z.string().default('piece'),
  unitPriceMinor: z.number().int().min(0),
  discountMinor: z.number().int().min(0).default(0),
  taxRatePercent: z.number().min(0).max(100).default(0),
  taxAmountMinor: z.number().int().min(0).default(0),
  lineTotalMinor: z.number().int().min(0),
});
export type InvoiceItem = z.infer<typeof InvoiceItemSchema>;

export const InvoiceSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  invoiceNumber: z.string().min(1).max(50),
  customerId: z.string().uuid().optional().nullable(),
  customerName: z.string().min(1).max(200),
  customerPhone: z.string().max(20).optional().nullable(),
  customerAddress: z.string().max(500).optional().nullable(),
  customerGstin: z.string().max(15).optional().nullable(),
  invoiceDate: z.string().date(),
  dueDate: z.string().date().optional().nullable(),
  isGst: z.boolean().default(false),
  subtotalMinor: z.number().int().min(0),
  taxTotalMinor: z.number().int().min(0).default(0),
  discountTotalMinor: z.number().int().min(0).default(0),
  grandTotalMinor: z.number().int().min(0),
  amountPaidMinor: z.number().int().min(0).default(0),
  status: InvoiceStatusSchema.default('ISSUED'),
  notes: z.string().max(500).optional().nullable(),
  terms: z.string().max(1000).optional().nullable(),
  createdByUserId: z.string().uuid().optional().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  items: z.array(InvoiceItemSchema),
});
export type Invoice = z.infer<typeof InvoiceSchema>;

export const CreateInvoiceSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  invoiceNumber: z.string().min(1).max(50).optional(),
  customerId: z.string().uuid().optional().nullable(),
  customerName: z.string().min(1).max(200),
  customerPhone: z.string().max(20).optional().nullable(),
  customerAddress: z.string().max(500).optional().nullable(),
  customerGstin: z.string().max(15).optional().nullable(),
  invoiceDate: z.string().date(),
  dueDate: z.string().date().optional().nullable(),
  isGst: z.boolean().default(false),
  notes: z.string().max(500).optional().nullable(),
  terms: z.string().max(1000).optional().nullable(),
  items: z
    .array(
      z.object({
        id: z.string().uuid(),
        itemId: z.string().uuid().optional().nullable(),
        description: z.string().min(1).max(200),
        quantity: z.number().positive(),
        unit: z.string().default('piece'),
        unitPriceMinor: z.number().int().min(0),
        discountMinor: z.number().int().min(0).default(0),
        taxRatePercent: z.number().min(0).max(100).default(0),
      })
    )
    .min(1),
  postToLedger: z.boolean().default(true),
});
export type CreateInvoiceInput = z.infer<typeof CreateInvoiceSchema>;
