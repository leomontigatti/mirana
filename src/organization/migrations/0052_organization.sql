-- Edited by hand from drizzle-kit's output: the object's storage refuses
-- `PRAGMA foreign_keys` and migrates inside a transaction, so the rebuild
-- defers the foreign key checks instead, as in 0020; and the copy reads only
-- the columns the old table has.
PRAGMA defer_foreign_keys = on;--> statement-breakpoint
CREATE TABLE `__new_conversation` (
	`id` text PRIMARY KEY NOT NULL,
	`phone` text,
	`user_id` text,
	`username` text,
	`assistant_due_at` integer,
	`turn_claimed_until` integer,
	`misunderstandings` integer DEFAULT 0 NOT NULL,
	`failed_turns` integer DEFAULT 0 NOT NULL,
	`held_by` text,
	`held_by_phone` integer DEFAULT false NOT NULL,
	`held_until` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`held_by`) REFERENCES `member`(`user_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "conversation_names_a_user" CHECK("__new_conversation"."phone" IS NOT NULL OR "__new_conversation"."user_id" IS NOT NULL)
);
--> statement-breakpoint
INSERT INTO `__new_conversation`("id", "phone", "assistant_due_at", "turn_claimed_until", "misunderstandings", "failed_turns", "held_by", "held_by_phone", "held_until", "created_at", "updated_at") SELECT "id", "phone", "assistant_due_at", "turn_claimed_until", "misunderstandings", "failed_turns", "held_by", "held_by_phone", "held_until", "created_at", "updated_at" FROM `conversation`;--> statement-breakpoint
DROP TABLE `conversation`;--> statement-breakpoint
ALTER TABLE `__new_conversation` RENAME TO `conversation`;--> statement-breakpoint
PRAGMA defer_foreign_keys = off;--> statement-breakpoint
CREATE UNIQUE INDEX `conversation_phone_unique` ON `conversation` (`phone`);--> statement-breakpoint
CREATE UNIQUE INDEX `conversation_user_id_unique` ON `conversation` (`user_id`);