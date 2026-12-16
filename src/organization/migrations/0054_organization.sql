-- Edited by hand after drizzle-kit's output: each version stored before this
-- migration gets the account it was submitted to (#618). That is the account of
-- the latest connection audited at or before its submission, as every signup
-- has recorded since #203. A version with no such entry was submitted to an
-- account no signup recorded: it keeps going, as the connection's current
-- account's, only while no audited connection had another account; otherwise
-- it keeps none, and goes nowhere.
ALTER TABLE `whatsapp_template` ADD `business_account_id` text;--> statement-breakpoint
UPDATE `whatsapp_template` SET `business_account_id` = coalesce(
	(
		SELECT json_extract(`audit_log`.`after`, '$.businessAccountId')
		FROM `audit_log`
		WHERE `audit_log`.`entity_type` = 'whatsappConnection'
			AND json_extract(`audit_log`.`after`, '$.businessAccountId') IS NOT NULL
			AND `audit_log`.`created_at` <= `whatsapp_template`.`created_at`
		ORDER BY `audit_log`.`created_at` DESC, `audit_log`.`rowid` DESC
		LIMIT 1
	),
	(
		SELECT `whatsapp_connection`.`business_account_id`
		FROM `whatsapp_connection`
		WHERE NOT EXISTS (
			SELECT 1
			FROM `audit_log`
			WHERE `audit_log`.`entity_type` = 'whatsappConnection'
				AND json_extract(`audit_log`.`after`, '$.businessAccountId')
					IS NOT `whatsapp_connection`.`business_account_id`
				AND json_extract(`audit_log`.`after`, '$.businessAccountId') IS NOT NULL
		)
	)
)
WHERE `business_account_id` IS NULL;
