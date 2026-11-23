import type { SQLiteDatabase } from 'expo-sqlite';
import type {
  CreateInventoryItemInput,
  InventoryItem,
  StockMovement,
  StockMovementType,
  UpdateInventoryItemInput,
} from '@tally-lake/contracts';
import { roundQty } from '@tally-lake/core';
import { getLocalDb, enqueueOutbox } from './sqlite';
import { generateUUID } from '../utils/uuid';

export type PhotoStatus = 'PENDING_UPLOAD' | 'PENDING_DELETE' | 'SYNCED' | null;

export interface LocalItem extends InventoryItem {
  photoUri: string | null;
  photoLocalKey: string | null;
  photoStatus: PhotoStatus;
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export function rowToItem(r: any): LocalItem {
  return {
    id: r.id,
    businessId: r.business_id,
    kind: r.kind === 'SERVICE' ? 'SERVICE' : 'PRODUCT',
    name: r.name,
    sku: r.sku ?? null,
    category: r.category ?? null,
    unit: r.unit || 'NOS',
    secondaryUnit: r.secondary_unit ?? null,
    conversionRate: num(r.conversion_rate),
    sellingPriceMinor: Number(r.selling_price_minor ?? 0),
    purchasePriceMinor: Number(r.purchase_price_minor ?? 0),
    taxIncluded: r.tax_included === null || r.tax_included === undefined ? true : !!r.tax_included,
    openingStock: Number(r.opening_stock ?? 0),
    openingStockDate: r.opening_stock_date ?? null,
    currentStock: Number(r.current_stock ?? 0),
    lowStockThreshold: num(r.low_stock_threshold),
    hsnCode: r.hsn_code ?? null,
    gstOption: r.gst_option ?? null,
    gstRate: num(r.gst_rate),
    cessRate: num(r.cess_rate),
    photoKey: r.photo_key ?? null,
    isArchived: !!r.is_archived,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    photoUri: r.photo_uri ?? null,
    photoLocalKey: r.photo_local_key ?? null,
    photoStatus: r.photo_status ?? null,
  };
}

export function rowToMovement(r: any): StockMovement {
  return {
    id: r.id,
    businessId: r.business_id,
    itemId: r.item_id,
    movementType: r.movement_type,
    quantityChange: Number(r.quantity_change),
    quantity: num(r.quantity),
    unit: r.unit ?? null,
    rateMinor: num(r.rate_minor),
    reason: r.reason ?? '',
    referenceId: r.reference_id ?? null,
    occurredAt: r.occurred_at,
    createdByUserId: r.created_by_user_id ?? null,
    createdAt: r.created_at,
  };
}

/* ---------------------------------------------------------------- reads */

export async function listItems(businessId: string, kind?: 'PRODUCT' | 'SERVICE') {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM inventory_items WHERE business_id = ? AND is_archived = 0
       AND (? IS NULL OR COALESCE(kind, 'PRODUCT') = ?)
     ORDER BY name COLLATE NOCASE ASC`,
    [businessId, kind ?? null, kind ?? null]
  );
  return rows.map(rowToItem);
}

export async function getItem(id: string): Promise<LocalItem | null> {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<any>(`SELECT * FROM inventory_items WHERE id = ?`, [id]);
  return row ? rowToItem(row) : null;
}

export async function listMovements(itemId: string): Promise<StockMovement[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM stock_movements WHERE item_id = ? ORDER BY occurred_at ASC, created_at ASC`,
    [itemId]
  );
  return rows.map(rowToMovement);
}

