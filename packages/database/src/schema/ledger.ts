import {
  pgTable,
  uuid,
  varchar,
  text,
  bigint,
  date,
  timestamp,
  AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { businesses } from './business';
import { customers } from './customer';
import { users } from './auth';

export const ledgerEntries = pgTable('ledger_entries', {
  id: uuid('id').primaryKey(),
  businessId: uuid('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  customerId: uuid('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  entryType: varchar('entry_type', { length: 30 }).notNull(), // 'YOU_GAVE', 'YOU_GOT', 'OPENING_BALANCE', 'REVERSAL'
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  currency: varchar('currency', { length: 10 }).default('INR').notNull(),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  dueDate: date('due_date'),
  description: text('description').default('').notNull(),
  paymentMethod: varchar('payment_method', { length: 30 }),
  reference: varchar('reference', { length: 100 }),
  attachmentUri: text('attachment_uri'),
  status: varchar('status', { length: 20 }).default('POSTED').notNull(), // 'POSTED' | 'REVERSED'
  reversalOfId: uuid('reversal_of_id').references((): AnyPgColumn => ledgerEntries.id),
  reversalReason: varchar('reversal_reason', { length: 250 }),
  createdByUserId: uuid('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
