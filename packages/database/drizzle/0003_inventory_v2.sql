ALTER TABLE "inventory_items" ALTER COLUMN "unit" SET DEFAULT 'NOS';--> statement-breakpoint
ALTER TABLE "inventory_items" ALTER COLUMN "opening_stock" SET DATA TYPE double precision USING round("opening_stock"::numeric, 6)::double precision;--> statement-breakpoint
ALTER TABLE "inventory_items" ALTER COLUMN "current_stock" SET DATA TYPE double precision USING round("current_stock"::numeric, 6)::double precision;--> statement-breakpoint
ALTER TABLE "inventory_items" ALTER COLUMN "low_stock_threshold" SET DATA TYPE double precision USING round("low_stock_threshold"::numeric, 6)::double precision;--> statement-breakpoint
ALTER TABLE "inventory_items" ALTER COLUMN "low_stock_threshold" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "inventory_items" ALTER COLUMN "low_stock_threshold" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_movements" ALTER COLUMN "quantity_change" SET DATA TYPE double precision USING round("quantity_change"::numeric, 6)::double precision;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN IF NOT EXISTS "logo_key" varchar(300);--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "kind" varchar(10) DEFAULT 'PRODUCT' NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "secondary_unit" varchar(20);--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "conversion_rate" double precision;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "tax_included" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "opening_stock_date" varchar(10);--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "hsn_code" varchar(8);--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "gst_option" varchar(10);--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "gst_rate" double precision;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "cess_rate" double precision;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "photo_key" varchar(300);--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN IF NOT EXISTS "quantity" double precision;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN IF NOT EXISTS "unit" varchar(20);--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN IF NOT EXISTS "rate_minor" bigint;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_inventory_items_business" ON "inventory_items" USING btree ("business_id","is_archived");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_stock_movements_item" ON "stock_movements" USING btree ("item_id","occurred_at");