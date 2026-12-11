ALTER TABLE "auth_login_challenges" ADD COLUMN "email_code_hash" text;--> statement-breakpoint
ALTER TABLE "auth_login_challenges" ADD COLUMN "email_code_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "auth_login_challenges" ADD COLUMN "email_code_sends" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "auth_login_challenges" ADD COLUMN "email_code_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "auth_login_challenges" ADD COLUMN "email_code_sent_at" timestamp with time zone;