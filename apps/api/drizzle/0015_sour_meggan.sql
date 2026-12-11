CREATE TABLE "lesson_materials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lesson_id" uuid NOT NULL,
	"title" text NOT NULL,
	"type" text NOT NULL,
	"object_key" text,
	"video_url" text,
	"content_type" text,
	"content_length" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_materials_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "lesson_materials_source_check" CHECK (("lesson_materials"."type" = 'video' AND "lesson_materials"."video_url" IS NOT NULL AND "lesson_materials"."object_key" IS NULL) OR ("lesson_materials"."type" IN ('pdf', 'image') AND "lesson_materials"."video_url" IS NULL AND "lesson_materials"."object_key" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "lesson_materials" ADD CONSTRAINT "lesson_materials_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;