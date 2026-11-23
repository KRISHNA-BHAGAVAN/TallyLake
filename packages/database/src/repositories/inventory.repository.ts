import { eq, and, desc, sql } from 'drizzle-orm';
import { TallyLakeDb } from '../client';
import { inventoryItems, stockMovements } from '../schema/inventory';

export type InventoryItemRow = typeof inventoryItems.$inferSelect;
export type StockMovementRow = typeof stockMovements.$inferSelect;
export type InventoryItemPatch = Partial<
  Omit<typeof inventoryItems.$inferInsert, 'id' | 'businessId' | 'openingStock' | 'createdAt'>
>;

export interface IInventoryRepository {
  findById(id: string, businessId: string): Promise<InventoryItemRow | null>;
  listByBusiness(businessId: string): Promise<InventoryItemRow[]>;
  createItem(data: typeof inventoryItems.$inferInsert): Promise<InventoryItemRow>;
  updateItem(
    id: string,
    businessId: string,
    patch: InventoryItemPatch
  ): Promise<InventoryItemRow | null>;
  /** Idempotent: re-sending the same movement id does not change stock twice. */
  recordMovement(data: typeof stockMovements.$inferInsert): Promise<StockMovementRow>;
  findMovement(id: string, businessId: string): Promise<StockMovementRow | null>;
  listMovementsByItem(itemId: string, businessId: string): Promise<StockMovementRow[]>;
}

export class DrizzleInventoryRepository implements IInventoryRepository {
  constructor(private db: TallyLakeDb) {}

  async findById(id: string, businessId: string) {
    const result = await this.db
      .select()
      .from(inventoryItems)
      .where(and(eq(inventoryItems.id, id), eq(inventoryItems.businessId, businessId)))
      .limit(1);
    return result[0] ?? null;
  }

  async listByBusiness(businessId: string) {
    return this.db
      .select()
      .from(inventoryItems)
      .where(and(eq(inventoryItems.businessId, businessId), eq(inventoryItems.isArchived, false)));
  }

  async createItem(data: typeof inventoryItems.$inferInsert) {
    const result = await this.db.insert(inventoryItems).values(data).returning();
    return result[0]!;
  }

  async updateItem(id: string, businessId: string, patch: InventoryItemPatch) {
    const result = await this.db
      .update(inventoryItems)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(inventoryItems.id, id), eq(inventoryItems.businessId, businessId)))
      .returning();
    return result[0] ?? null;
  }

  async findMovement(id: string, businessId: string) {
    const result = await this.db
      .select()
      .from(stockMovements)
      .where(and(eq(stockMovements.id, id), eq(stockMovements.businessId, businessId)))
      .limit(1);
    return result[0] ?? null;
  }

  async recordMovement(data: typeof stockMovements.$inferInsert) {
    const item = await this.findById(data.itemId, data.businessId);
    if (!item) throw new Error(`Inventory item ${data.itemId} not found.`);

    const existing = await this.findMovement(data.id, data.businessId);
    if (existing) return existing;

    const inserted = await this.db
      .insert(stockMovements)
      .values(data)
      .onConflictDoNothing({ target: stockMovements.id })
      .returning();
    const movement = inserted[0];
    if (!movement) return (await this.findMovement(data.id, data.businessId))!;

    // Atomic increment so concurrent pushes never lose an update.
    await this.db
      .update(inventoryItems)
      .set({
        currentStock: sql`round((${inventoryItems.currentStock} + ${data.quantityChange})::numeric, 6)::double precision`,
        updatedAt: new Date(),
      })
      .where(
        and(eq(inventoryItems.id, data.itemId), eq(inventoryItems.businessId, data.businessId))
      );

    return movement;
  }

  async listMovementsByItem(itemId: string, businessId: string) {
    return this.db
      .select()
      .from(stockMovements)
      .where(and(eq(stockMovements.itemId, itemId), eq(stockMovements.businessId, businessId)))
      .orderBy(desc(stockMovements.occurredAt));
  }
}
