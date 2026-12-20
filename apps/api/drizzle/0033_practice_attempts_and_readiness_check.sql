CREATE TABLE "practice_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid NOT NULL,
	"source_title" text NOT NULL,
	"requested_question_count" integer NOT NULL,
	"question_count" integer NOT NULL,
	"question_snapshot_json" jsonb NOT NULL,
	"answers_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"correct_count" integer,
	"score_percentage" integer,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	CONSTRAINT "practice_attempts_source_type_check" CHECK ("practice_attempts"."source_type" IN ('topic', 'lesson')),
	CONSTRAINT "practice_attempts_status_check" CHECK ("practice_attempts"."status" IN ('in_progress', 'submitted', 'abandoned')),
	CONSTRAINT "practice_attempts_counts_check" CHECK ("practice_attempts"."requested_question_count" > 0 AND "practice_attempts"."question_count" > 0)
);
--> statement-breakpoint
ALTER TABLE "exams" DROP CONSTRAINT "exams_exam_type_check";--> statement-breakpoint
ALTER TABLE "practice_attempts" ADD CONSTRAINT "practice_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_attempts" ADD CONSTRAINT "practice_attempts_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "practice_attempts_user_program_started_idx" ON "practice_attempts" USING btree ("user_id","program_id","started_at");--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_exam_type_check" CHECK ("exams"."exam_type" IN ('other', 'mock_board', 'evaluation', 'readiness_check'));