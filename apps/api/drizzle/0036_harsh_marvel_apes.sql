ALTER TABLE "subscription_plans" ALTER COLUMN "qr_image_url" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_plans" ADD COLUMN "payment_link" text;