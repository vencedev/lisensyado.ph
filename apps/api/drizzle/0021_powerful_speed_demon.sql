CREATE TABLE "staff_role_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"staff_role_id" uuid,
	"target_user_id" uuid,
	"action" text NOT NULL,
	"before_json" jsonb,
	"after_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_role_capabilities" (
	"staff_role_id" uuid NOT NULL,
	"capability_key" text NOT NULL,
	"granted_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_role_layouts" (
	"staff_role_id" uuid PRIMARY KEY NOT NULL,
	"navigation_order" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	"activated_at" timestamp with time zone,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_roles_name_check" CHECK (length(trim("staff_roles"."name")) BETWEEN 2 AND 50 AND lower(trim("staff_roles"."name")) NOT IN ('admin', 'reviewee', 'instructor')),
	CONSTRAINT "staff_roles_status_check" CHECK ("staff_roles"."status" IN ('draft', 'active', 'retired'))
);
--> statement-breakpoint
CREATE TABLE "user_staff_roles" (
	"user_id" uuid NOT NULL,
	"staff_role_id" uuid NOT NULL,
	"assigned_by_user_id" uuid NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "staff_role_audit" ADD CONSTRAINT "staff_role_audit_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_role_audit" ADD CONSTRAINT "staff_role_audit_staff_role_id_staff_roles_id_fk" FOREIGN KEY ("staff_role_id") REFERENCES "public"."staff_roles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_role_audit" ADD CONSTRAINT "staff_role_audit_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_role_capabilities" ADD CONSTRAINT "staff_role_capabilities_staff_role_id_staff_roles_id_fk" FOREIGN KEY ("staff_role_id") REFERENCES "public"."staff_roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_role_capabilities" ADD CONSTRAINT "staff_role_capabilities_granted_by_user_id_users_id_fk" FOREIGN KEY ("granted_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_role_layouts" ADD CONSTRAINT "staff_role_layouts_staff_role_id_staff_roles_id_fk" FOREIGN KEY ("staff_role_id") REFERENCES "public"."staff_roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_role_layouts" ADD CONSTRAINT "staff_role_layouts_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_roles" ADD CONSTRAINT "staff_roles_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_roles" ADD CONSTRAINT "staff_roles_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_staff_roles" ADD CONSTRAINT "user_staff_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_staff_roles" ADD CONSTRAINT "user_staff_roles_staff_role_id_staff_roles_id_fk" FOREIGN KEY ("staff_role_id") REFERENCES "public"."staff_roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_staff_roles" ADD CONSTRAINT "user_staff_roles_assigned_by_user_id_users_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_role_audit_created_at_idx" ON "staff_role_audit" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "staff_role_audit_role_idx" ON "staff_role_audit" USING btree ("staff_role_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_role_capabilities_role_key_idx" ON "staff_role_capabilities" USING btree ("staff_role_id","capability_key");--> statement-breakpoint
CREATE INDEX "staff_role_capabilities_key_idx" ON "staff_role_capabilities" USING btree ("capability_key");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_roles_name_lower_idx" ON "staff_roles" USING btree (lower(trim("name")));--> statement-breakpoint
CREATE UNIQUE INDEX "user_staff_roles_user_role_idx" ON "user_staff_roles" USING btree ("user_id","staff_role_id");--> statement-breakpoint
CREATE INDEX "user_staff_roles_role_user_idx" ON "user_staff_roles" USING btree ("staff_role_id","user_id");