/**
 * In-memory IUserRepository / IOtpRepository / business repo for auth route tests.
 * A controllable clock stands in for the database `now()`.
 */
import type {
  CreateOtpInput,
  OtpCandidate,
} from '../../packages/database/src/repositories/otp.repository';

export class TestClock {
  constructor(public nowMs = Date.UTC(2026, 10, 21, 10, 0, 0)) {}
  advance(seconds: number) {
    this.nowMs += seconds * 1000;
  }
  now() {
    return new Date(this.nowMs);
  }
}

interface OtpRow extends CreateOtpInput {
  attempts: number;
  createdAtMs: number;
  expiresAtMs: number;
  consumedAtMs: number | null;
}

export class MemoryOtpRepository {
  rows: OtpRow[] = [];
  constructor(private clock: TestClock) {}

  async create(input: CreateOtpInput) {
    const t = this.clock.nowMs;
    this.rows.push({
      ...input,
      attempts: 0,
      createdAtMs: t,
      expiresAtMs: t + input.ttlSeconds * 1000,
      consumedAtMs: null,
    });
  }

  async listRecent(
    identifier: string,
    purpose: string,
    graceSeconds: number,
    lookbackSeconds: number
  ) {
    const t = this.clock.nowMs;
    return this.rows
      .filter(
        (r) =>
          r.identifier === identifier &&
          r.purpose === purpose &&
          r.consumedAtMs === null &&
          r.createdAtMs > t - lookbackSeconds * 1000
      )
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .map((r): OtpCandidate => ({
        id: r.id,
        codeHash: r.codeHash,
        attempts: r.attempts,
        isExpired: t > r.expiresAtMs + graceSeconds * 1000,
        ageSeconds: (t - r.createdAtMs) / 1000,
        secondsLeft: Math.max(0, (r.expiresAtMs - t) / 1000),
      }));
  }

  async incrementAttempts(ids: string[]) {
    for (const r of this.rows) if (ids.includes(r.id)) r.attempts++;
  }

  async consume(id: string) {
    const row = this.rows.find((r) => r.id === id && r.consumedAtMs === null);
    if (!row) return false;
    row.consumedAtMs = this.clock.nowMs;
    return true;
  }

  async consumeAll(identifier: string, purpose: string) {
    for (const r of this.rows) {
      if (r.identifier === identifier && r.purpose === purpose && r.consumedAtMs === null) {
        r.consumedAtMs = this.clock.nowMs;
      }
    }
  }
}

type AnyRow = Record<string, any>;

export class MemoryUserRepository {
  users: AnyRow[] = [];
  members: AnyRow[] = [];
  devices: AnyRow[] = [];
  constructor(
    private clock: TestClock,
    private businesses: MemoryBusinessRepository
  ) {}

  async findByIdentifier(identifier: string) {
    const user = this.users.find((u) => u.email === identifier || u.phone === identifier);
    return user ? { user: { ...user }, dbNow: this.clock.now() } : null;
  }
  async findById(id: string) {
    return this.users.find((u) => u.id === id) ?? null;
  }
  async createUser(data: AnyRow) {
    if (this.users.some((u) => u.phone === data.phone || (data.email && u.email === data.email))) {
      throw Object.assign(new Error('duplicate key'), { code: '23505' });
    }
    const row = {
      email: null,
      name: null,
      passwordHash: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
      isVerified: false,
      createdAt: this.clock.now(),
      updatedAt: this.clock.now(),
      ...data,
    };
    this.users.push(row);
    return { ...row };
  }
  async updateUser(id: string, patch: AnyRow) {
    const row = this.users.find((u) => u.id === id)!;
    Object.assign(row, patch, { updatedAt: this.clock.now() });
    return { ...row };
  }
  async setPassword(userId: string, passwordHash: string) {
    await this.updateUser(userId, {
      passwordHash,
      isVerified: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
    });
  }
  async recordFailedLogin(userId: string, maxAttempts: number, lockSeconds: number) {
    const row = this.users.find((u) => u.id === userId)!;
    const next = row.failedLoginAttempts + 1;
    if (next >= maxAttempts) {
      row.failedLoginAttempts = 0;
      row.lockedUntil = new Date(this.clock.nowMs + lockSeconds * 1000);
    } else {
      row.failedLoginAttempts = next;
    }
    return {
      failedLoginAttempts: row.failedLoginAttempts,
      lockedUntil: row.lockedUntil,
      dbNow: this.clock.now(),
    };
  }
  async resetFailedLogins(userId: string) {
    await this.updateUser(userId, { failedLoginAttempts: 0, lockedUntil: null });
  }
  async addMember(data: AnyRow) {
    this.members.push(data);
    return data;
  }
  async findMember(businessId: string, userId: string) {
    return this.members.find((m) => m.businessId === businessId && m.userId === userId) ?? null;
  }
  async findBusinessesByUserId(userId: string) {
    return this.members
      .filter((m) => m.userId === userId)
      .map((m) => ({ ...this.businesses.rows.find((b) => b.id === m.businessId)!, role: m.role }));
  }
  async registerDevice(data: AnyRow) {
    this.devices = this.devices
      .filter((d) => d.id !== data.id)
      .concat({ ...data, isRevoked: false });
    return data;
  }
  async findDevice(id: string) {
    return this.devices.find((d) => d.id === id) ?? null;
  }
  async touchDevice() {}
  async revokeDevice() {}
  async findInvitation() {
    return null;
  }
  async consumeInvitation() {}
  async createInvitation(data: AnyRow) {
    return data;
  }
}

