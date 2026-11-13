import { eq, and, desc, asc } from 'drizzle-orm';
import { TallyLakeDb } from '../client';
import { ledgerEntries } from '../schema/ledger';

export interface ILedgerRepository {
  findById(id: string, businessId: string): Promise<typeof ledgerEntries.$inferSelect | null>;
  listByCustomer(
    customerId: string,
    businessId: string
  ): Promise<Array<typeof ledgerEntries.$inferSelect>>;
  listByBusiness(
    businessId: string,
    limit?: number
  ): Promise<Array<typeof ledgerEntries.$inferSelect>>;
  create(data: typeof ledgerEntries.$inferInsert): Promise<typeof ledgerEntries.$inferSelect>;
  reverse(
    entryId: string,
    businessId: string,
    reason: string
  ): Promise<typeof ledgerEntries.$inferSelect>;
}

export class DrizzleLedgerRepository implements ILedgerRepository {
  constructor(private db: TallyLakeDb) {}

  async findById(id: string, businessId: string) {
    const result = await this.db
      .select()
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.id, id), eq(ledgerEntries.businessId, businessId)))
      .limit(1);
    return result[0] ?? null;
  }

  async listByCustomer(customerId: string, businessId: string) {
    return this.db
      .select()
      .from(ledgerEntries)
      .where(
        and(eq(ledgerEntries.customerId, customerId), eq(ledgerEntries.businessId, businessId))
      )
      .orderBy(asc(ledgerEntries.occurredAt));
  }

  async listByBusiness(businessId: string, limit: number = 100) {
    return this.db
      .select()
      .from(ledgerEntries)
      .where(eq(ledgerEntries.businessId, businessId))
      .orderBy(desc(ledgerEntries.occurredAt))
      .limit(limit);
  }

  async create(data: typeof ledgerEntries.$inferInsert) {
    const result = await this.db.insert(ledgerEntries).values(data).returning();
    return result[0]!;
  }

  async reverse(entryId: string, businessId: string, reason: string) {
    const original = await this.findById(entryId, businessId);
    if (!original) {
      throw new Error(`Entry with id ${entryId} not found.`);
    }

    // Mark original as reversed
    await this.db
      .update(ledgerEntries)
      .set({
        status: 'REVERSED',
        reversalReason: reason,
        updatedAt: new Date(),
      })
      .where(and(eq(ledgerEntries.id, entryId), eq(ledgerEntries.businessId, businessId)));

    return (await this.findById(entryId, businessId))!;
  }
}
