ALTER TABLE "chat_room_members" DROP CONSTRAINT "chat_room_members_status_check";--> statement-breakpoint
ALTER TABLE "chat_room_members" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chat_room_members" ADD CONSTRAINT "chat_room_members_status_check" CHECK ("chat_room_members"."status" IN ('pending', 'accepted', 'declined', 'blocked'));