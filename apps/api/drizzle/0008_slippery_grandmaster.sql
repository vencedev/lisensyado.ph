CREATE TABLE "program_exam_seasons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid NOT NULL,
	"board_exam_date" text NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"created_by" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN "exam_type" text DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "program_exam_seasons" ADD CONSTRAINT "program_exam_seasons_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_exam_seasons" ADD CONSTRAINT "program_exam_seasons_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "program_exam_seasons_active_program_idx" ON "program_exam_seasons" USING btree ("program_id") WHERE "program_exam_seasons"."ends_at" IS NULL;--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_exam_type_check" CHECK ("exams"."exam_type" IN ('other', 'mock_board', 'evaluation'));