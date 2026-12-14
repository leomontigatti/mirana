ALTER TABLE `conversation` ADD `waiting_handoff` text;--> statement-breakpoint
ALTER TABLE `handoff` ADD `request_message_id` text;--> statement-breakpoint
ALTER TABLE `handoff` ADD `first_request_message_id` text;