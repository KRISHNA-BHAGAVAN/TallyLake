import { pgTable, uuid, serial, varchar, jsonb, integer, timestamp } from 'drizzle-orm/pg-core';
import { businesses } from './business';
import { devices } from './auth';

export const syncChangeLog = pgTable('sync_change_log', {
  id: uuid('id').primaryKey(),
  cursor: serial('cursor'),
  businessId: uuid('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  deviceId: uuid('device_id').notNull(),
  entityType: varchar('entity_type', { length: 50 }).notNull(),
  entityId: uuid('entity_id').notNull(),
  operation: varchar('operation', { length: 20 }).notNull(), // 'INSERT', 'UPDATE', 'DELETE'
  payload: jsonb('payload').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const deviceSyncCursors = pgTable('device_sync_cursors', {
  id: uuid('id').primaryKey(),
  deviceId: uuid('device_id')
    .references(() => devices.id, { onDelete: 'cascade' })
    .notNull(),
  businessId: uuid('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull(),
  lastCursor: integer('last_cursor').default(0).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
