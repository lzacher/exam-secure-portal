ALTER TABLE `doctor_configs` ADD `emailNotificationEnabled` int DEFAULT 1;--> statement-breakpoint
ALTER TABLE `doctor_configs` ADD `autoDeleteDays` int DEFAULT 0;--> statement-breakpoint
ALTER TABLE `exams` ADD `deletedAt` timestamp;--> statement-breakpoint
ALTER TABLE `exams` ADD `deleteReason` varchar(32);