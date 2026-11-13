import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  timestamp,
  AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { businesses } from './business';

export const customers = pgTable('customers', {
  id: uuid('id').primaryKey(),
  businessId: uuid('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  name: varchar('name', { length: 200 }).notNull(),
  phone: varchar('phone', { length: 20 }),
  address: text('address'),
  email: varchar('email', { length: 255 }),
  notes: text('notes'),
  parentCustomerId: uuid('parent_customer_id').references((): AnyPgColumn => customers.id, {
    onDelete: 'set null',
  }),
  isArchived: boolean('is_archived').default(false).notNull(),
  version: integer('version').default(1).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
