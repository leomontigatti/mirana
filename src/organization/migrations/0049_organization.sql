CREATE TABLE `message_change` (
	`id` text PRIMARY KEY NOT NULL,
	`whatsapp_id` text NOT NULL,
	`original_id` text NOT NULL,
	`change` text NOT NULL,
	`applied_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `message_change_whatsapp_id_unique` ON `message_change` (`whatsapp_id`);--> statement-breakpoint
CREATE INDEX `message_change_original_idx` ON `message_change` (`original_id`);--> statement-breakpoint
CREATE INDEX `message_change_created_idx` ON `message_change` (`created_at`);--> statement-breakpoint
ALTER TABLE `whatsapp_message` ADD `edited_at` integer;--> statement-breakpoint
ALTER TABLE `whatsapp_message` ADD `deleted_at` integer;