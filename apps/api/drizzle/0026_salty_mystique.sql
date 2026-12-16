CREATE TABLE "study_plan_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"subject_code" text NOT NULL,
	"title" text NOT NULL,
	"item_type" text DEFAULT 'lesson' NOT NULL,
	"scheduled_date" text NOT NULL,
	"target_minutes" integer DEFAULT 45 NOT NULL,
	"completed_at" timestamp with time zone,
	"is_auto_generated" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"subject_code" text NOT NULL,
	"activity_type" text DEFAULT 'lesson' NOT NULL,
	"duration_minutes" integer NOT NULL,
	"notes" text,
	"started_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "study_subject_targets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"subject_code" text NOT NULL,
	"weekly_target_minutes" integer DEFAULT 180 NOT NULL,
	"target_mastery_pct" integer DEFAULT 80 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "exam_attempt_items" ADD COLUMN "explanation_snapshot" text;--> statement-breakpoint
ALTER TABLE "exam_attempt_items" ADD COLUMN "detailed_solution_snapshot_json" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "detailed_solution_json" text;--> statement-breakpoint
ALTER TABLE "study_plan_items" ADD CONSTRAINT "study_plan_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_plan_items" ADD CONSTRAINT "study_plan_items_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_subject_targets" ADD CONSTRAINT "study_subject_targets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_subject_targets" ADD CONSTRAINT "study_subject_targets_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "study_plan_items_user_program_date_idx" ON "study_plan_items" USING btree ("user_id","program_id","scheduled_date");--> statement-breakpoint
CREATE INDEX "study_sessions_user_program_completed_idx" ON "study_sessions" USING btree ("user_id","program_id","completed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "study_subject_targets_user_program_subject_idx" ON "study_subject_targets" USING btree ("user_id","program_id","subject_code");