/** All movements of a book grouped by item id (for list metrics and reports). */
export async function listMovementsByBusiness(businessId: string) {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM stock_movements WHERE business_id = ? ORDER BY occurred_at ASC, created_at ASC`,
    [businessId]
  );
  const byItem = new Map<string, StockMovement[]>();
  for (const r of rows) {
    const m = rowToMovement(r);
    byItem.set(m.itemId, [...(byItem.get(m.itemId) ?? []), m]);
  }
  return byItem;
}

/** Another active item with the same name (case-insensitive) in this book and kind. */
export async function findDuplicateName(
  businessId: string,
  kind: 'PRODUCT' | 'SERVICE',
  name: string,
  excludeId?: string
): Promise<boolean> {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<any>(
    `SELECT id FROM inventory_items WHERE business_id = ? AND is_archived = 0
       AND COALESCE(kind, 'PRODUCT') = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?)) AND id != ? LIMIT 1`,
    [businessId, kind, name, excludeId ?? '']
  );
  return !!row;
}

/** Recomputes cached current stock = opening + sum of movements. */
export async function recomputeCurrentStock(db: SQLiteDatabase, itemId: string): Promise<number> {
  const row = await db.getFirstAsync<{ opening: number; moved: number }>(
    `SELECT i.opening_stock AS opening,
            COALESCE((SELECT SUM(quantity_change) FROM stock_movements WHERE item_id = i.id), 0) AS moved
     FROM inventory_items i WHERE i.id = ?`,
    [itemId]
  );
  const stock = roundQty(Number(row?.opening ?? 0) + Number(row?.moved ?? 0));
  await db.runAsync(`UPDATE inventory_items SET current_stock = ? WHERE id = ?`, [stock, itemId]);
  return stock;
}

/* --------------------------------------------------------------- writes */

export interface NewItemInput extends Omit<CreateInventoryItemInput, 'id'> {
  businessId: string;
  photoUri?: string | null;
}

export async function createItemLocal(input: NewItemInput): Promise<LocalItem> {
  const db = await getLocalDb();
  const id = generateUUID();
  const now = new Date().toISOString();
  const isService = input.kind === 'SERVICE';
  const payload: CreateInventoryItemInput = {
    id,
    businessId: input.businessId,
    kind: input.kind,
    name: input.name.trim(),
    unit: input.unit,
    secondaryUnit: isService ? null : (input.secondaryUnit ?? null),
    conversionRate: isService || !input.secondaryUnit ? null : (input.conversionRate ?? null),
    sellingPriceMinor: input.sellingPriceMinor,
    purchasePriceMinor: isService ? 0 : input.purchasePriceMinor,
    taxIncluded: input.taxIncluded,
    openingStock: isService ? 0 : input.openingStock,
    openingStockDate: isService ? null : (input.openingStockDate ?? null),
    lowStockThreshold: isService ? null : (input.lowStockThreshold ?? null),
    hsnCode: input.hsnCode ?? null,
    gstOption: input.gstOption ?? null,
    gstRate: input.gstOption ? (input.gstRate ?? null) : null,
    cessRate: input.gstOption === 'CUSTOM' ? (input.cessRate ?? null) : null,
  };
  await db.runAsync(
    `INSERT INTO inventory_items (id, business_id, kind, name, unit, secondary_unit, conversion_rate,
       selling_price_minor, purchase_price_minor, tax_included, opening_stock, opening_stock_date,
       current_stock, low_stock_threshold, hsn_code, gst_option, gst_rate, cess_rate,
       photo_uri, photo_status, is_archived, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    [
      id,
      input.businessId,
      payload.kind,
      payload.name,
      payload.unit,
      payload.secondaryUnit ?? null,
      payload.conversionRate ?? null,
      payload.sellingPriceMinor,
      payload.purchasePriceMinor,
      payload.taxIncluded ? 1 : 0,
      payload.openingStock,
      payload.openingStockDate ?? null,
      payload.openingStock,
      payload.lowStockThreshold ?? null,
      payload.hsnCode ?? null,
      payload.gstOption ?? null,
      payload.gstRate ?? null,
      payload.cessRate ?? null,
      input.photoUri ?? null,
      input.photoUri ? 'PENDING_UPLOAD' : null,
      now,
      now,
    ]
  );
  await enqueueOutbox(
    'INVENTORY_ITEM',
    id,
    'INSERT',
    payload as unknown as Record<string, unknown>
  );
  return (await getItem(id))!;
}

const COLUMN_OF: Record<string, string> = {
  name: 'name',
  unit: 'unit',
  secondaryUnit: 'secondary_unit',
  conversionRate: 'conversion_rate',
  sellingPriceMinor: 'selling_price_minor',
  purchasePriceMinor: 'purchase_price_minor',
  taxIncluded: 'tax_included',
  lowStockThreshold: 'low_stock_threshold',
  hsnCode: 'hsn_code',
  gstOption: 'gst_option',
  gstRate: 'gst_rate',
  cessRate: 'cess_rate',
};

