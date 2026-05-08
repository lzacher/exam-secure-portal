CREATE TABLE `ai_conversation_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`patientPhone` varchar(32) NOT NULL,
	`patientName` varchar(256),
	`userMessage` text NOT NULL,
	`botResponse` text NOT NULL,
	`wasAiResponse` int NOT NULL DEFAULT 0,
	`sessionState` varchar(32),
	`examId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `ai_conversation_logs_id` PRIMARY KEY(`id`)
);
