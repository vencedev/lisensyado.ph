CREATE TABLE "staff_role_programs" (
	"staff_role_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "staff_roles" ADD COLUMN "program_scope" text DEFAULT 'all' NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_role_programs" ADD CONSTRAINT "staff_role_programs_staff_role_id_staff_roles_id_fk" FOREIGN KEY ("staff_role_id") REFERENCES "public"."staff_roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_role_programs" ADD CONSTRAINT "staff_role_programs_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "staff_role_programs_role_program_idx" ON "staff_role_programs" USING btree ("staff_role_id","program_id");--> statement-breakpoint
CREATE INDEX "staff_role_programs_program_role_idx" ON "staff_role_programs" USING btree ("program_id","staff_role_id");--> statement-breakpoint
ALTER TABLE "staff_roles" ADD CONSTRAINT "staff_roles_program_scope_check" CHECK ("staff_roles"."program_scope" IN ('all', 'selected'));