export class MemoryBusinessRepository {
  rows: AnyRow[] = [];
  async create(data: AnyRow) {
    this.rows.push(data);
    return data;
  }
  async findById(id: string) {
    return this.rows.find((b) => b.id === id) ?? null;
  }
  async update(id: string, data: AnyRow) {
    const row = this.rows.find((b) => b.id === id)!;
    Object.assign(row, data, { updatedAt: new Date() });
    return { ...row };
  }
}

/** Mirrors DrizzleInventoryRepository semantics (idempotent movements, atomic stock). */
export class MemoryInventoryRepository {
  items: AnyRow[] = [];
  movements: AnyRow[] = [];
  async findById(id: string, businessId: string) {
    const row = this.items.find((i) => i.id === id && i.businessId === businessId);
    return row ? { ...row } : null;
  }
  async listByBusiness(businessId: string) {
    return this.items
      .filter((i) => i.businessId === businessId && !i.isArchived)
      .map((i) => ({ ...i }));
  }
  async createItem(data: AnyRow) {
    const now = new Date();
    const row = {
      sku: null,
      category: null,
      secondaryUnit: null,
      conversionRate: null,
      lowStockThreshold: null,
      hsnCode: null,
      gstOption: null,
      gstRate: null,
      cessRate: null,
      photoKey: null,
      openingStockDate: null,
      taxIncluded: true,
      kind: 'PRODUCT',
      isArchived: false,
      createdAt: now,
      updatedAt: now,
      ...data,
    };
    this.items.push(row);
    return { ...row };
  }
  async updateItem(id: string, businessId: string, patch: AnyRow) {
    const row = this.items.find((i) => i.id === id && i.businessId === businessId);
    if (!row) return null;
    Object.assign(row, patch, { updatedAt: new Date() });
    return { ...row };
  }
  async findMovement(id: string, businessId: string) {
    return this.movements.find((m) => m.id === id && m.businessId === businessId) ?? null;
  }
  async recordMovement(data: AnyRow) {
    const item = this.items.find((i) => i.id === data.itemId && i.businessId === data.businessId);
    if (!item) throw new Error(`Inventory item ${data.itemId} not found.`);
    const existing = await this.findMovement(data.id, data.businessId);
    if (existing) return existing;
    const row = { createdAt: new Date(), quantity: null, unit: null, rateMinor: null, ...data };
    this.movements.push(row);
    item.currentStock = Math.round((item.currentStock + data.quantityChange) * 1e6) / 1e6;
    return row;
  }
  async listMovementsByItem(itemId: string, businessId: string) {
    return this.movements.filter((m) => m.itemId === itemId && m.businessId === businessId);
  }
}

export class MemorySyncRepository {
  changes: AnyRow[] = [];
  async appendChange(data: AnyRow) {
    const row = { ...data, cursor: this.changes.length + 1, createdAt: new Date() };
    this.changes.push(row);
    return row;
  }
  async pullChanges(businessId: string, sinceCursor: number, limit = 100) {
    return this.changes
      .filter((c) => c.businessId === businessId && c.cursor > sinceCursor)
      .slice(0, limit);
  }
  async getDeviceCursor() {
    return 0;
  }
  async updateDeviceCursor() {}
}

export function createMemoryRepos(clock = new TestClock()) {
  const businesses = new MemoryBusinessRepository();
  const users = new MemoryUserRepository(clock, businesses);
  const otps = new MemoryOtpRepository(clock);
  const inventory = new MemoryInventoryRepository();
  const sync = new MemorySyncRepository();
  return { clock, users, otps, businesses, inventory, sync };
}
