import { z } from 'zod';

export const SyncEntityTypeSchema = z.enum([
  'BUSINESS',
  'CUSTOMER',
  'LEDGER_ENTRY',
  'PAYMENT',
  'PAYMENT_ALLOCATION',
  'INVOICE',
  'INVOICE_ITEM',
  'INVENTORY_ITEM',
  'STOCK_MOVEMENT',
  'SUPPLIER',
  'SUPPLIER_LEDGER_ENTRY',
]);
export type SyncEntityType = z.infer<typeof SyncEntityTypeSchema>;

export const SyncOperationSchema = z.enum(['INSERT', 'UPDATE', 'DELETE']);
export type SyncOperation = z.infer<typeof SyncOperationSchema>;

export const SyncMutationSchema = z.object({
  id: z.string().uuid(),
  entityType: SyncEntityTypeSchema,
  entityId: z.string().uuid(),
  operation: SyncOperationSchema,
  payload: z.record(z.unknown()),
  clientTimestamp: z.string().datetime(),
  version: z.number().int().default(1),
});
export type SyncMutation = z.infer<typeof SyncMutationSchema>;

export const SyncPushRequestSchema = z.object({
  deviceId: z.string().uuid(),
  mutations: z.array(SyncMutationSchema),
});
export type SyncPushRequest = z.infer<typeof SyncPushRequestSchema>;

export const SyncPushResponseSchema = z.object({
  success: z.boolean(),
  processedMutationIds: z.array(z.string().uuid()),
  failedMutations: z.array(
    z.object({
      id: z.string().uuid(),
      error: z.string(),
    })
  ),
  serverTimestamp: z.string().datetime(),
  cursor: z.number().int(),
});
export type SyncPushResponse = z.infer<typeof SyncPushResponseSchema>;

export const SyncPullRequestSchema = z.object({
  deviceId: z.string().uuid(),
  sinceCursor: z.number().int().default(0),
  limit: z.number().int().min(1).max(500).default(100),
});
export type SyncPullRequest = z.infer<typeof SyncPullRequestSchema>;

export const SyncChangeItemSchema = z.object({
  id: z.string().uuid(),
  cursor: z.number().int(),
  entityType: SyncEntityTypeSchema,
  entityId: z.string().uuid(),
  operation: SyncOperationSchema,
  payload: z.record(z.unknown()),
  updatedAt: z.string().datetime(),
});
export type SyncChangeItem = z.infer<typeof SyncChangeItemSchema>;

export const SyncPullResponseSchema = z.object({
  changes: z.array(SyncChangeItemSchema),
  nextCursor: z.number().int(),
  hasMore: z.boolean(),
  serverTimestamp: z.string().datetime(),
});
export type SyncPullResponse = z.infer<typeof SyncPullResponseSchema>;
