-- Migração: Funcionalidades de visualização de exames no Dashboard
-- Adiciona campos para armazenar mensagem do paciente, resposta do médico
-- e controle de envio de email com/sem anexo

-- Campos na tabela exams
ALTER TABLE `exams`
  ADD COLUMN `messageBody` text AFTER `sentAt`,
  ADD COLUMN `replyText` text AFTER `messageBody`,
  ADD COLUMN `repliedAt` timestamp AFTER `replyText`,
  ADD COLUMN `replySent` int DEFAULT 0 AFTER `repliedAt`;

-- Campo na tabela doctor_configs
ALTER TABLE `doctor_configs`
  ADD COLUMN `emailAttachmentEnabled` int DEFAULT 1 AFTER `pushNotificationsEnabled`;

-- Atualizar enum de actions nos audit_logs para incluir novos tipos
-- (MySQL não suporta ALTER COLUMN em enum diretamente de forma simples;
--  a abordagem segura é recriar a coluna)
ALTER TABLE `audit_logs`
  MODIFY COLUMN `action` enum(
    'exam_received',
    'exam_encrypted',
    'exam_uploaded_s3',
    'exam_sent_email',
    'exam_resent_email',
    'exam_error',
    'exam_replied',
    'config_updated',
    'admin_login',
    'admin_viewed_exam',
    'admin_viewed_file'
  ) NOT NULL;
