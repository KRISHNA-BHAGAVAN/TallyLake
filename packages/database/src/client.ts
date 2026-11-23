import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, PoolClient } from 'pg';
import * as schema from './schema';

export type TallyLakeDb = ReturnType<typeof createDbClient>;

export interface DatabaseConnectionOptions {
  connectionString: string;
  maxConnections?: number;
}

/**
 * Creates a provider-neutral Drizzle PostgreSQL client using the standard `pg` driver.
 * Works seamlessly with Cloudflare Hyperdrive connection strings, Neon, Supabase, or self-hosted Postgres.
 */
export function createDbClient(options: DatabaseConnectionOptions | Pool | PoolClient) {
  if (options instanceof Pool || ('query' in options && !('connectionString' in options))) {
    return drizzle(options as Pool, { schema });
  }

  const pool = new Pool({
    connectionString: (options as DatabaseConnectionOptions).connectionString,
    max: (options as DatabaseConnectionOptions).maxConnections ?? 1,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 1000,
    ssl:
      process.env.NODE_ENV === 'production' ||
      (options as DatabaseConnectionOptions).connectionString.includes('sslmode=require')
        ? { rejectUnauthorized: false }
        : false,
  });

  return drizzle(pool, { schema });
}
