-- Edited by hand after drizzle-kit's output: each patient registered before
-- this migration gets as first editor the member who registered them, read
-- from the patient's `create` entry in the audit log, when that member holds
-- the practitioner role (#655). Any other patient gets no editor.
CREATE TABLE `patient_editor` (
	`patient_id` text NOT NULL,
	`member_id` text NOT NULL,
	`added_by` text NOT NULL,
	`added_at` integer NOT NULL,
	PRIMARY KEY(`patient_id`, `member_id`),
	FOREIGN KEY (`patient_id`) REFERENCES `patient`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `member`(`user_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `patient_editor_member_id_idx` ON `patient_editor` (`member_id`);
--> statement-breakpoint
INSERT INTO `patient_editor` (`patient_id`, `member_id`, `added_by`, `added_at`)
SELECT `audit_log`.`entity_id`, `member`.`user_id`, `member`.`user_id`, `audit_log`.`created_at`
FROM `audit_log`
INNER JOIN `patient` ON `patient`.`id` = `audit_log`.`entity_id`
INNER JOIN `member` ON `member`.`user_id` = `audit_log`.`user_id`
WHERE `audit_log`.`entity_type` = 'patient'
	AND `audit_log`.`action` = 'create'
	AND EXISTS (SELECT 1 FROM json_each(`member`.`roles`) WHERE `value` = 'practitioner')
ON CONFLICT DO NOTHING;