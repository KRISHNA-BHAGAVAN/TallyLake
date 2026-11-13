import { pgTable, uuid, varchar, bigint, boolean, real, timestamp } from 'drizzle-orm/pg-core';
import { businesses } from './business';
import { users } from './auth';

export const inventoryItems = pgTable('inventory_items', {
  id: uuid('id').primaryKey(),
  businessId: uuid('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  name: varchar('name', { length: 200 }).notNull(),
  sku: varchar('sku', { length: 50 }),
  category: varchar('category', { length: 100 }),
  unit: varchar('unit', { length: 50 }).default('piece').notNull(),
  purchasePriceMinor: bigint('purchase_price_minor', { mode: 'number' }).default(0).notNull(),
  sellingPriceMinor: bigint('selling_price_minor', { mode: 'number' }).default(0).notNull(),
  openingStock: real('opening_stock').default(0).notNull(),
  currentStock: real('current_stock').default(0).notNull(),
  lowStockThreshold: real('low_stock_threshold').default(5).notNull(),
  isArchived: boolean('is_archived').default(false).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const stockMovements = pgTable('stock_movements', {
  id: uuid('id').primaryKey(),
  businessId: uuid('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  itemId: uuid('item_id')
    .references(() => inventoryItems.id, { onDelete: 'cascade' })
    .notNull(),
  movementType: varchar('movement_type', { length: 30 }).notNull(), // 'STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT', 'INVOICE_SALE', 'INVOICE_RETURN'
  quantityChange: real('quantity_change').notNull(),
  reason: varchar('reason', { length: 250 }).default('').notNull(),
  referenceId: uuid('reference_id'),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  createdByUserId: uuid('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
