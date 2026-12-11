ALTER TABLE `whatsapp_connection` ADD `mode` text DEFAULT 'cloudApi' NOT NULL;--> statement-breakpoint
ALTER TABLE `whatsapp_connection` ADD `connected_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `whatsapp_connection` DROP COLUMN `access_token`;--> statement-breakpoint
ALTER TABLE `whatsapp_connection` DROP COLUMN `pin`;