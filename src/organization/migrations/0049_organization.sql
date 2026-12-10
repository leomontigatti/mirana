CREATE TABLE `pending_message_change` (
	`id` text PRIMARY KEY NOT NULL,
	`original_id` text NOT NULL,
	`change` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `pending_message_change_original_idx` ON `pending_message_change` (`original_id`);--> statement-breakpoint
CREATE INDEX `pending_message_change_created_idx` ON `pending_message_change` (`created_at`);--> statement-breakpoint
ALTER TABLE `whatsapp_message` ADD `edited_at` integer;--> statement-breakpoint
ALTER TABLE `whatsapp_message` ADD `deleted_at` integer;