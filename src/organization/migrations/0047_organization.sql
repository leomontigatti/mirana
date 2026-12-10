ALTER TABLE `rejected_webhook_event` ADD `key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `rejected_webhook_event_key_unique` ON `rejected_webhook_event` (`key`);