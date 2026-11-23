import { eq, and, or, sql } from 'drizzle-orm';
import { TallyLakeDb } from '../client';
import { users, businessMembers, devices, invitations } from '../schema/auth';
import { businesses } from '../schema/business';

export type UserRow = typeof users.$inferSelect;

/** A user row read together with the database clock (`now()`). */
export interface FreshUser {
  user: UserRow;
  dbNow: Date;
}

export interface FailedLoginResult {
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  dbNow: Date;
}

export interface IUserRepository {
  /**
   * Finds a user by email or phone. Selects `now()` so Hyperdrive never serves
   * this from its query cache (auth reads must always be fresh).
   */
  findByIdentifier(identifier: string): Promise<FreshUser | null>;
  findById(id: string): Promise<UserRow | null>;
  createUser(data: typeof users.$inferInsert): Promise<UserRow>;
  updateUser(id: string, patch: Partial<typeof users.$inferInsert>): Promise<UserRow>;
  /** Sets a new password hash and clears any login lockout. */
  setPassword(userId: string, passwordHash: string): Promise<void>;
  /** Increments failed attempts; locks the account for lockSeconds once maxAttempts is reached. */
  recordFailedLogin(
    userId: string,
    maxAttempts: number,
    lockSeconds: number
  ): Promise<FailedLoginResult>;
  resetFailedLogins(userId: string): Promise<void>;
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
  findBusinessesByUserId(
    userId: string
  ): Promise<(typeof businesses.$inferSelect & { role: string })[]>;
  registerDevice(data: typeof devices.$inferInsert): Promise<typeof devices.$inferSelect>;
  findDevice(deviceId: string): Promise<typeof devices.$inferSelect | null>;
  touchDevice(deviceId: string): Promise<void>;
  revokeDevice(deviceId: string): Promise<void>;
}

const dbNowSql = sql<Date>`now()`.mapWith((v: unknown) => new Date(v as string | Date));

export class DrizzleUserRepository implements IUserRepository {
  constructor(private db: TallyLakeDb) {}

  async findByIdentifier(identifier: string) {
    const result = await this.db
      .select({ user: users, dbNow: dbNowSql })
      .from(users)
      .where(or(eq(users.email, identifier), eq(users.phone, identifier)))
      .limit(1);
    return result[0] ?? null;
  }

  async findById(id: string) {
    const result = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return result[0] ?? null;
  }

  async createUser(data: typeof users.$inferInsert) {
    const result = await this.db.insert(users).values(data).returning();
    return result[0]!;
  }

  async updateUser(id: string, patch: Partial<typeof users.$inferInsert>) {
    const result = await this.db
      .update(users)
      .set({ ...patch, updatedAt: sql`now()` })
      .where(eq(users.id, id))
      .returning();
    return result[0]!;
  }

  async setPassword(userId: string, passwordHash: string) {
    await this.db
      .update(users)
      .set({
        passwordHash,
        isVerified: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        updatedAt: sql`now()`,
      })
      .where(eq(users.id, userId));
  }

  async recordFailedLogin(userId: string, maxAttempts: number, lockSeconds: number) {
    const result = await this.db
      .update(users)
      .set({
        failedLoginAttempts: sql`CASE WHEN ${users.failedLoginAttempts} + 1 >= ${maxAttempts} THEN 0 ELSE ${users.failedLoginAttempts} + 1 END`,
        lockedUntil: sql`CASE WHEN ${users.failedLoginAttempts} + 1 >= ${maxAttempts} THEN now() + make_interval(secs => ${lockSeconds}) ELSE ${users.lockedUntil} END`,
      })
      .where(eq(users.id, userId))
      .returning({
        failedLoginAttempts: users.failedLoginAttempts,
        lockedUntil: users.lockedUntil,
        dbNow: dbNowSql,
      });
    return result[0]!;
  }

  async resetFailedLogins(userId: string) {
    await this.db
      .update(users)
      .set({ failedLoginAttempts: 0, lockedUntil: null })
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

  async findBusinessesByUserId(userId: string) {
    const members = await this.db
      .select({
        member: businessMembers,
        business: businesses,
      })
      .from(businessMembers)
      .innerJoin(businesses, eq(businessMembers.businessId, businesses.id))
      .where(eq(businessMembers.userId, userId));
    return members.map((m) => ({ ...m.business, role: m.member.role }));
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
