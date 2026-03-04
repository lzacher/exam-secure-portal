CREATE TABLE `patient_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`phone` varchar(32) NOT NULL,
	`patientName` varchar(256),
	`state` enum('new','named') NOT NULL DEFAULT 'new',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `patient_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `patient_sessions_phone_unique` UNIQUE(`phone`)
);
