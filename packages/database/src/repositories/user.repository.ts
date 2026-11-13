import { eq, and } from 'drizzle-orm';
import { TallyLakeDb } from '../client';
import { users, businessMembers, devices, invitations } from '../schema/auth';

export interface IUserRepository {
  findByPhone(phone: string): Promise<typeof users.$inferSelect | null>;
  findById(id: string): Promise<typeof users.$inferSelect | null>;
  create(data: typeof users.$inferInsert): Promise<typeof users.$inferSelect>;
  updateOtp(userId: string, otpHash: string, expiresAt: Date): Promise<void>;
  verifyUser(userId: string): Promise<void>;
  findInvitation(code: string): Promise<typeof invitations.$inferSelect | null>;
  consumeInvitation(id: string): Promise<void>;
  createInvitation(data: typeof invitations.$inferInsert): Promise<typeof invitations.$inferSelect>;
  findMember(
    businessId: string,
    userId: string
  ): Promise<typeof businessMembers.$inferSelect | null>;
  addMember(
    data: typeof businessMembers.$inferInsert
  ): Promise<typeof businessMembers.$inferSelect>;
  registerDevice(data: typeof devices.$inferInsert): Promise<typeof devices.$inferSelect>;
  findDevice(deviceId: string): Promise<typeof devices.$inferSelect | null>;
  touchDevice(deviceId: string): Promise<void>;
  revokeDevice(deviceId: string): Promise<void>;
}

export class DrizzleUserRepository implements IUserRepository {
  constructor(private db: TallyLakeDb) {}

  async findByPhone(phone: string) {
    const result = await this.db.select().from(users).where(eq(users.phone, phone)).limit(1);
    return result[0] ?? null;
  }

  async findById(id: string) {
    const result = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return result[0] ?? null;
  }

  async create(data: typeof users.$inferInsert) {
    const result = await this.db.insert(users).values(data).returning();
    return result[0]!;
  }

  async updateOtp(userId: string, otpHash: string, expiresAt: Date) {
    await this.db
      .update(users)
      .set({
        otpHash,
        otpExpiresAt: expiresAt,
        otpAttempts: 0,
        lastOtpSentAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
  }

  async verifyUser(userId: string) {
    await this.db
      .update(users)
      .set({
        isVerified: true,
        otpHash: null,
        otpExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
  }

  async findInvitation(code: string) {
    const result = await this.db
      .select()
      .from(invitations)
      .where(and(eq(invitations.code, code), eq(invitations.isUsed, false)))
      .limit(1);
    return result[0] ?? null;
  }

  async consumeInvitation(id: string) {
    await this.db.update(invitations).set({ isUsed: true }).where(eq(invitations.id, id));
  }

  async createInvitation(data: typeof invitations.$inferInsert) {
    const result = await this.db.insert(invitations).values(data).returning();
    return result[0]!;
  }

  async findMember(businessId: string, userId: string) {
    const result = await this.db
      .select()
      .from(businessMembers)
      .where(and(eq(businessMembers.businessId, businessId), eq(businessMembers.userId, userId)))
      .limit(1);
    return result[0] ?? null;
  }

  async addMember(data: typeof businessMembers.$inferInsert) {
    const result = await this.db.insert(businessMembers).values(data).returning();
    return result[0]!;
  }

  async registerDevice(data: typeof devices.$inferInsert) {
    const existing = await this.findDevice(data.id);
    if (existing) {
      const updated = await this.db
        .update(devices)
        .set({
          deviceName: data.deviceName,
          lastSeenAt: new Date(),
          isRevoked: false,
        })
        .where(eq(devices.id, data.id))
        .returning();
      return updated[0]!;
    }
    const result = await this.db.insert(devices).values(data).returning();
    return result[0]!;
  }

  async findDevice(deviceId: string) {
    const result = await this.db.select().from(devices).where(eq(devices.id, deviceId)).limit(1);
    return result[0] ?? null;
  }

  async touchDevice(deviceId: string) {
    await this.db.update(devices).set({ lastSeenAt: new Date() }).where(eq(devices.id, deviceId));
  }

  async revokeDevice(deviceId: string) {
    await this.db.update(devices).set({ isRevoked: true }).where(eq(devices.id, deviceId));
  }
}
