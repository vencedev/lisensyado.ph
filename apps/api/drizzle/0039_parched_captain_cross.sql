ALTER TABLE "payment_proofs" DROP CONSTRAINT "payment_proofs_reviewed_by_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "program_exam_seasons" DROP CONSTRAINT "program_exam_seasons_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "staff_role_audit" DROP CONSTRAINT "staff_role_audit_actor_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "staff_role_capabilities" DROP CONSTRAINT "staff_role_capabilities_granted_by_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "staff_role_layouts" DROP CONSTRAINT "staff_role_layouts_updated_by_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "staff_roles" DROP CONSTRAINT "staff_roles_created_by_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "staff_roles" DROP CONSTRAINT "staff_roles_updated_by_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "support_messages" DROP CONSTRAINT "support_messages_sender_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "user_staff_roles" DROP CONSTRAINT "user_staff_roles_assigned_by_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "program_exam_seasons" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_role_audit" ALTER COLUMN "actor_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_role_capabilities" ALTER COLUMN "granted_by_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_role_layouts" ALTER COLUMN "updated_by_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_roles" ALTER COLUMN "created_by_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_roles" ALTER COLUMN "updated_by_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "user_staff_roles" ALTER COLUMN "assigned_by_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_proofs" ADD CONSTRAINT "payment_proofs_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_exam_seasons" ADD CONSTRAINT "program_exam_seasons_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_role_audit" ADD CONSTRAINT "staff_role_audit_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_role_capabilities" ADD CONSTRAINT "staff_role_capabilities_granted_by_user_id_users_id_fk" FOREIGN KEY ("granted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_role_layouts" ADD CONSTRAINT "staff_role_layouts_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_roles" ADD CONSTRAINT "staff_roles_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_roles" ADD CONSTRAINT "staff_roles_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_staff_roles" ADD CONSTRAINT "user_staff_roles_assigned_by_user_id_users_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;