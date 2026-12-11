CREATE TABLE `whatsapp_other_restriction` (
	`type` text PRIMARY KEY NOT NULL,
	`until` integer
);
--> statement-breakpoint
CREATE TABLE `event_time` (
	`thing` text PRIMARY KEY NOT NULL,
	`at` integer NOT NULL
);
