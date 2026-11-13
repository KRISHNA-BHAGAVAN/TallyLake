import {
  pgTable,
  uuid,
  varchar,
  text,
  bigint,
  boolean,
  date,
  real,
  timestamp,
} from 'drizzle-orm/pg-core';
import { businesses } from './business';
import { customers } from './customer';
import { users } from './auth';

export const invoices = pgTable('invoices', {
  id: uuid('id').primaryKey(),
  businessId: uuid('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  invoiceNumber: varchar('invoice_number', { length: 50 }).notNull(),
  customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  customerName: varchar('customer_name', { length: 200 }).notNull(),
  customerPhone: varchar('customer_phone', { length: 20 }),
  customerAddress: text('customer_address'),
  customerGstin: varchar('customer_gstin', { length: 15 }),
  invoiceDate: date('invoice_date').notNull(),
  dueDate: date('due_date'),
  isGst: boolean('is_gst').default(false).notNull(),
  subtotalMinor: bigint('subtotal_minor', { mode: 'number' }).notNull(),
  taxTotalMinor: bigint('tax_total_minor', { mode: 'number' }).default(0).notNull(),
  discountTotalMinor: bigint('discount_total_minor', { mode: 'number' }).default(0).notNull(),
  grandTotalMinor: bigint('grand_total_minor', { mode: 'number' }).notNull(),
  amountPaidMinor: bigint('amount_paid_minor', { mode: 'number' }).default(0).notNull(),
  status: varchar('status', { length: 30 }).default('ISSUED').notNull(),
  notes: text('notes'),
  terms: text('terms'),
  createdByUserId: uuid('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const invoiceItems = pgTable('invoice_items', {
  id: uuid('id').primaryKey(),
  invoiceId: uuid('invoice_id')
    .references(() => invoices.id, { onDelete: 'cascade' })
    .notNull(),
  itemId: uuid('item_id'),
  description: varchar('description', { length: 200 }).notNull(),
  quantity: real('quantity').notNull(),
  unit: varchar('unit', { length: 50 }).default('piece').notNull(),
  unitPriceMinor: bigint('unit_price_minor', { mode: 'number' }).notNull(),
  discountMinor: bigint('discount_minor', { mode: 'number' }).default(0).notNull(),
  taxRatePercent: real('tax_rate_percent').default(0).notNull(),
  taxAmountMinor: bigint('tax_amount_minor', { mode: 'number' }).default(0).notNull(),
  lineTotalMinor: bigint('line_total_minor', { mode: 'number' }).notNull(),
});
