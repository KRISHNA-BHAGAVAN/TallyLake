import {
  pgTable,
  uuid,
  varchar,
  bigint,
  boolean,
  doublePrecision,
  timestamp,
  index,
} from 'drizzle-orm/pg-core';
import { businesses } from './business';
import { users } from './auth';

export const inventoryItems = pgTable(
  'inventory_items',
  {
    id: uuid('id').primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    /** PRODUCT (stock tracked) or SERVICE. */
    kind: varchar('kind', { length: 10 }).default('PRODUCT').notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    sku: varchar('sku', { length: 50 }),
    category: varchar('category', { length: 100 }),
    /** Primary unit code, e.g. NOS, KGS. */
    unit: varchar('unit', { length: 50 }).default('NOS').notNull(),
    secondaryUnit: varchar('secondary_unit', { length: 20 }),
    /** Secondary units in one primary unit. */
    conversionRate: doublePrecision('conversion_rate'),
    purchasePriceMinor: bigint('purchase_price_minor', { mode: 'number' }).default(0).notNull(),
    sellingPriceMinor: bigint('selling_price_minor', { mode: 'number' }).default(0).notNull(),
    taxIncluded: boolean('tax_included').default(true).notNull(),
    openingStock: doublePrecision('opening_stock').default(0).notNull(),
    openingStockDate: varchar('opening_stock_date', { length: 10 }),
    currentStock: doublePrecision('current_stock').default(0).notNull(),
    lowStockThreshold: doublePrecision('low_stock_threshold'),
    /** HSN for products, SAC for services. */
    hsnCode: varchar('hsn_code', { length: 8 }),
    gstOption: varchar('gst_option', { length: 10 }),
    gstRate: doublePrecision('gst_rate'),
    cessRate: doublePrecision('cess_rate'),
    photoKey: varchar('photo_key', { length: 300 }),
    isArchived: boolean('is_archived').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    businessIdx: index('idx_inventory_items_business').on(t.businessId, t.isArchived),
  })
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid('id').primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    itemId: uuid('item_id')
      .references(() => inventoryItems.id, { onDelete: 'cascade' })
      .notNull(),
    movementType: varchar('movement_type', { length: 30 }).notNull(), // 'STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT', 'INVOICE_SALE', 'INVOICE_RETURN'
    /** Signed change in primary units. */
    quantityChange: doublePrecision('quantity_change').notNull(),
    /** Quantity and unit as entered. */
    quantity: doublePrecision('quantity'),
    unit: varchar('unit', { length: 20 }),
    /** Price per entered unit (paise). */
    rateMinor: bigint('rate_minor', { mode: 'number' }),
    reason: varchar('reason', { length: 250 }).default('').notNull(),
    referenceId: uuid('reference_id'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    createdByUserId: uuid('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    itemIdx: index('idx_stock_movements_item').on(t.itemId, t.occurredAt),
  })
);
