CREATE TABLE "learning_metric_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"snapshot_date" text NOT NULL,
	"subject_id" uuid,
	"engagement_metrics" jsonb NOT NULL,
	"coverage_metrics" jsonb NOT NULL,
	"mastery_metrics" jsonb NOT NULL,
	"readiness_score" integer,
	"confidence_level" text DEFAULT 'low' NOT NULL,
	"algorithm_version" text DEFAULT 'v1' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_metric_snapshots_confidence_check" CHECK ("learning_metric_snapshots"."confidence_level" IN ('low', 'medium', 'high')),
	CONSTRAINT "learning_metric_snapshots_readiness_check" CHECK ("learning_metric_snapshots"."readiness_score" IS NULL OR ("learning_metric_snapshots"."readiness_score" >= 0 AND "learning_metric_snapshots"."readiness_score" <= 100))
);
--> statement-breakpoint
CREATE TABLE "learning_recommendations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"recommendation_type" text NOT NULL,
	"reason_code" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"priority" integer DEFAULT 50 NOT NULL,
	"evidence_snapshot" jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"feedback" text,
	"feedback_note" text,
	"algorithm_version" text DEFAULT 'v1' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "learning_recommendations_type_check" CHECK ("learning_recommendations"."recommendation_type" IN ('lesson', 'flashcards', 'practice', 'diagnostic', 'mixed_exam')),
	CONSTRAINT "learning_recommendations_status_check" CHECK ("learning_recommendations"."status" IN ('active', 'dismissed', 'completed', 'expired')),
	CONSTRAINT "learning_recommendations_feedback_check" CHECK ("learning_recommendations"."feedback" IS NULL OR "learning_recommendations"."feedback" IN ('useful', 'not_useful'))
);
--> statement-breakpoint
CREATE TABLE "learning_time_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"program_id" uuid,
	"subject_id" uuid,
	"lesson_id" uuid,
	"activity_type" text DEFAULT 'lesson' NOT NULL,
	"activity_id" text,
	"status" text DEFAULT 'active' NOT NULL,
	"idempotency_key" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_heartbeat_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paused_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"active_seconds" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_time_sessions_activity_type_check" CHECK ("learning_time_sessions"."activity_type" IN ('lesson', 'practice', 'flashcards', 'review', 'other')),
	CONSTRAINT "learning_time_sessions_status_check" CHECK ("learning_time_sessions"."status" IN ('active', 'paused', 'completed', 'expired', 'abandoned')),
	CONSTRAINT "learning_time_sessions_active_seconds_check" CHECK ("learning_time_sessions"."active_seconds" >= 0)
);
--> statement-breakpoint
CREATE TABLE "study_session_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"client_event_id" text,
	"metadata" jsonb,
	CONSTRAINT "study_session_events_type_check" CHECK ("study_session_events"."event_type" IN ('started', 'heartbeat', 'paused', 'resumed', 'stopped', 'expired'))
);
--> statement-breakpoint
ALTER TABLE "learning_metric_snapshots" ADD CONSTRAINT "learning_metric_snapshots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_metric_snapshots" ADD CONSTRAINT "learning_metric_snapshots_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_metric_snapshots" ADD CONSTRAINT "learning_metric_snapshots_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_recommendations" ADD CONSTRAINT "learning_recommendations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_recommendations" ADD CONSTRAINT "learning_recommendations_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_time_sessions" ADD CONSTRAINT "learning_time_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_time_sessions" ADD CONSTRAINT "learning_time_sessions_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_time_sessions" ADD CONSTRAINT "learning_time_sessions_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_time_sessions" ADD CONSTRAINT "learning_time_sessions_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_session_events" ADD CONSTRAINT "study_session_events_session_id_learning_time_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."learning_time_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "learning_metric_snapshots_user_program_date_idx" ON "learning_metric_snapshots" USING btree ("user_id","program_id","snapshot_date");--> statement-breakpoint
CREATE INDEX "learning_metric_snapshots_user_prog_algo_date_idx" ON "learning_metric_snapshots" USING btree ("user_id","program_id","algorithm_version","snapshot_date");--> statement-breakpoint
CREATE INDEX "learning_recommendations_user_prog_status_prio_idx" ON "learning_recommendations" USING btree ("user_id","program_id","status","priority");--> statement-breakpoint
CREATE INDEX "learning_recommendations_dedupe_idx" ON "learning_recommendations" USING btree ("user_id","program_id","reason_code","target_id","status");--> statement-breakpoint
CREATE INDEX "learning_time_sessions_user_status_idx" ON "learning_time_sessions" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "learning_time_sessions_user_started_idx" ON "learning_time_sessions" USING btree ("user_id","started_at");--> statement-breakpoint
CREATE INDEX "learning_time_sessions_user_program_started_idx" ON "learning_time_sessions" USING btree ("user_id","program_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "learning_time_sessions_user_idempotency_idx" ON "learning_time_sessions" USING btree ("user_id","idempotency_key") WHERE "learning_time_sessions"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "study_session_events_session_occurred_idx" ON "study_session_events" USING btree ("session_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "study_session_events_session_client_event_idx" ON "study_session_events" USING btree ("session_id","client_event_id") WHERE "study_session_events"."client_event_id" IS NOT NULL;