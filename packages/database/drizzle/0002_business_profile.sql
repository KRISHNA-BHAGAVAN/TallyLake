ALTER TABLE "businesses" ADD COLUMN "address_building" varchar(200);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "address_area" varchar(300);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "pincode" varchar(6);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "business_category" varchar(50);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "business_type" varchar(30);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "bank_account_holder" varchar(100);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "bank_account_number" varchar(18);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "bank_ifsc" varchar(11);--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "bank_name" varchar(100);