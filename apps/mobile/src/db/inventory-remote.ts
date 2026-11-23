import type { SQLiteDatabase } from 'expo-sqlite';
import type { InventoryItem, StockMovement } from '@tally-lake/contracts';
import { getLocalDb } from './sqlite';
import { recomputeCurrentStock, rowToItem, type LocalItem } from './inventory-queries';

async function hasPendingMutation(db: SQLiteDatabase, entityId: string): Promise<boolean> {
  const row = await db.getFirstAsync<any>(
    `SELECT id FROM sync_outbox WHERE entity_id = ? AND sync_status = 'PENDING' LIMIT 1`,
    [entityId]
  );
  return !!row;
}

/**
 * Applies an item snapshot pulled from the cloud. Local unsynced edits win (they will be pushed
 * and re-broadcast). Local photo files are kept; a changed photoKey triggers a re-download.
 */
export async function applyRemoteItem(
  db: SQLiteDatabase,
  dto: InventoryItem,
  operation: 'INSERT' | 'UPDATE' | 'DELETE'
): Promise<void> {
  if (await hasPendingMutation(db, dto.id)) return;
  const archived = operation === 'DELETE' || dto.isArchived ? 1 : 0;
  await db.runAsync(
    `INSERT INTO inventory_items (id, business_id, kind, name, sku, category, unit, secondary_unit,
       conversion_rate, selling_price_minor, purchase_price_minor, tax_included, opening_stock,
       opening_stock_date, current_stock, low_stock_threshold, hsn_code, gst_option, gst_rate,
       cess_rate, photo_key, is_archived, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       kind = excluded.kind, name = excluded.name, sku = excluded.sku, category = excluded.category,
       unit = excluded.unit, secondary_unit = excluded.secondary_unit,
       conversion_rate = excluded.conversion_rate, selling_price_minor = excluded.selling_price_minor,
       purchase_price_minor = excluded.purchase_price_minor, tax_included = excluded.tax_included,
       opening_stock = excluded.opening_stock, opening_stock_date = excluded.opening_stock_date,
       low_stock_threshold = excluded.low_stock_threshold, hsn_code = excluded.hsn_code,
       gst_option = excluded.gst_option, gst_rate = excluded.gst_rate, cess_rate = excluded.cess_rate,
       photo_key = CASE WHEN inventory_items.photo_status IN ('PENDING_UPLOAD','PENDING_DELETE')
                        THEN inventory_items.photo_key ELSE excluded.photo_key END,
       is_archived = excluded.is_archived, updated_at = excluded.updated_at`,
    [
      dto.id,
      dto.businessId,
      dto.kind ?? 'PRODUCT',
      dto.name,
      dto.sku ?? null,
      dto.category ?? null,
      dto.unit,
      dto.secondaryUnit ?? null,
      dto.conversionRate ?? null,
      dto.sellingPriceMinor,
      dto.purchasePriceMinor,
      dto.taxIncluded === false ? 0 : 1,
      dto.openingStock,
      dto.openingStockDate ?? null,
      dto.openingStock,
      dto.lowStockThreshold ?? null,
      dto.hsnCode ?? null,
      dto.gstOption ?? null,
      dto.gstRate ?? null,
      dto.cessRate ?? null,
      dto.photoKey ?? null,
      archived,
      dto.createdAt,
      dto.updatedAt,
    ]
  );
  // Photo removed on another device: drop the local copy reference.
  if (!dto.photoKey) {
    await db.runAsync(
      `UPDATE inventory_items SET photo_uri = NULL, photo_local_key = NULL, photo_status = NULL
       WHERE id = ? AND photo_local_key IS NOT NULL AND COALESCE(photo_status, 'SYNCED') = 'SYNCED'`,
      [dto.id]
    );
  }
  await recomputeCurrentStock(db, dto.id);
}

/** Inserts a pulled movement once and refreshes the item's stock. */
export async function applyRemoteMovement(db: SQLiteDatabase, dto: StockMovement): Promise<void> {
  await db.runAsync(
    `INSERT OR IGNORE INTO stock_movements (id, business_id, item_id, movement_type, quantity_change,
       quantity, unit, rate_minor, reason, reference_id, occurred_at, created_by_user_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      dto.id,
      dto.businessId,
      dto.itemId,
      dto.movementType,
      dto.quantityChange,
      dto.quantity ?? null,
      dto.unit ?? null,
      dto.rateMinor ?? null,
      dto.reason ?? '',
      dto.referenceId ?? null,
      dto.occurredAt,
      dto.createdByUserId ?? null,
      dto.createdAt,
    ]
  );
  await recomputeCurrentStock(db, dto.itemId);
}

/* ------------------------------------------------------------ photo state */

export async function getItemsWithPendingPhoto(businessId: string): Promise<LocalItem[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM inventory_items WHERE business_id = ?
       AND photo_status IN ('PENDING_UPLOAD', 'PENDING_DELETE')`,
    [businessId]
  );
  return rows.map(rowToItem);
}

/** Items whose cloud photo is not on this device yet (or changed elsewhere). */
export async function getItemsNeedingPhotoDownload(businessId: string): Promise<LocalItem[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM inventory_items WHERE business_id = ? AND is_archived = 0
       AND photo_key IS NOT NULL AND COALESCE(photo_status, 'SYNCED') = 'SYNCED'
       AND (photo_uri IS NULL OR photo_local_key IS NULL OR photo_local_key != photo_key)`,
    [businessId]
  );
  return rows.map(rowToItem);
}

export async function markItemPhotoUploaded(itemId: string, key: string, uri: string) {
  const db = await getLocalDb();
  // Only settle if the user did not pick yet another photo meanwhile.
  await db.runAsync(
    `UPDATE inventory_items SET photo_key = ?, photo_local_key = ?, photo_status = 'SYNCED'
     WHERE id = ? AND photo_uri = ?`,
    [key, key, itemId, uri]
  );
}

export async function markItemPhotoDeleted(itemId: string) {
  const db = await getLocalDb();
  await db.runAsync(
    `UPDATE inventory_items SET photo_key = NULL, photo_local_key = NULL, photo_status = NULL
     WHERE id = ? AND photo_uri IS NULL`,
    [itemId]
  );
}

export async function markItemPhotoDownloaded(itemId: string, key: string, uri: string) {
  const db = await getLocalDb();
  await db.runAsync(
    `UPDATE inventory_items SET photo_uri = ?, photo_local_key = ?, photo_status = 'SYNCED'
     WHERE id = ? AND photo_key = ?`,
    [uri, key, itemId, key]
  );
}
