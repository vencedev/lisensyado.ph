CREATE TABLE "program_xp_rewards" (
	"program_id" uuid PRIMARY KEY NOT NULL,
	"lesson" integer NOT NULL,
	"flashcard" integer NOT NULL,
	"checkin" integer NOT NULL,
	"per_correct" integer NOT NULL,
	CONSTRAINT "program_xp_rewards_nonnegative" CHECK ("program_xp_rewards"."lesson" >= 0 AND "program_xp_rewards"."flashcard" >= 0 AND "program_xp_rewards"."checkin" >= 0 AND "program_xp_rewards"."per_correct" >= 0)
);
--> statement-breakpoint
ALTER TABLE "program_xp_rewards" ADD CONSTRAINT "program_xp_rewards_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "learning_trail_perfected_idx" ON "learning_trail_events" USING btree ("user_id","created_at","lesson_id") WHERE "learning_trail_events"."event_type" = 'practice_perfected';