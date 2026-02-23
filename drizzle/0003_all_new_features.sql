ALTER TABLE `audit_logs` MODIFY COLUMN `action` enum('exam_received','exam_encrypted','exam_uploaded_s3','exam_sent_email','exam_resent_email','exam_error','exam_replied','config_updated','admin_login','admin_viewed_exam','admin_viewed_file','exam_status_changed') NOT NULL;--> statement-breakpoint
ALTER TABLE `doctor_configs` ADD `emailAttachmentEnabled` int DEFAULT 1;--> statement-breakpoint
ALTER TABLE `exams` ADD `messageBody` text;--> statement-breakpoint
ALTER TABLE `exams` ADD `replyText` text;--> statement-breakpoint
ALTER TABLE `exams` ADD `repliedAt` timestamp;--> statement-breakpoint
ALTER TABLE `exams` ADD `replySent` int DEFAULT 0;--> statement-breakpoint
ALTER TABLE `exams` ADD `clinicalStatus` enum('received','in_review','completed') DEFAULT 'received' NOT NULL;