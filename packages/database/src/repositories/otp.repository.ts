import { and, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { TallyLakeDb } from '../client';
import { otpCodes } from '../schema/auth';

/** An unconsumed OTP row with expiry evaluated against the database clock. */
export interface OtpCandidate {
  id: string;
  codeHash: string;
  attempts: number;
  /** True once now() is past expiresAt + grace. Evaluated in SQL (no worker clock skew). */
  isExpired: boolean;
  /** Seconds since this code was sent (database clock). */
  ageSeconds: number;
  /** Seconds until this code expires (database clock, excluding grace). Never negative. */
  secondsLeft: number;
}

export interface CreateOtpInput {
  id: string;
  identifier: string;
  purpose: string;
  codeHash: string;
  ttlSeconds: number;
}

export interface IOtpRepository {
  create(input: CreateOtpInput): Promise<void>;
  /**
   * Unconsumed codes for identifier + purpose sent within lookbackSeconds, newest first.
   * Every query uses now(), so Hyperdrive never serves it from cache.
   */
  listRecent(
    identifier: string,
    purpose: string,
    graceSeconds: number,
    lookbackSeconds: number
  ): Promise<OtpCandidate[]>;
  incrementAttempts(ids: string[]): Promise<void>;
  /** Marks one code consumed. Returns false if it was already consumed (single use). */
  consume(id: string): Promise<boolean>;
  /** Consumes every outstanding code for identifier + purpose. */
  consumeAll(identifier: string, purpose: string): Promise<void>;
}

export class DrizzleOtpRepository implements IOtpRepository {
  constructor(private db: TallyLakeDb) {}

  async create(input: CreateOtpInput) {
    await this.db.insert(otpCodes).values({
      id: input.id,
      identifier: input.identifier,
      purpose: input.purpose,
      codeHash: input.codeHash,
      expiresAt: sql`now() + make_interval(secs => ${input.ttlSeconds})`,
      createdAt: sql`now()`,
    });
  }

  async listRecent(
    identifier: string,
    purpose: string,
    graceSeconds: number,
    lookbackSeconds: number
  ) {
    const rows = await this.db
      .select({
        id: otpCodes.id,
        codeHash: otpCodes.codeHash,
        attempts: otpCodes.attempts,
        isExpired: sql<boolean>`now() > ${otpCodes.expiresAt} + make_interval(secs => ${graceSeconds})`,
        ageSeconds: sql<number>`extract(epoch from now() - ${otpCodes.createdAt})`.mapWith(Number),
        secondsLeft:
          sql<number>`greatest(0, extract(epoch from ${otpCodes.expiresAt} - now()))`.mapWith(
            Number
          ),
      })
      .from(otpCodes)
      .where(
        and(
          eq(otpCodes.identifier, identifier),
          eq(otpCodes.purpose, purpose),
          isNull(otpCodes.consumedAt),
          gt(otpCodes.createdAt, sql`now() - make_interval(secs => ${lookbackSeconds})`)
        )
      )
      .orderBy(desc(otpCodes.createdAt))
      .limit(10);
    return rows;
  }

  async incrementAttempts(ids: string[]) {
    if (ids.length === 0) return;
    await this.db
      .update(otpCodes)
      .set({ attempts: sql`${otpCodes.attempts} + 1` })
      .where(inArray(otpCodes.id, ids));
  }

  async consume(id: string) {
    const result = await this.db
      .update(otpCodes)
      .set({ consumedAt: sql`now()` })
      .where(and(eq(otpCodes.id, id), isNull(otpCodes.consumedAt)))
      .returning({ id: otpCodes.id });
    return result.length > 0;
  }

  async consumeAll(identifier: string, purpose: string) {
    await this.db
      .update(otpCodes)
      .set({ consumedAt: sql`now()` })
      .where(
        and(
          eq(otpCodes.identifier, identifier),
          eq(otpCodes.purpose, purpose),
          isNull(otpCodes.consumedAt)
        )
      );
  }
}
