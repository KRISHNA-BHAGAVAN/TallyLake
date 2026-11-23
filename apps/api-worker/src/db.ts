import {
  createDbClient,
  TallyLakeDb,
  DrizzleUserRepository,
  DrizzleOtpRepository,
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

export function getDatabase(env: Env): { db: TallyLakeDb; repos: Repositories } {
  const connectionString =
    env.HYPERDRIVE?.connectionString ||
    env.DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/tallylake';

  const db = createDbClient({ connectionString, maxConnections: 1 });
  const repos: Repositories = {
    users: new DrizzleUserRepository(db),
    otps: new DrizzleOtpRepository(db),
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
