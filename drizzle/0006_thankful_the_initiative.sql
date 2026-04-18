ALTER TABLE `patient_sessions` ADD `cpf` varchar(11);--> statement-breakpoint
ALTER TABLE `patient_sessions` ADD `sessionState` varchar(32) DEFAULT 'awaiting_name';--> statement-breakpoint
ALTER TABLE `patient_sessions` ADD `examsInSession` int DEFAULT 0;--> statement-breakpoint
ALTER TABLE `patient_sessions` ADD `cpfAttempts` int DEFAULT 0;