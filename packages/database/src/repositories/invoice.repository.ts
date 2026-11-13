import { eq, and, desc } from 'drizzle-orm';
import { TallyLakeDb } from '../client';
import { invoices, invoiceItems } from '../schema/invoice';

export interface IInvoiceRepository {
  findById(id: string, businessId: string): Promise<typeof invoices.$inferSelect | null>;
  listByBusiness(businessId: string): Promise<Array<typeof invoices.$inferSelect>>;
  listItems(invoiceId: string): Promise<Array<typeof invoiceItems.$inferSelect>>;
  create(
    invoiceData: typeof invoices.$inferInsert,
    itemsData: Array<Omit<typeof invoiceItems.$inferInsert, 'invoiceId'>>
  ): Promise<typeof invoices.$inferSelect>;
  updateStatus(
    id: string,
    businessId: string,
    status: string
  ): Promise<typeof invoices.$inferSelect>;
}

export class DrizzleInvoiceRepository implements IInvoiceRepository {
  constructor(private db: TallyLakeDb) {}

  async findById(id: string, businessId: string) {
    const result = await this.db
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, id), eq(invoices.businessId, businessId)))
      .limit(1);
    return result[0] ?? null;
  }

  async listByBusiness(businessId: string) {
    return this.db
      .select()
      .from(invoices)
      .where(eq(invoices.businessId, businessId))
      .orderBy(desc(invoices.invoiceDate));
  }

  async listItems(invoiceId: string) {
    return this.db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, invoiceId));
  }

  async create(
    invoiceData: typeof invoices.$inferInsert,
    itemsData: Array<Omit<typeof invoiceItems.$inferInsert, 'invoiceId'>>
  ) {
    const createdInvoice = await this.db.insert(invoices).values(invoiceData).returning();
    const invoice = createdInvoice[0]!;

    if (itemsData.length > 0) {
      await this.db.insert(invoiceItems).values(
        itemsData.map((item) => ({
          ...item,
          invoiceId: invoice.id,
        }))
      );
    }

    return invoice;
  }

  async updateStatus(id: string, businessId: string, status: string) {
    const result = await this.db
      .update(invoices)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(invoices.id, id), eq(invoices.businessId, businessId)))
      .returning();
    return result[0]!;
  }
}
