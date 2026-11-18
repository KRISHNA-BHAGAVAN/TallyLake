import { eq, and, asc } from 'drizzle-orm';
import { TallyLakeDb } from '../client';
import { attachments } from '../schema/attachment';

export interface IAttachmentRepository {
  findById(id: string, businessId: string): Promise<typeof attachments.$inferSelect | null>;
  findByFileKey(
    fileKey: string,
    businessId: string
  ): Promise<typeof attachments.$inferSelect | null>;
  listByEntity(
    entityId: string,
    businessId: string
  ): Promise<Array<typeof attachments.$inferSelect>>;
  create(data: typeof attachments.$inferInsert): Promise<typeof attachments.$inferSelect>;
  delete(id: string, businessId: string): Promise<typeof attachments.$inferSelect | null>;
}

export class DrizzleAttachmentRepository implements IAttachmentRepository {
  constructor(private db: TallyLakeDb) {}

  async findById(id: string, businessId: string) {
    const result = await this.db
      .select()
      .from(attachments)
      .where(and(eq(attachments.id, id), eq(attachments.businessId, businessId)))
      .limit(1);
    return result[0] ?? null;
  }

  async findByFileKey(fileKey: string, businessId: string) {
    const result = await this.db
      .select()
      .from(attachments)
      .where(and(eq(attachments.fileKey, fileKey), eq(attachments.businessId, businessId)))
      .limit(1);
    return result[0] ?? null;
  }

  async listByEntity(entityId: string, businessId: string) {
    return this.db
      .select()
      .from(attachments)
      .where(and(eq(attachments.entityId, entityId), eq(attachments.businessId, businessId)))
      .orderBy(asc(attachments.createdAt));
  }

  async create(data: typeof attachments.$inferInsert) {
    const result = await this.db.insert(attachments).values(data).returning();
    return result[0]!;
  }

  async delete(id: string, businessId: string) {
    const result = await this.db
      .delete(attachments)
      .where(and(eq(attachments.id, id), eq(attachments.businessId, businessId)))
      .returning();
    return result[0] ?? null;
  }
}
