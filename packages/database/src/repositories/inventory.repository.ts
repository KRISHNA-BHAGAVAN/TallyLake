import { eq, and, desc } from 'drizzle-orm';
import { TallyLakeDb } from '../client';
import { inventoryItems, stockMovements } from '../schema/inventory';

export interface IInventoryRepository {
  findById(id: string, businessId: string): Promise<typeof inventoryItems.$inferSelect | null>;
  listByBusiness(businessId: string): Promise<Array<typeof inventoryItems.$inferSelect>>;
  createItem(data: typeof inventoryItems.$inferInsert): Promise<typeof inventoryItems.$inferSelect>;
  recordMovement(
    data: typeof stockMovements.$inferInsert
  ): Promise<typeof stockMovements.$inferSelect>;
  listMovementsByItem(
    itemId: string,
    businessId: string
  ): Promise<Array<typeof stockMovements.$inferSelect>>;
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

  async recordMovement(data: typeof stockMovements.$inferInsert) {
    const item = await this.findById(data.itemId, data.businessId);
    if (!item) {
      throw new Error(`Inventory item ${data.itemId} not found.`);
    }

    const createdMovement = await this.db.insert(stockMovements).values(data).returning();
    const movement = createdMovement[0]!;

    // Update current stock
    await this.db
      .update(inventoryItems)
      .set({
        currentStock: item.currentStock + data.quantityChange,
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
