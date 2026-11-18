import {
  createDbClient,
  TallyLakeDb,
  DrizzleUserRepository,
  DrizzleBusinessRepository,
  DrizzleCustomerRepository,
  DrizzleLedgerRepository,
  DrizzlePaymentRepository,
  DrizzleInvoiceRepository,
  DrizzleInventoryRepository,
  DrizzleSyncRepository,
  DrizzleAttachmentRepository,
} from '@tally-lake/database';
import { Env, Repositories } from './types';

let cachedDb: TallyLakeDb | null = null;
let cachedConnectionString: string | null = null;

export function getDatabase(env: Env): { db: TallyLakeDb; repos: Repositories } {
  const connectionString =
    env.HYPERDRIVE?.connectionString ||
    env.DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/tallylake';

  if (!cachedDb || cachedConnectionString !== connectionString) {
    cachedDb = createDbClient({ connectionString });
    cachedConnectionString = connectionString;
  }

  const db = cachedDb;
  const repos: Repositories = {
    users: new DrizzleUserRepository(db),
    businesses: new DrizzleBusinessRepository(db),
    customers: new DrizzleCustomerRepository(db),
    ledger: new DrizzleLedgerRepository(db),
    payments: new DrizzlePaymentRepository(db),
    invoices: new DrizzleInvoiceRepository(db),
    inventory: new DrizzleInventoryRepository(db),
    sync: new DrizzleSyncRepository(db),
    attachments: new DrizzleAttachmentRepository(db),
  };

  return { db, repos };
}
