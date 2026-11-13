import { z } from 'zod';

export const StockMovementTypeSchema = z.enum([
  'STOCK_IN',
  'STOCK_OUT',
  'ADJUSTMENT',
  'INVOICE_SALE',
  'INVOICE_RETURN',
]);
export type StockMovementType = z.infer<typeof StockMovementTypeSchema>;

export const InventoryItemSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  name: z.string().min(1).max(200),
  sku: z.string().max(50).optional().nullable(),
  category: z.string().max(100).optional().nullable(),
  unit: z.string().default('piece'),
  purchasePriceMinor: z.number().int().min(0).default(0),
  sellingPriceMinor: z.number().int().min(0).default(0),
  openingStock: z.number().default(0),
  currentStock: z.number().default(0),
  lowStockThreshold: z.number().default(5),
  isArchived: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type InventoryItem = z.infer<typeof InventoryItemSchema>;

export const CreateInventoryItemSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  name: z.string().min(1).max(200),
  sku: z.string().max(50).optional().nullable(),
  category: z.string().max(100).optional().nullable(),
  unit: z.string().default('piece'),
  purchasePriceMinor: z.number().int().min(0).default(0),
  sellingPriceMinor: z.number().int().min(0).default(0),
  openingStock: z.number().default(0),
  lowStockThreshold: z.number().default(5),
});
export type CreateInventoryItemInput = z.infer<typeof CreateInventoryItemSchema>;

export const StockMovementSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  itemId: z.string().uuid(),
  movementType: StockMovementTypeSchema,
  quantityChange: z.number(), // positive for in, negative for out
  reason: z.string().max(250).default(''),
  referenceId: z.string().uuid().optional().nullable(),
  occurredAt: z.string().datetime(),
  createdByUserId: z.string().uuid().optional().nullable(),
  createdAt: z.string().datetime(),
});
export type StockMovement = z.infer<typeof StockMovementSchema>;

export const RecordStockMovementSchema = z.object({
  id: z.string().uuid(),
  businessId: z.string().uuid(),
  itemId: z.string().uuid(),
  movementType: StockMovementTypeSchema,
  quantityChange: z.number(),
  reason: z.string().max(250).default(''),
  referenceId: z.string().uuid().optional().nullable(),
  occurredAt: z.string().datetime(),
});
export type RecordStockMovementInput = z.infer<typeof RecordStockMovementSchema>;
