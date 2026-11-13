import { eq, and, isNull } from 'drizzle-orm';
import { TallyLakeDb } from '../client';
import { customers } from '../schema/customer';

export interface ICustomerRepository {
  findById(id: string, businessId: string): Promise<typeof customers.$inferSelect | null>;
  listByBusiness(businessId: string): Promise<Array<typeof customers.$inferSelect>>;
  listSubCustomers(
    parentCustomerId: string,
    businessId: string
  ): Promise<Array<typeof customers.$inferSelect>>;
  listTopLevelCustomers(businessId: string): Promise<Array<typeof customers.$inferSelect>>;
  create(data: typeof customers.$inferInsert): Promise<typeof customers.$inferSelect>;
  update(
    id: string,
    businessId: string,
    data: Partial<typeof customers.$inferInsert>
  ): Promise<typeof customers.$inferSelect>;
  setParent(
    id: string,
    businessId: string,
    newParentCustomerId: string | null
  ): Promise<typeof customers.$inferSelect>;
}

export class DrizzleCustomerRepository implements ICustomerRepository {
  constructor(private db: TallyLakeDb) {}

  async findById(id: string, businessId: string) {
    const result = await this.db
      .select()
      .from(customers)
      .where(and(eq(customers.id, id), eq(customers.businessId, businessId)))
      .limit(1);
    return result[0] ?? null;
  }

  async listByBusiness(businessId: string) {
    return this.db
      .select()
      .from(customers)
      .where(and(eq(customers.businessId, businessId), eq(customers.isArchived, false)));
  }

  async listSubCustomers(parentCustomerId: string, businessId: string) {
    return this.db
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.businessId, businessId),
          eq(customers.parentCustomerId, parentCustomerId),
          eq(customers.isArchived, false)
        )
      );
  }

  async listTopLevelCustomers(businessId: string) {
    return this.db
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.businessId, businessId),
          isNull(customers.parentCustomerId),
          eq(customers.isArchived, false)
        )
      );
  }

  async create(data: typeof customers.$inferInsert) {
    const result = await this.db.insert(customers).values(data).returning();
    return result[0]!;
  }

  async update(id: string, businessId: string, data: Partial<typeof customers.$inferInsert>) {
    const result = await this.db
      .update(customers)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(customers.id, id), eq(customers.businessId, businessId)))
      .returning();
    return result[0]!;
  }

  async setParent(id: string, businessId: string, newParentCustomerId: string | null) {
    const result = await this.db
      .update(customers)
      .set({
        parentCustomerId: newParentCustomerId,
        updatedAt: new Date(),
      })
      .where(and(eq(customers.id, id), eq(customers.businessId, businessId)))
      .returning();
    return result[0]!;
  }
}
