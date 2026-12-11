DELETE FROM "auth_login_challenges";
--> statement-breakpoint
ALTER TABLE "auth_login_challenges"
  ADD COLUMN "pending_token_hash" text;
--> statement-breakpoint
ALTER TABLE "auth_login_challenges"
  ADD COLUMN "status" text DEFAULT 'pending' NOT NULL;
--> statement-breakpoint
ALTER TABLE "auth_login_challenges"
  DROP COLUMN "code_hash",
  DROP COLUMN "attempts";
--> statement-breakpoint
ALTER TABLE "auth_login_challenges"
  ALTER COLUMN "pending_token_hash" SET NOT NULL;