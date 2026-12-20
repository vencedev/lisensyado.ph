CREATE TABLE "study_planner_setups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"daily_minutes" integer DEFAULT 90 NOT NULL,
	"setup_completed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_planner_setups_daily_minutes_check" CHECK ("study_planner_setups"."daily_minutes" >= 30 AND "study_planner_setups"."daily_minutes" <= 600)
);
--> statement-breakpoint
ALTER TABLE "study_planner_setups" ADD CONSTRAINT "study_planner_setups_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_planner_setups" ADD CONSTRAINT "study_planner_setups_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "study_planner_setups_user_program_idx" ON "study_planner_setups" USING btree ("user_id","program_id");