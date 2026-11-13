import { eq, and, desc } from 'drizzle-orm';
import { TallyLakeDb } from '../client';
import { payments, paymentAllocations } from '../schema/payment';

export interface IPaymentRepository {
  findById(id: string, businessId: string): Promise<typeof payments.$inferSelect | null>;
  listByCustomer(
    customerId: string,
    businessId: string
  ): Promise<Array<typeof payments.$inferSelect>>;
  listAllocationsByPayment(
    paymentId: string,
    businessId: string
  ): Promise<Array<typeof paymentAllocations.$inferSelect>>;
  create(data: typeof payments.$inferInsert): Promise<typeof payments.$inferSelect>;
  createAllocations(
    paymentId: string,
    businessId: string,
    allocations: Array<{
      id?: string;
      subCustomerId: string;
      amountMinor: number;
      allocatedByUserId?: string | null;
    }>
  ): Promise<Array<typeof paymentAllocations.$inferSelect>>;
}

export class DrizzlePaymentRepository implements IPaymentRepository {
  constructor(private db: TallyLakeDb) {}

  async findById(id: string, businessId: string) {
    const result = await this.db
      .select()
      .from(payments)
      .where(and(eq(payments.id, id), eq(payments.businessId, businessId)))
      .limit(1);
    return result[0] ?? null;
  }

  async listByCustomer(customerId: string, businessId: string) {
    return this.db
      .select()
      .from(payments)
      .where(and(eq(payments.customerId, customerId), eq(payments.businessId, businessId)))
      .orderBy(desc(payments.paymentDate));
  }

  async listAllocationsByPayment(paymentId: string, businessId: string) {
    return this.db
      .select()
      .from(paymentAllocations)
      .where(
        and(
          eq(paymentAllocations.paymentId, paymentId),
          eq(paymentAllocations.businessId, businessId)
        )
      );
  }

  async create(data: typeof payments.$inferInsert) {
    const result = await this.db.insert(payments).values(data).returning();
    return result[0]!;
  }

  async createAllocations(
    paymentId: string,
    businessId: string,
    allocations: Array<{
      id?: string;
      subCustomerId: string;
      amountMinor: number;
      allocatedByUserId?: string | null;
    }>
  ) {
    const payment = await this.findById(paymentId, businessId);
    if (!payment) {
      throw new Error(`Payment with id ${paymentId} not found.`);
    }

    const totalToAllocate = allocations.reduce((sum, a) => sum + a.amountMinor, 0);
    if (totalToAllocate > payment.unallocatedAmountMinor) {
      throw new Error(
        `Total allocation (${totalToAllocate}) exceeds remaining unallocated amount (${payment.unallocatedAmountMinor}).`
      );
    }

    const insertedAllocations = await this.db
      .insert(paymentAllocations)
      .values(
        allocations.map((a) => ({
          id: a.id || crypto.randomUUID(),
          paymentId,
          businessId,
          subCustomerId: a.subCustomerId,
          amountMinor: a.amountMinor,
          allocatedByUserId: a.allocatedByUserId,
        }))
      )
      .returning();

    // Reduce unallocated amount on payment
    await this.db
      .update(payments)
      .set({
        unallocatedAmountMinor: payment.unallocatedAmountMinor - totalToAllocate,
        updatedAt: new Date(),
      })
      .where(and(eq(payments.id, paymentId), eq(payments.businessId, businessId)));

    return insertedAllocations;
  }
}
