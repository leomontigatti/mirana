-- Edited by hand after drizzle-kit's output: what patients sent before this
-- migration counts as read, since nobody recorded who had read it, so the
-- count starts at none.
ALTER TABLE `whatsapp_message` ADD `seen_at` integer;--> statement-breakpoint
UPDATE `whatsapp_message` SET `seen_at` = `created_at` WHERE `direction` = 'incoming';--> statement-breakpoint
CREATE INDEX `whatsapp_message_unseen_idx` ON `whatsapp_message` (`conversation_id`) WHERE "whatsapp_message"."direction" = 'incoming' and "whatsapp_message"."seen_at" is null;