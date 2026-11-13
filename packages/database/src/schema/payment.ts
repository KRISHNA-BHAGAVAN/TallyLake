import { pgTable, uuid, varchar, text, bigint, timestamp } from 'drizzle-orm/pg-core';
import { businesses } from './business';
import { customers } from './customer';
import { users } from './auth';

export const payments = pgTable('payments', {
  id: uuid('id').primaryKey(),
  businessId: uuid('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  customerId: uuid('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  unallocatedAmountMinor: bigint('unallocated_amount_minor', { mode: 'number' }).notNull(),
  paymentDate: timestamp('payment_date', { withTimezone: true }).notNull(),
  paymentMethod: varchar('payment_method', { length: 30 }).default('CASH').notNull(),
  reference: varchar('reference', { length: 100 }),
  notes: text('notes'),
  createdByUserId: uuid('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const paymentAllocations = pgTable('payment_allocations', {
  id: uuid('id').primaryKey(),
  paymentId: uuid('payment_id')
    .references(() => payments.id, { onDelete: 'cascade' })
    .notNull(),
  businessId: uuid('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  subCustomerId: uuid('sub_customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  allocatedByUserId: uuid('allocated_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
