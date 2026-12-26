CREATE TABLE "question_of_day_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"answered_date" text NOT NULL,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"correct" boolean NOT NULL
);
--> statement-breakpoint
ALTER TABLE "program_xp_rewards" DROP CONSTRAINT "program_xp_rewards_nonnegative";--> statement-breakpoint
ALTER TABLE "program_xp_rewards" ADD COLUMN "question_of_day" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "question_of_day_attempts" ADD CONSTRAINT "question_of_day_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_of_day_attempts" ADD CONSTRAINT "question_of_day_attempts_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_of_day_attempts" ADD CONSTRAINT "question_of_day_attempts_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "question_of_day_attempts_user_date_idx" ON "question_of_day_attempts" USING btree ("user_id","answered_date");--> statement-breakpoint
CREATE INDEX "question_of_day_attempts_season_xp_idx" ON "question_of_day_attempts" USING btree ("program_id","user_id","answered_at") WHERE "question_of_day_attempts"."correct" = true;--> statement-breakpoint
ALTER TABLE "program_xp_rewards" ADD CONSTRAINT "program_xp_rewards_nonnegative" CHECK ("program_xp_rewards"."lesson" >= 0 AND "program_xp_rewards"."flashcard" >= 0 AND "program_xp_rewards"."checkin" >= 0 AND "program_xp_rewards"."per_correct" >= 0 AND "program_xp_rewards"."question_of_day" >= 0);