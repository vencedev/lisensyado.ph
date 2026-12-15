ALTER TABLE "flashcards" ADD COLUMN "source_lesson_id" uuid;--> statement-breakpoint
ALTER TABLE "flashcards" ADD COLUMN "source_item_id" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "source_lesson_id" uuid;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "source_item_id" text;--> statement-breakpoint
ALTER TABLE "flashcards" ADD CONSTRAINT "flashcards_source_lesson_id_lessons_id_fk" FOREIGN KEY ("source_lesson_id") REFERENCES "public"."lessons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_source_lesson_id_lessons_id_fk" FOREIGN KEY ("source_lesson_id") REFERENCES "public"."lessons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "flashcards_source_lesson_item_idx" ON "flashcards" USING btree ("source_lesson_id","source_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "questions_source_lesson_item_idx" ON "questions" USING btree ("source_lesson_id","source_item_id");