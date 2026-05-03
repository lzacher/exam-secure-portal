ALTER TABLE `doctor_configs` DROP COLUMN `fromEmail`;--> statement-breakpoint
ALTER TABLE `doctor_configs` DROP COLUMN `fromName`;--> statement-breakpoint
ALTER TABLE `doctor_configs` DROP COLUMN `emailAttachmentEnabled`;--> statement-breakpoint
ALTER TABLE `doctor_configs` DROP COLUMN `emailNotificationEnabled`;--> statement-breakpoint
ALTER TABLE `exams` DROP COLUMN `sentToEmail`;--> statement-breakpoint
ALTER TABLE `exams` DROP COLUMN `sentAt`;