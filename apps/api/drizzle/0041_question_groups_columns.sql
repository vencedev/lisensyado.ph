ALTER TABLE "questions" ADD COLUMN "group_key" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "group_order" integer;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "group_json" jsonb;