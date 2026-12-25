CREATE TABLE "assessment_item_locks" (
	"item_type" text NOT NULL,
	"item_id" uuid NOT NULL,
	"holder_user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_item_locks_type_check" CHECK ("assessment_item_locks"."item_type" IN ('question', 'flashcard'))
);
--> statement-breakpoint
CREATE TABLE "lesson_assessment_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lesson_id" uuid NOT NULL,
	"item_type" text NOT NULL,
	"question_id" uuid,
	"flashcard_id" uuid,
	"block_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_assessment_items_type_check" CHECK (("lesson_assessment_items"."item_type" = 'question' AND "lesson_assessment_items"."question_id" IS NOT NULL AND "lesson_assessment_items"."flashcard_id" IS NULL) OR ("lesson_assessment_items"."item_type" = 'flashcard' AND "lesson_assessment_items"."flashcard_id" IS NOT NULL AND "lesson_assessment_items"."question_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "lesson_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lesson_id" uuid NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"object_key" text NOT NULL,
	"content_type" text NOT NULL,
	"content_length" integer NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_assets_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "lesson_assets_type_check" CHECK ("lesson_assets"."type" IN ('image', 'video', 'caption'))
);
--> statement-breakpoint
CREATE TABLE "lesson_drafts" (
	"lesson_id" uuid PRIMARY KEY NOT NULL,
	"subject_id" uuid NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"body_markdown" text NOT NULL,
	"document_object_key" text,
	"is_free_preview" boolean DEFAULT false NOT NULL,
	"estimated_minutes" integer DEFAULT 20 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lesson_editor_locks" (
	"lesson_id" uuid PRIMARY KEY NOT NULL,
	"holder_user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "flashcards" DROP CONSTRAINT "flashcards_source_lesson_id_lessons_id_fk";
--> statement-breakpoint
ALTER TABLE "questions" DROP CONSTRAINT "questions_source_lesson_id_lessons_id_fk";
--> statement-breakpoint
ALTER TABLE "flashcards" ADD COLUMN "retired_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "is_published" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN IF NOT EXISTS "retired_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assessment_item_locks" ADD CONSTRAINT "assessment_item_locks_holder_user_id_users_id_fk" FOREIGN KEY ("holder_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_assessment_items" ADD CONSTRAINT "lesson_assessment_items_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_assessment_items" ADD CONSTRAINT "lesson_assessment_items_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_assessment_items" ADD CONSTRAINT "lesson_assessment_items_flashcard_id_flashcards_id_fk" FOREIGN KEY ("flashcard_id") REFERENCES "public"."flashcards"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_assets" ADD CONSTRAINT "lesson_assets_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_assets" ADD CONSTRAINT "lesson_assets_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_drafts" ADD CONSTRAINT "lesson_drafts_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_drafts" ADD CONSTRAINT "lesson_drafts_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_drafts" ADD CONSTRAINT "lesson_drafts_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_editor_locks" ADD CONSTRAINT "lesson_editor_locks_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_editor_locks" ADD CONSTRAINT "lesson_editor_locks_holder_user_id_users_id_fk" FOREIGN KEY ("holder_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
INSERT INTO "lesson_assessment_items" ("lesson_id", "item_type", "question_id")
SELECT "source_lesson_id", 'question', "id"
FROM "questions"
WHERE "source_lesson_id" IS NOT NULL AND "retired_at" IS NULL;--> statement-breakpoint
INSERT INTO "lesson_assessment_items" ("lesson_id", "item_type", "flashcard_id")
SELECT "source_lesson_id", 'flashcard', "id"
FROM "flashcards"
WHERE "source_lesson_id" IS NOT NULL AND "retired_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "assessment_item_locks_item_idx" ON "assessment_item_locks" USING btree ("item_type","item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_assessment_items_question_idx" ON "lesson_assessment_items" USING btree ("lesson_id","question_id") WHERE "lesson_assessment_items"."question_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_assessment_items_flashcard_idx" ON "lesson_assessment_items" USING btree ("lesson_id","flashcard_id") WHERE "lesson_assessment_items"."flashcard_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_assessment_items_block_idx" ON "lesson_assessment_items" USING btree ("lesson_id","block_id") WHERE "lesson_assessment_items"."block_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "lesson_assessment_items_lesson_idx" ON "lesson_assessment_items" USING btree ("lesson_id");--> statement-breakpoint
CREATE INDEX "lesson_assets_lesson_type_idx" ON "lesson_assets" USING btree ("lesson_id","type");--> statement-breakpoint
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_source_lesson_id_lessons_id_fk" FOREIGN KEY ("source_lesson_id") REFERENCES "public"."lessons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_source_lesson_id_lessons_id_fk" FOREIGN KEY ("source_lesson_id") REFERENCES "public"."lessons"("id") ON DELETE set null ON UPDATE no action;