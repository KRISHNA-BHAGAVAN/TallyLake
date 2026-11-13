import { pgTable, uuid, varchar, text, boolean, integer, timestamp } from 'drizzle-orm/pg-core';

export const businesses = pgTable('businesses', {
  id: uuid('id').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
  ownerName: varchar('owner_name', { length: 100 }).notNull(),
  phone: varchar('phone', { length: 20 }).notNull(),
  address: text('address').default('').notNull(),
  email: varchar('email', { length: 255 }),
  gstin: varchar('gstin', { length: 15 }),
  upiId: varchar('upi_id', { length: 100 }),
  defaultLanguage: varchar('default_language', { length: 5 }).default('en').notNull(),
  currency: varchar('currency', { length: 10 }).default('INR').notNull(),
  invoicePrefix: varchar('invoice_prefix', { length: 20 }).default('INV-').notNull(),
  nextInvoiceNumber: integer('next_invoice_number').default(1).notNull(),
  autoAllocatePayments: boolean('auto_allocate_payments').default(false).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
