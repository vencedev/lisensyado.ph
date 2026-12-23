ALTER TABLE "chat_rooms" DROP CONSTRAINT "chat_rooms_kind_check";--> statement-breakpoint
ALTER TABLE "chat_room_members" ADD COLUMN "status" text DEFAULT 'accepted' NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_room_members" ADD COLUMN "invited_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "chat_room_members" ADD COLUMN "last_read_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_rooms" ADD COLUMN "owner_user_id" uuid;--> statement-breakpoint
ALTER TABLE "chat_room_members" ADD CONSTRAINT "chat_room_members_invited_by_user_id_users_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_rooms" ADD CONSTRAINT "chat_rooms_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_room_members" ADD CONSTRAINT "chat_room_members_status_check" CHECK ("chat_room_members"."status" IN ('pending', 'accepted', 'declined'));--> statement-breakpoint
ALTER TABLE "chat_rooms" ADD CONSTRAINT "chat_rooms_kind_check" CHECK ("chat_rooms"."kind" IN ('global', 'dm', 'group'));