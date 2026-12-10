ALTER TABLE `conversation` ADD `held_by_phone` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `whatsapp_message` ADD `sent_from_phone` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `whatsapp_message` ADD `written_at` integer;