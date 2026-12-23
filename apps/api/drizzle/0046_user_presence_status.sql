ALTER TABLE "users" ADD COLUMN "presence_mode" text DEFAULT 'online' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_active_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_presence_mode_check" CHECK ("users"."presence_mode" IN ('online', 'focus', 'break', 'offline'));