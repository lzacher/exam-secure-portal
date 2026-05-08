ALTER TABLE `doctor_configs` ADD `aiEnabled` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `doctor_configs` ADD `geminiApiKey` varchar(256);--> statement-breakpoint
ALTER TABLE `doctor_configs` ADD `aiClinicInfo` text;