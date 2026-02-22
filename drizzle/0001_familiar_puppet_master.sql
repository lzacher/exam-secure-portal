CREATE TABLE `audit_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`examId` int,
	`action` enum('exam_received','exam_encrypted','exam_uploaded_s3','exam_sent_email','exam_resent_email','exam_error','config_updated','admin_login','admin_viewed_exam') NOT NULL,
	`description` text,
	`ipAddress` varchar(64),
	`performedBy` varchar(256),
	`metadata` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `doctor_configs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`doctorName` varchar(256) NOT NULL,
	`doctorEmail` varchar(320) NOT NULL,
	`doctorCrm` varchar(32),
	`specialty` varchar(128),
	`fromEmail` varchar(320) NOT NULL DEFAULT 'exames@noreply.com',
	`fromName` varchar(128) NOT NULL DEFAULT 'Portal Seguro de Exames',
	`acceptedMimeTypes` text DEFAULT ('["application/pdf","image/jpeg","image/png"]'),
	`maxFileSizeBytes` bigint DEFAULT 10485760,
	`pushNotificationsEnabled` int DEFAULT 1,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `doctor_configs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `exams` (
	`id` int AUTO_INCREMENT NOT NULL,
	`patientPhone` varchar(32) NOT NULL,
	`patientName` varchar(256),
	`twilioMessageSid` varchar(64),
	`mimeType` varchar(64) NOT NULL,
	`originalFilename` varchar(256),
	`fileSize` bigint,
	`s3Key` varchar(512),
	`encryptionIv` varchar(64),
	`encryptionTag` varchar(64),
	`status` enum('received','encrypted','sent','error') NOT NULL DEFAULT 'received',
	`errorMessage` text,
	`sentToEmail` varchar(320),
	`sentAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `exams_id` PRIMARY KEY(`id`),
	CONSTRAINT `exams_twilioMessageSid_unique` UNIQUE(`twilioMessageSid`)
);