/** Edits every field except opening stock. */
export async function updateItemLocal(item: LocalItem, patch: UpdateInventoryItemInput) {
  const db = await getLocalDb();
  const sets: string[] = [];
  const values: (string | number | null)[] = [];
  const clean: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(COLUMN_OF)) {
    if (!(key in patch)) continue;
    let value = (patch as Record<string, unknown>)[key];
    if (key === 'name' && typeof value === 'string') value = value.trim();
    clean[key] = value ?? null;
    sets.push(`${column} = ?`);
    values.push(
      typeof value === 'boolean' ? (value ? 1 : 0) : ((value as string | number) ?? null)
    );
  }
  if (sets.length === 0) return item;
  const now = new Date().toISOString();
  await db.runAsync(`UPDATE inventory_items SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, [
    ...values,
    now,
    item.id,
  ]);
  await enqueueOutbox('INVENTORY_ITEM', item.id, 'UPDATE', {
    ...clean,
    businessId: item.businessId,
  });
  return (await getItem(item.id))!;
}

/** Removes the item from lists and reports everywhere (soft delete, synced). */
export async function archiveItemLocal(item: LocalItem): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`UPDATE inventory_items SET is_archived = 1, updated_at = ? WHERE id = ?`, [
    new Date().toISOString(),
    item.id,
  ]);
  await enqueueOutbox('INVENTORY_ITEM', item.id, 'DELETE', { businessId: item.businessId });
}

export interface NewMovementInput {
  item: LocalItem;
  movementType: Extract<StockMovementType, 'STOCK_IN' | 'STOCK_OUT'>;
  quantity: number; // as typed
  unit: string;
  quantityPrimary: number; // positive
  rateMinor: number;
  occurredAt: string;
  reason?: string;
  userId?: string | null;
}

export async function recordMovementLocal(input: NewMovementInput) {
  const db = await getLocalDb();
  const id = generateUUID();
  const now = new Date().toISOString();
  const sign = input.movementType === 'STOCK_IN' ? 1 : -1;
  const movement: StockMovement = {
    id,
    businessId: input.item.businessId,
    itemId: input.item.id,
    movementType: input.movementType,
    quantityChange: roundQty(sign * input.quantityPrimary),
    quantity: input.quantity,
    unit: input.unit,
    rateMinor: input.rateMinor,
    reason: (input.reason ?? '').trim(),
    referenceId: null,
    occurredAt: input.occurredAt,
    createdByUserId: input.userId ?? null,
    createdAt: now,
  };
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO stock_movements (id, business_id, item_id, movement_type, quantity_change, quantity,
         unit, rate_minor, reason, reference_id, occurred_at, created_by_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      [
        id,
        movement.businessId,
        movement.itemId,
        movement.movementType,
        movement.quantityChange,
        movement.quantity ?? null,
        movement.unit ?? null,
        movement.rateMinor ?? null,
        movement.reason,
        movement.occurredAt,
        movement.createdByUserId ?? null,
        now,
      ]
    );
    await recomputeCurrentStock(db, input.item.id);
    await db.runAsync(`UPDATE inventory_items SET updated_at = ? WHERE id = ?`, [
      now,
      input.item.id,
    ]);
  });
  const { createdByUserId: _omit, ...payload } = movement;
  await enqueueOutbox(
    'STOCK_MOVEMENT',
    id,
    'INSERT',
    payload as unknown as Record<string, unknown>
  );
  return movement;
}

/** Sets or clears the item photo locally; the upload/delete happens on next sync. */
export async function setItemPhotoLocal(itemId: string, uri: string | null): Promise<void> {
  const db = await getLocalDb();
  const item = await getItem(itemId);
  if (!item) return;
  const status: PhotoStatus = uri ? 'PENDING_UPLOAD' : item.photoKey ? 'PENDING_DELETE' : null;
  await db.runAsync(
    `UPDATE inventory_items SET photo_uri = ?, photo_local_key = NULL, photo_status = ?, updated_at = ? WHERE id = ?`,
    [uri, status, new Date().toISOString(), itemId]
  );
}

/** Services billed on invoices between two local dates (YYYY-MM-DD, inclusive). */
export async function getServiceSales(businessId: string, fromDate: string, toDate: string) {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<{ qty: number | null; amount: number | null }>(
    `SELECT SUM(ii.quantity) AS qty, SUM(ii.line_total_minor) AS amount
     FROM invoice_items ii
     JOIN invoices inv ON inv.id = ii.invoice_id
     JOIN inventory_items it ON it.id = ii.item_id
     WHERE inv.business_id = ? AND it.kind = 'SERVICE' AND COALESCE(inv.status, '') != 'CANCELLED'
       AND substr(inv.invoice_date, 1, 10) BETWEEN ? AND ?`,
    [businessId, fromDate, toDate]
  );
  return { count: roundQty(Number(row?.qty ?? 0)), amountMinor: Number(row?.amount ?? 0) };
}
