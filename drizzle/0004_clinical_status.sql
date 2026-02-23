-- Migração: adiciona campo clinicalStatus na tabela exams
-- e novo action exam_status_changed no audit_logs

ALTER TABLE `exams`
  ADD COLUMN `clinicalStatus` enum('received','in_review','completed') NOT NULL DEFAULT 'received';

-- Exames que já foram respondidos são marcados como concluídos automaticamente
UPDATE `exams` SET `clinicalStatus` = 'completed' WHERE `replySent` = 1;
