ALTER TABLE "study_planner_setups" ADD COLUMN "study_method" text DEFAULT 'chop_suey' NOT NULL;--> statement-breakpoint
ALTER TABLE "study_planner_setups" ADD COLUMN "study_technique" text DEFAULT 'pomodoro' NOT NULL;--> statement-breakpoint
ALTER TABLE "study_planner_setups" ADD COLUMN "pomodoro_focus_minutes" integer DEFAULT 25 NOT NULL;--> statement-breakpoint
ALTER TABLE "study_planner_setups" ADD COLUMN "pomodoro_short_break_minutes" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "study_planner_setups" ADD COLUMN "pomodoro_long_break_minutes" integer DEFAULT 15 NOT NULL;--> statement-breakpoint
ALTER TABLE "study_planner_setups" ADD COLUMN "pomodoro_cycles_before_long_break" integer DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "study_planner_setups" ADD CONSTRAINT "study_planner_setups_study_method_check" CHECK ("study_planner_setups"."study_method" IN ('chop_suey', 'adobo'));--> statement-breakpoint
ALTER TABLE "study_planner_setups" ADD CONSTRAINT "study_planner_setups_study_technique_check" CHECK ("study_planner_setups"."study_technique" IN ('pomodoro', 'normal'));--> statement-breakpoint
ALTER TABLE "study_planner_setups" ADD CONSTRAINT "study_planner_setups_pomodoro_focus_check" CHECK ("study_planner_setups"."pomodoro_focus_minutes" >= 5 AND "study_planner_setups"."pomodoro_focus_minutes" <= 90);--> statement-breakpoint
ALTER TABLE "study_planner_setups" ADD CONSTRAINT "study_planner_setups_pomodoro_short_break_check" CHECK ("study_planner_setups"."pomodoro_short_break_minutes" >= 1 AND "study_planner_setups"."pomodoro_short_break_minutes" <= 30);--> statement-breakpoint
ALTER TABLE "study_planner_setups" ADD CONSTRAINT "study_planner_setups_pomodoro_long_break_check" CHECK ("study_planner_setups"."pomodoro_long_break_minutes" >= 5 AND "study_planner_setups"."pomodoro_long_break_minutes" <= 60);--> statement-breakpoint
ALTER TABLE "study_planner_setups" ADD CONSTRAINT "study_planner_setups_pomodoro_cycles_check" CHECK ("study_planner_setups"."pomodoro_cycles_before_long_break" >= 2 AND "study_planner_setups"."pomodoro_cycles_before_long_break" <= 10);