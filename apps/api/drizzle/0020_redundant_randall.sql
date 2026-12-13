CREATE TABLE "program_change_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"current_program_id" uuid NOT NULL,
	"requested_program_id" uuid NOT NULL,
	"target_exam_date" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by_user_id" uuid,
	"rejection_reason" text
);
--> statement-breakpoint
ALTER TABLE "program_change_requests" ADD CONSTRAINT "program_change_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_change_requests" ADD CONSTRAINT "program_change_requests_current_program_id_programs_id_fk" FOREIGN KEY ("current_program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_change_requests" ADD CONSTRAINT "program_change_requests_requested_program_id_programs_id_fk" FOREIGN KEY ("requested_program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_change_requests" ADD CONSTRAINT "program_change_requests_decided_by_user_id_users_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "program_change_requests_user_status_idx" ON "program_change_requests" USING btree ("user_id","status");