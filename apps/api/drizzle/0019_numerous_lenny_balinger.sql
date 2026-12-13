ALTER TABLE "subjects" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "subjects_program_id_id_idx" ON "subjects" USING btree ("program_id","id");--> statement-breakpoint
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_program_parent_fk" FOREIGN KEY ("program_id","parent_id") REFERENCES "public"."subjects"("program_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_not_self_parent_check" CHECK ("subjects"."parent_id" IS NULL OR "subjects"."parent_id" <> "subjects"."id");