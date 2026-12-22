ALTER TABLE "practice_attempts" DROP CONSTRAINT "practice_attempts_source_type_check";--> statement-breakpoint
ALTER TABLE "practice_attempts" ADD COLUMN "timed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "practice_attempts" ADD COLUMN "duration_seconds" integer;--> statement-breakpoint
ALTER TABLE "practice_attempts" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "practice_attempts" ADD CONSTRAINT "practice_attempts_timer_check" CHECK (("practice_attempts"."timed" = false AND "practice_attempts"."duration_seconds" IS NULL AND "practice_attempts"."expires_at" IS NULL) OR ("practice_attempts"."timed" = true AND "practice_attempts"."duration_seconds" > 0 AND "practice_attempts"."expires_at" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "practice_attempts" ADD CONSTRAINT "practice_attempts_source_type_check" CHECK ("practice_attempts"."source_type" IN ('topic', 'lesson', 'diagnostic', 'random'));