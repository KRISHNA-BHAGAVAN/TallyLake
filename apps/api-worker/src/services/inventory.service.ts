import {
  CreateInventoryItemSchema,
  UpdateInventoryItemSchema,
  RecordStockMovementSchema,
  type InventoryItem,
  type StockMovement,
} from '@tally-lake/contracts';
import type { InventoryItemRow, StockMovementRow } from '@tally-lake/database';
import type { Repositories } from '../types';

export class InventoryError extends Error {
  constructor(
    message: string,
    public status: 400 | 403 | 404 | 409 = 400,
    public details?: unknown
  ) {
    super(message);
  }
}

const iso = (d: Date | string) => (d instanceof Date ? d.toISOString() : new Date(d).toISOString());

/** Full item snapshot sent to clients and written to the sync change log. */
export function toItemDto(row: InventoryItemRow): InventoryItem {
  return {
    id: row.id,
    businessId: row.businessId,
    kind: (row.kind as InventoryItem['kind']) ?? 'PRODUCT',
    name: row.name,
    sku: row.sku,
    category: row.category,
    unit: row.unit,
    secondaryUnit: (row.secondaryUnit as InventoryItem['secondaryUnit']) ?? null,
    conversionRate: row.conversionRate,
    sellingPriceMinor: row.sellingPriceMinor,
    purchasePriceMinor: row.purchasePriceMinor,
    taxIncluded: row.taxIncluded,
    openingStock: row.openingStock,
    openingStockDate: row.openingStockDate,
    currentStock: row.currentStock,
    lowStockThreshold: row.lowStockThreshold,
    hsnCode: row.hsnCode,
    gstOption: (row.gstOption as InventoryItem['gstOption']) ?? null,
    gstRate: row.gstRate,
    cessRate: row.cessRate,
    photoKey: row.photoKey,
    isArchived: row.isArchived,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

export function toMovementDto(row: StockMovementRow): StockMovement {
  return {
    id: row.id,
    businessId: row.businessId,
    itemId: row.itemId,
    movementType: row.movementType as StockMovement['movementType'],
    quantityChange: row.quantityChange,
    quantity: row.quantity,
    unit: row.unit,
    rateMinor: row.rateMinor,
    reason: row.reason,
    referenceId: row.referenceId,
    occurredAt: iso(row.occurredAt),
    createdByUserId: row.createdByUserId,
    createdAt: iso(row.createdAt),
  };
}

/** Offline mutations carry their book id; never apply them to a different active book. */
function assertSameBook(body: unknown, businessId: string) {
  const claimed = (body as { businessId?: unknown } | null)?.businessId;
  if (typeof claimed === 'string' && claimed !== businessId) {
    throw new InventoryError('BUSINESS_MISMATCH: belongs to another book', 409);
  }
}

function validation(error: { format: () => unknown }): InventoryError {
  return new InventoryError('Validation failed', 400, error.format());
}

/** Creates an item; re-sending the same id returns the existing row unchanged. */
export async function createItem(repos: Repositories, businessId: string, body: unknown) {
  assertSameBook(body, businessId);
  const parsed = CreateInventoryItemSchema.safeParse(body);
  if (!parsed.success) throw validation(parsed.error);
  const data = parsed.data;
  const existing = await repos.inventory.findById(data.id, businessId);
  if (existing) return { row: existing, created: false };

  const isService = data.kind === 'SERVICE';
  const openingStock = isService ? 0 : data.openingStock;
  const row = await repos.inventory.createItem({
    id: data.id,
    businessId,
    kind: data.kind,
    name: data.name.trim(),
    sku: data.sku ?? null,
    category: data.category ?? null,
    unit: data.unit,
    secondaryUnit: isService ? null : (data.secondaryUnit ?? null),
    conversionRate: isService || !data.secondaryUnit ? null : (data.conversionRate ?? null),
    purchasePriceMinor: isService ? 0 : data.purchasePriceMinor,
    sellingPriceMinor: data.sellingPriceMinor,
    taxIncluded: data.taxIncluded,
    openingStock,
    openingStockDate: isService ? null : (data.openingStockDate ?? null),
    currentStock: openingStock,
    lowStockThreshold: isService ? null : (data.lowStockThreshold ?? null),
    hsnCode: data.hsnCode?.replace(/\s/g, '') || null,
    gstOption: data.gstOption ?? null,
    gstRate: data.gstOption ? (data.gstRate ?? null) : null,
    cessRate: data.gstOption === 'CUSTOM' ? (data.cessRate ?? null) : null,
    isArchived: false,
  });
  return { row, created: true };
}

const EDITABLE = [
  'name',
  'unit',
  'secondaryUnit',
  'conversionRate',
  'sellingPriceMinor',
  'purchasePriceMinor',
  'taxIncluded',
  'lowStockThreshold',
  'hsnCode',
  'gstOption',
  'gstRate',
  'cessRate',
  'sku',
  'category',
] as const;

/** Applies an edit. Opening stock, kind and current stock can never be changed here. */
export async function updateItem(
  repos: Repositories,
  businessId: string,
  id: string,
  body: unknown
) {
  assertSameBook(body, businessId);
  const current = await repos.inventory.findById(id, businessId);
  if (!current || current.isArchived) throw new InventoryError('Item not found', 404);
  const input = (body ?? {}) as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  for (const key of EDITABLE) if (key in input) patch[key] = input[key];

  // Validate the merged result so cross-field rules see the full item.
  const merged = { ...toItemDto(current), ...patch };
  const parsed = UpdateInventoryItemSchema.safeParse(merged);
  if (!parsed.success) throw validation(parsed.error);
  const d = parsed.data;
  if (!d.secondaryUnit) patch.conversionRate = null;
  if ('secondaryUnit' in patch && !d.secondaryUnit) patch.secondaryUnit = null;
  if (!d.gstOption || d.gstOption === 'EXEMPT')
    Object.assign(patch, { gstRate: null, cessRate: null });
  if (d.gstOption === 'RATE') patch.cessRate = null;
  if (typeof patch.name === 'string') patch.name = patch.name.trim();
  if (typeof patch.hsnCode === 'string') patch.hsnCode = patch.hsnCode.replace(/\s/g, '') || null;

  const row = await repos.inventory.updateItem(id, businessId, patch);
  return row!;
}

export async function archiveItem(repos: Repositories, businessId: string, id: string) {
  const current = await repos.inventory.findById(id, businessId);
  if (!current) throw new InventoryError('Item not found', 404);
  if (current.isArchived) return current;
  return (await repos.inventory.updateItem(id, businessId, { isArchived: true }))!;
}

export async function recordMovement(
  repos: Repositories,
  businessId: string,
  userId: string,
  body: unknown
) {
  assertSameBook(body, businessId);
  const parsed = RecordStockMovementSchema.safeParse(body);
  if (!parsed.success) throw validation(parsed.error);
  const data = parsed.data;
  const item = await repos.inventory.findById(data.itemId, businessId);
  if (!item) throw new InventoryError('Item not found', 404);
  if (item.kind === 'SERVICE') throw new InventoryError('Services do not track stock', 400);

  const movement = await repos.inventory.recordMovement({
    id: data.id,
    businessId,
    itemId: data.itemId,
    movementType: data.movementType,
    quantityChange: data.quantityChange,
    quantity: data.quantity ?? Math.abs(data.quantityChange),
    unit: data.unit ?? item.unit,
    rateMinor: data.rateMinor ?? null,
    reason: data.reason,
    referenceId: data.referenceId ?? null,
    occurredAt: new Date(data.occurredAt),
    createdByUserId: userId,
  });
  return movement;
}
