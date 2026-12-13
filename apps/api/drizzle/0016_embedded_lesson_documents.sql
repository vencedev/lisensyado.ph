ALTER TABLE "lessons" ADD COLUMN "document_object_key" text;

CREATE TABLE "lesson_annotations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"block_id" text,
	"start_offset" integer,
	"end_offset" integer,
	"selected_text" text,
	"markdown" text,
	"color" text,
	"unavailable" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lesson_annotations" ADD CONSTRAINT "lesson_annotations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lesson_annotations" ADD CONSTRAINT "lesson_annotations_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "lesson_annotations_user_lesson_idx" ON "lesson_annotations" USING btree ("user_id","lesson_id");

DELETE FROM "lesson_materials";
