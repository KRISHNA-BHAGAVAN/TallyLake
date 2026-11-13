import { eq } from 'drizzle-orm';
import { TallyLakeDb } from '../client';
import { businesses } from '../schema/business';

export interface IBusinessRepository {
  findById(id: string): Promise<typeof businesses.$inferSelect | null>;
  create(data: typeof businesses.$inferInsert): Promise<typeof businesses.$inferSelect>;
  update(
    id: string,
    data: Partial<typeof businesses.$inferInsert>
  ): Promise<typeof businesses.$inferSelect>;
  incrementNextInvoiceNumber(id: string): Promise<number>;
}

export class DrizzleBusinessRepository implements IBusinessRepository {
  constructor(private db: TallyLakeDb) {}

  async findById(id: string) {
    const result = await this.db.select().from(businesses).where(eq(businesses.id, id)).limit(1);
    return result[0] ?? null;
  }

  async create(data: typeof businesses.$inferInsert) {
    const result = await this.db.insert(businesses).values(data).returning();
    return result[0]!;
  }

  async update(id: string, data: Partial<typeof businesses.$inferInsert>) {
    const result = await this.db
      .update(businesses)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(businesses.id, id))
      .returning();
    return result[0]!;
  }

  async incrementNextInvoiceNumber(id: string): Promise<number> {
    const b = await this.findById(id);
    const nextNum = b ? b.nextInvoiceNumber : 1;
    await this.db
      .update(businesses)
      .set({ nextInvoiceNumber: nextNum + 1, updatedAt: new Date() })
      .where(eq(businesses.id, id));
    return nextNum;
  }
}
