import { eq, and, gt, asc } from 'drizzle-orm';
import { TallyLakeDb } from '../client';
import { syncChangeLog, deviceSyncCursors } from '../schema/sync';

export interface ISyncRepository {
  appendChange(data: typeof syncChangeLog.$inferInsert): Promise<typeof syncChangeLog.$inferSelect>;
  pullChanges(
    businessId: string,
    sinceCursor: number,
    limit?: number
  ): Promise<Array<typeof syncChangeLog.$inferSelect>>;
  getDeviceCursor(deviceId: string, businessId: string): Promise<number>;
  updateDeviceCursor(deviceId: string, businessId: string, cursor: number): Promise<void>;
}

export class DrizzleSyncRepository implements ISyncRepository {
  constructor(private db: TallyLakeDb) {}

  async appendChange(data: typeof syncChangeLog.$inferInsert) {
    const result = await this.db.insert(syncChangeLog).values(data).returning();
    return result[0]!;
  }

  async pullChanges(businessId: string, sinceCursor: number, limit: number = 100) {
    return this.db
      .select()
      .from(syncChangeLog)
      .where(and(eq(syncChangeLog.businessId, businessId), gt(syncChangeLog.cursor, sinceCursor)))
      .orderBy(asc(syncChangeLog.cursor))
      .limit(limit);
  }

  async getDeviceCursor(deviceId: string, businessId: string) {
    const result = await this.db
      .select()
      .from(deviceSyncCursors)
      .where(
        and(eq(deviceSyncCursors.deviceId, deviceId), eq(deviceSyncCursors.businessId, businessId))
      )
      .limit(1);
    return result[0]?.lastCursor ?? 0;
  }

  async updateDeviceCursor(deviceId: string, businessId: string, cursor: number) {
    const existing = await this.db
      .select()
      .from(deviceSyncCursors)
      .where(
        and(eq(deviceSyncCursors.deviceId, deviceId), eq(deviceSyncCursors.businessId, businessId))
      )
      .limit(1);

    if (existing[0]) {
      await this.db
        .update(deviceSyncCursors)
        .set({ lastCursor: cursor, updatedAt: new Date() })
        .where(eq(deviceSyncCursors.id, existing[0].id));
    } else {
      await this.db.insert(deviceSyncCursors).values({
        id: crypto.randomUUID(),
        deviceId,
        businessId,
        lastCursor: cursor,
      });
    }
  }
}
